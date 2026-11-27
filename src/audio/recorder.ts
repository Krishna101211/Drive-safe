import { SpeechError } from '../speech/SpeechProvider';
import { EnergyVad } from './vad';
import { encodeWav } from './wav';

/**
 * Records ONE utterance from the microphone: noise suppression on, stops automatically after the
 * speaker pauses (VAD), releases the microphone in every case (success, timeout, abort, error).
 */
export async function recordUtterance(signal: AbortSignal): Promise<Blob> {
  if (!navigator.mediaDevices?.getUserMedia) throw new SpeechError('unsupported');
  if (signal.aborted) throw new SpeechError('aborted');

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e: any) {
    throw new SpeechError(e?.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed');
  }

  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: 16000 });
  } catch {
    ctx = new AudioContext(); // some browsers refuse a fixed rate; the WAV header carries the real one
  }

  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1); // deprecated but universal; AudioWorklet is a later upgrade
  // 300 ms of speech before we count it, 8 s max: noise blips and long chatter are never uploaded (saves API calls)
  const vad = new EnergyVad({ sampleRate: ctx.sampleRate, minSpeechMs: 300, maxSpeechMs: 8000 });
  const chunks: Float32Array[] = [];

  return new Promise<Blob>((resolve, reject) => {
    let finished = false;
    const cleanup = () => {
      node.onaudioprocess = null;
      try { source.disconnect(); node.disconnect(); } catch { /* ignore */ }
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => undefined);
      signal.removeEventListener('abort', onAbort);
    };
    const end = (fn: () => void) => {
      if (finished) return;
      finished = true;
      cleanup();
      fn();
    };
    const onAbort = () => end(() => reject(new SpeechError('aborted')));
    signal.addEventListener('abort', onAbort);

    node.onaudioprocess = (ev) => {
      const frame = new Float32Array(ev.inputBuffer.getChannelData(0)); // copy: the buffer is reused
      chunks.push(frame);
      const status = vad.push(frame);
      if (status === 'timeout') return end(() => reject(new SpeechError('no-speech')));
      if (status === 'ended') {
        const from = Math.max(0, vad.speechStartFrame - 2); // keep a little lead-in
        const wav = encodeWav(chunks.slice(from), ctx.sampleRate);
        end(() => resolve(new Blob([wav], { type: 'audio/wav' })));
      }
    };
    source.connect(node);
    node.connect(ctx.destination); // required for onaudioprocess to fire in some browsers (outputs silence)
  });
}

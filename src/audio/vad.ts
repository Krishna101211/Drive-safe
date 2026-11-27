export type VadStatus = 'waiting' | 'speaking' | 'ended' | 'timeout';

export type VadOptions = {
  sampleRate: number;
  /** minimum RMS that counts as speech (0..1). The adaptive noise floor raises it in loud places. */
  minRms?: number;
  /** speech must exceed noise floor by this factor */
  noiseFactor?: number;
  minSpeechMs?: number;
  endSilenceMs?: number;
  maxWaitMs?: number;
  maxSpeechMs?: number;
};

export const rms = (f: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < f.length; i++) s += f[i] * f[i];
  return Math.sqrt(s / Math.max(1, f.length));
};

/**
 * Small energy-based voice activity detector with an adaptive noise floor.
 * It only decides WHEN to stop recording and avoids sending silence to the cloud.
 * (Swap in Silero VAD later behind the same push() interface.)
 */
export class EnergyVad {
  private o: Required<VadOptions>;
  private floor = 0.005;
  private elapsedMs = 0;
  private speechMs = 0;
  private silenceMs = 0;
  private startedAtFrame = -1;
  private frames = 0;
  status: VadStatus = 'waiting';

  constructor(o: VadOptions) {
    this.o = { minRms: 0.015, noiseFactor: 3, minSpeechMs: 150, endSilenceMs: 800, maxWaitMs: 6000, maxSpeechMs: 10000, ...o };
  }

  /** Index of the first frame that contained speech (-1 if none yet). */
  get speechStartFrame(): number {
    return this.startedAtFrame;
  }

  push(frame: Float32Array): VadStatus {
    if (this.status === 'ended' || this.status === 'timeout') return this.status;
    const ms = (frame.length / this.o.sampleRate) * 1000;
    const level = rms(frame);
    const threshold = Math.max(this.o.minRms, this.floor * this.o.noiseFactor);
    const loud = level > threshold;
    this.elapsedMs += ms;

    if (this.status === 'waiting') {
      if (loud) {
        this.speechMs += ms;
        if (this.startedAtFrame < 0) this.startedAtFrame = this.frames;
        if (this.speechMs >= this.o.minSpeechMs) this.status = 'speaking';
      } else {
        this.speechMs = 0;
        this.startedAtFrame = -1;
        this.floor = this.floor * 0.95 + level * 0.05; // learn the background noise level
        if (this.elapsedMs >= this.o.maxWaitMs) this.status = 'timeout';
      }
    } else if (this.status === 'speaking') {
      this.speechMs += ms;
      this.silenceMs = loud ? 0 : this.silenceMs + ms;
      if (this.silenceMs >= this.o.endSilenceMs || this.speechMs >= this.o.maxSpeechMs) this.status = 'ended';
    }
    this.frames++;
    return this.status;
  }
}

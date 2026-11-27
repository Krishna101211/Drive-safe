import type { Lang, ServerConfig, TurnRequest, TurnResponse } from '../core/types';

/** '' on the website (same server). The APK is built with VITE_API_BASE=https://<live server>. */
export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(`${status} ${code}`);
    this.name = 'ApiError';
  }
}

async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { error?: string; detail?: { error?: string } };
    throw new ApiError(r.status, String(body.error ?? body.detail?.error ?? 'error'));
  }
  return (await r.json()) as T;
}

/** null = server not reachable (the UI says so; nothing crashes). */
export async function getConfig(): Promise<ServerConfig | null> {
  try {
    return await json<ServerConfig>(await fetch(`${API_BASE}/api/v1/config`));
  } catch {
    return null;
  }
}

/** Text -> reply + action. Free: rules run on our server; the LLM is only used when rules fail. */
export async function postTurn(body: TurnRequest): Promise<TurnResponse> {
  const r = await fetch(`${API_BASE}/api/v1/turn`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return json<TurnResponse>(r);
}

/** WAV -> text via Sarvam, then Groq. 501 = key not set, 503 = budget used / provider down, 422 = no speech. */
export async function postTranscribe(clip: Blob, lang: Lang, keyterms: string[], signal: AbortSignal) {
  const form = new FormData();
  form.append('audio', clip, 'clip.wav');
  form.append('lang', lang);
  if (keyterms.length) form.append('keyterms', JSON.stringify(keyterms));
  const r = await fetch(`${API_BASE}/api/v1/transcribe`, { method: 'POST', body: form, signal });
  return json<{ text: string; provider: string; confidence: number; language: 'en' | 'hi' | null }>(r);
}

/** Text -> WAV (Sarvam). The server caches every sentence, so each is paid for once. */
export async function postSpeak(text: string, lang: Lang): Promise<Blob> {
  const r = await fetch(`${API_BASE}/api/v1/speak`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, lang }),
  });
  if (!r.ok) throw new ApiError(r.status, 'speak');
  return r.blob();
}

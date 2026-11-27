import type { Lang, ServerConfig, TurnRequest, TurnResponse } from '../core/types';

/** '' on the website (same server). The APK is built with VITE_API_BASE=https://<live server>. */
export let API_BASE: string = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').split(',')[0].trim();

/**
 * The APK may be built with several candidate servers (VITE_API_BASE="http://wifi-ip:3000,http://lan-ip:3000"):
 * the first one that answers /api/health is used. The website always uses its own server ('').
 */
export async function pickApiBase(): Promise<string> {
  const candidates = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').split(',').map((s) => s.trim().replace(/\/$/, ''));
  for (const base of candidates) {
    try {
      const r = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(2500) });
      if (r.ok) { API_BASE = base; return base; }
    } catch { /* try the next one */ }
  }
  return API_BASE;
}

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

/* ---------- voice-led setup (design O2; used by the Android app) ---------- */

export type SetupStep = {
  id: 'language' | 'mic' | 'vehicle' | 'city' | 'overlay' | 'done';
  input: 'tap' | 'voice' | 'permission' | 'none';
  question: string;
  question_en: string;
  chips: { value: string; label: string }[];
};
export type SetupResult = { step: string; ok: boolean; value: string | null; label: string | null; reply: string; next_step: string | null };

/** The setup steps in order, with the questions to speak and the tap chips. null = server not reachable. */
export async function getSetup(lang: Lang, platform: 'web' | 'android'): Promise<SetupStep[] | null> {
  try {
    const r = await json<{ steps: SetupStep[] }>(await fetch(`${API_BASE}/api/v1/setup?lang=${lang}&platform=${platform}`));
    return r.steps;
  } catch {
    return null;
  }
}

/** What the rider said (or tapped) for a setup question -> the value the server understood. No paid API call. */
export async function postSetupAnswer(step: 'language' | 'vehicle' | 'city', text: string, lang: Lang): Promise<SetupResult> {
  const r = await fetch(`${API_BASE}/api/v1/setup/answer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ step, text, lang }),
  });
  return json<SetupResult>(r);
}

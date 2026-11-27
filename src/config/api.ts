/**
 * Where the DriveSafe server lives.
 * - Website / Docker: '' (the same server that serves the page).
 * - Android APK: there is no server on the phone, so build with VITE_API_BASE=https://<our live server>.
 *   Without it the APK uses the phone's own speech engine and shows "Sarvam AI: key not set".
 * The Sarvam key always stays on the server, never in the app.
 */
export const API_BASE: string = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');

export const api = (path: string) => `${API_BASE}${path}`;

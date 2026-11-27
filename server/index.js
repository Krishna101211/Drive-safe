import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

/* Tiny in-memory rate limiter so a public deployment cannot drain your Sarvam credits. */
const hits = new Map();
function rateLimit(max = 20, windowMs = 60_000) {
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return res.status(429).json({ error: 'Too many requests' });
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

/* The Android APK runs its pages from https://localhost, so it is a different origin from this server.
   Allow only the app's own origins (not every website) to call /api. */
const APP_ORIGINS = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost']);
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && APP_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// The front end calls this to decide whether to offer the optional Sarvam engine.
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, sarvamConfigured: Boolean(process.env.SARVAM_API_KEY) });
});

// Optional: speech-to-text through Sarvam. Without a key it answers "key not set" and the app uses the browser engine.
app.post('/api/transcribe', rateLimit(), upload.single('audio'), async (req, res) => {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return res.status(501).json({ error: 'SARVAM_API_KEY not set' });
  if (!req.file) return res.status(400).json({ error: 'No audio uploaded' });
  try {
    const form = new FormData();
    form.append('file', new Blob([req.file.buffer], { type: req.file.mimetype || 'audio/wav' }), 'clip.wav');
    form.append('model', 'saaras:v3');
    form.append('mode', 'codemix'); // English words stay English, Hindi stays Devanagari
    const lang = String(req.body?.lang || '');
    form.append('language_code', /^(hi|en|mr|ta|kn)-IN$/.test(lang) ? lang : 'unknown');
    const r = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: { 'api-subscription-key': key },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const data = await r.json().catch(() => ({}));
    res.status(r.status).json(data);
  } catch (err) {
    console.error('transcribe failed:', err?.message || err);
    res.status(502).json({ error: 'Speech service unreachable' });
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// The built React app. Anything else falls back to index.html.
app.use(express.static(dist));
app.use((_req, res) => res.sendFile(path.join(dist, 'index.html')));

// Last-resort error handler (e.g. upload too large): JSON, never a stack trace.
app.use((err, _req, res, _next) => {
  const status = err?.code === 'LIMIT_FILE_SIZE' ? 413 : 500;
  res.status(status).json({ error: status === 413 ? 'Audio too large' : 'Server error' });
});

app.listen(PORT, '0.0.0.0', () => console.log(`DriveSafe running on http://localhost:${PORT}`));

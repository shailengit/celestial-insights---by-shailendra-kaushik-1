import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import Stripe from 'stripe';
import { computeChart } from './ephemeris.js';
import { dailyForecast } from './forecast.js';
import { createVoiceRouter } from './voice.js';
import { effectiveSubscription } from './familyMode.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load server-side env (OLLAMA_* vars live in .env.local, which is gitignored).
dotenv.config({ path: path.join(__dirname, '..', '.env.local') });

const app = express();
const PORT = process.env.PORT || 3001;

// CORS: only this app's own origins may call the API from a browser.
//
// This was `app.use(cors())` with no options, which matches every origin. Any
// page the user happened to visit could therefore read GET /api/profiles -
// name, date AND time of birth, and location, for every stored profile - and
// after /api/forecast/daily was added, their natal chart with it.
//
// A request with no Origin header is not a browser, so it is allowed: that is
// the Vite dev proxy and the server-to-server call from Jarvis's relay. Browser
// requests are checked against the allowlist, and a rejected one simply gets no
// CORS header - which is how a browser is told to refuse the response. Throwing
// instead would turn a refusal into a 500 and make it look like a server fault.
// Keep these in step with the ports in vite.config.ts (client, 5175) and PORT
// (API, 3001). The client talks to the API through Vite's proxy, but a browser
// tab on 5175 sometimes calls the API directly - so 5175 must be allowed or
// those requests arrive with no CORS header and the browser refuses the body.
const ALLOWED_ORIGINS = new Set(
  (
    process.env.ALLOWED_ORIGINS ||
    [
      'http://localhost:5175',
      'http://127.0.0.1:5175',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      `http://localhost:${PORT}`,
      `http://127.0.0.1:${PORT}`,
    ].join(',')
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

app.use(
  cors({
    origin(origin, callback) {
      callback(null, !origin || ALLOWED_ORIGINS.has(origin));
    },
  })
);

// Stripe webhook must receive the RAW body (before express.json parses it)
// so the signature can be verified. Registered before the JSON parser.
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Stripe not configured' });
  const sig = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, secret);
  } catch (e) {
    console.error('Webhook signature verification failed:', e.message);
    return res.status(400).send(`Webhook Error: ${e.message}`);
  }

  const handleSubscription = (sub) => {
    const plan = (sub.metadata && sub.metadata.plan) || 'pro';
    const status = sub.status === 'active' || sub.status === 'trialing' ? 'active' : 'inactive';
    setSubscription(plan, status, sub.customer, sub.id);
  };

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const plan = session.metadata?.plan || 'pro';
      setSubscription(plan, 'active', session.customer, session.subscription);
      break;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.created':
      handleSubscription(event.data.object);
      break;
    case 'customer.subscription.deleted':
      setSubscription('free', 'inactive', event.data.object.customer, event.data.object.id);
      break;
    default:
      break;
  }
  res.json({ received: true });
});

// Live astrologer voice. Mounted before the global JSON parser because its
// token route enforces a much smaller body limit (see server/voice.js). All
// other /api requests fall straight through to the routes below unchanged.
app.use('/api', createVoiceRouter({ getSubscription }));

app.use(express.json({ limit: '20mb' }));

// ---------------------------------------------------------------------------
// Profiles API
// ---------------------------------------------------------------------------
app.get('/api/profiles', (req, res) => {
  const rows = db.prepare('SELECT * FROM profiles ORDER BY created_at DESC').all();
  res.json(rows.map(rowToProfile));
});

app.get('/api/profiles/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Profile not found' });
  res.json(rowToProfile(row));
});

app.post('/api/profiles', (req, res) => {
  const p = req.body || {};
  if (!p.name || !p.dob || !p.time) {
    return res.status(400).json({ error: 'name, dob, and time are required' });
  }

  // Avoid duplicates: upsert by (name, astrologySystem).
  let system = 'Unknown';
  try { system = (p.data && p.data.astrologySystem) || 'Unknown'; } catch { /* ignore */ }
  const existing = db.prepare(
    "SELECT id FROM profiles WHERE name = ? AND json_extract(data, '$.astrologySystem') = ? ORDER BY id DESC LIMIT 1"
  ).get(p.name, system);

  const dataJson = p.data ? JSON.stringify(p.data) : '{}';
  const lifeCtxJson = p.lifeContext ? JSON.stringify(p.lifeContext) : null;
  const interviewJson = p.interview ? JSON.stringify(p.interview) : null;

  if (existing) {
    db.prepare(
      "UPDATE profiles SET dob = ?, time = ?, location = ?, lat = ?, lon = ?, location_type = ?, timezone = ?, life_context = ?, interview = ?, data = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(
      p.dob, p.time, p.location || '', p.lat ?? null, p.lon ?? null,
      p.locationType || 'location', p.timezone || null, lifeCtxJson, interviewJson, dataJson, existing.id
    );
    const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(existing.id);
    return res.json(rowToProfile(row));
  }

  const result = db.prepare(`
    INSERT INTO profiles (name, dob, time, location, lat, lon, location_type, timezone, life_context, interview, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    p.name, p.dob, p.time, p.location || '', p.lat ?? null, p.lon ?? null,
    p.locationType || 'location', p.timezone || null, lifeCtxJson, interviewJson, dataJson
  );
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(rowToProfile(row));
});

app.put('/api/profiles/:id', (req, res) => {
  const p = req.body || {};
  const existing = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Profile not found' });

  db.prepare(`
    UPDATE profiles
    SET name = ?, dob = ?, time = ?, location = ?, lat = ?, lon = ?,
        location_type = ?, timezone = ?, life_context = ?, interview = ?, data = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    p.name ?? existing.name,
    p.dob ?? existing.dob,
    p.time ?? existing.time,
    p.location ?? existing.location,
    p.lat ?? existing.lat,
    p.lon ?? existing.lon,
    p.locationType ?? existing.location_type,
    p.timezone ?? existing.timezone,
    p.lifeContext ? JSON.stringify(p.lifeContext) : existing.life_context,
    p.interview ? JSON.stringify(p.interview) : existing.interview,
    p.data ? JSON.stringify(p.data) : existing.data,
    req.params.id
  );
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.params.id);
  res.json(rowToProfile(row));
});

app.delete('/api/profiles/:id', (req, res) => {
  db.prepare('DELETE FROM profiles WHERE id = ?').run(req.params.id);
  res.status(204).end();
});

app.delete('/api/profiles', (req, res) => {
  db.prepare('DELETE FROM profiles').run();
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Marketing leads (email capture)
// ---------------------------------------------------------------------------
app.post('/api/leads', (req, res) => {
  const { email, name } = req.body || {};
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  try {
    db.prepare('INSERT OR IGNORE INTO leads (email, name) VALUES (?, ?)').run(email.trim().toLowerCase(), name || null);
    res.status(201).json({ ok: true });
  } catch (e) {
    console.error('Lead save error:', e);
    res.status(500).json({ error: 'Failed to save lead' });
  }
});

// ---------------------------------------------------------------------------
// Admin verification (developer unlock)
// ---------------------------------------------------------------------------
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '';
app.post('/api/admin/verify', (req, res) => {
  const { passcode } = req.body || {};
  if (!ADMIN_PASSCODE) {
    return res.status(503).json({ error: 'Admin passcode is not configured. Set ADMIN_PASSCODE in .env.local.' });
  }
  if (typeof passcode === 'string' && passcode === ADMIN_PASSCODE) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: 'Incorrect passcode' });
});

// ---------------------------------------------------------------------------
// Subscriptions & Stripe
// ---------------------------------------------------------------------------
const PRICE_IDS = {
  pro: process.env.STRIPE_PRICE_PRO,
  premium: process.env.STRIPE_PRICE_PREMIUM,
};

function getSubscription() {
  const sub = db.prepare('SELECT * FROM subscriptions ORDER BY id DESC LIMIT 1').get() || { plan: 'free', status: 'inactive' };
  // FAMILY_MODE=1 makes a private deployment treat everyone as Premium; this
  // is the one lookup used by both the status route and the voice token gate.
  return effectiveSubscription(sub, process.env.FAMILY_MODE);
}

function setSubscription(plan, status, customerId, subId) {
  const existing = db.prepare('SELECT id FROM subscriptions ORDER BY id DESC LIMIT 1').get();
  if (existing) {
    db.prepare("UPDATE subscriptions SET plan = ?, status = ?, stripe_customer_id = ?, stripe_subscription_id = ?, updated_at = datetime('now') WHERE id = ?")
      .run(plan, status, customerId || null, subId || null, existing.id);
  } else {
    db.prepare('INSERT INTO subscriptions (plan, status, stripe_customer_id, stripe_subscription_id) VALUES (?, ?, ?, ?)')
      .run(plan, status, customerId || null, subId || null);
  }
}

// Current subscription status (single-owner for now)
app.get('/api/subscription/status', (req, res) => {
  const sub = getSubscription();
  res.json({ plan: sub.plan, status: sub.status });
});

// Create a Stripe Checkout session for a plan
app.post('/api/checkout', async (req, res) => {
  const { plan, email } = req.body || {};
  if (!['pro', 'premium'].includes(plan)) {
    return res.status(400).json({ error: 'Invalid plan' });
  }
  if (!stripe) {
    return res.status(503).json({ error: 'Payments are not configured yet. Add STRIPE_SECRET_KEY to .env.local.' });
  }
  const priceId = PRICE_IDS[plan];
  if (!priceId) {
    return res.status(503).json({ error: `No Stripe price configured for plan "${plan}". Set STRIPE_PRICE_${plan.toUpperCase()} in .env.local.` });
  }
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      customer_email: email || undefined,
      success_url: `${req.protocol}://${req.get('host')}/?checkout=success`,
      cancel_url: `${req.protocol}://${req.get('host')}/?checkout=cancelled`,
      metadata: { plan },
    });
    res.json({ url: session.url });
  } catch (e) {
    console.error('Checkout error:', e);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
});

// ---------------------------------------------------------------------------
// Deterministic ephemeris
// ---------------------------------------------------------------------------
app.post('/api/ephemeris', (req, res) => {
  const { birthUtc, lat, lon } = req.body || {};
  if (!birthUtc || lat === undefined || lon === undefined || Number.isNaN(Number(lat)) || Number.isNaN(Number(lon))) {
    return res.status(400).json({ error: 'birthUtc, lat, and lon are required' });
  }
  try {
    const chart = computeChart({ birthUtc, lat: Number(lat), lon: Number(lon) });
    res.json(chart);
  } catch (e) {
    console.error('Ephemeris error:', e);
    res.status(500).json({ error: 'Failed to compute ephemeris' });
  }
});

// ---------------------------------------------------------------------------
// Daily forecast - consumed by Jarvis, not by the browser UI.
//
// Returns what is astronomically true today relative to a stored profile's
// natal chart. Deliberately no interpretation and no LLM: Jarvis phrases it,
// using its own memory of the user. See server/forecast.js.
//
// GET /api/forecast/daily?id=12
// GET /api/forecast/daily?name=Shailendra      (newest match wins)
app.get('/api/forecast/daily', (req, res) => {
  const { id, name } = req.query;
  if (!id && !name) {
    return res.status(400).json({ ok: false, error: 'id or name is required' });
  }

  const row = id
    ? db.prepare('SELECT * FROM profiles WHERE id = ?').get(id)
    : db.prepare('SELECT * FROM profiles WHERE name = ? ORDER BY created_at DESC').get(name);

  if (!row) return res.status(404).json({ ok: false, error: 'Profile not found' });

  try {
    res.json(dailyForecast(rowToProfile(row)));
  } catch (e) {
    if (e && e.code === 'INCOMPLETE_PROFILE') {
      // 422, not 500: the request was fine, the stored profile is not. A caller
      // can act on that difference, and it must never look like a server fault.
      return res.status(422).json({ ok: false, error: String(e.message) });
    }
    console.error('Forecast error:', e);
    res.status(500).json({ ok: false, error: 'Failed to compute forecast' });
  }
});

// ---------------------------------------------------------------------------
// Ollama proxy (keeps the API key server-side)
// ---------------------------------------------------------------------------
app.post('/api/ollama/chat', async (req, res) => {
  const { messages, temperature, json } = req.body || {};
  if (!Array.isArray(messages)) {
    return res.status(400).json({ error: 'messages array is required' });
  }
  try {
    const content = await callOllama(messages, { temperature, json });
    res.json({ content });
  } catch (err) {
    console.error('Ollama proxy error:', err);
    res.status(502).json({ error: err.message || 'Ollama request failed' });
  }
});

async function callOllama(messages, { temperature, json } = {}) {
  const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  // The previous default, deepseek-v4-flash:0731-cloud, was retired upstream
  // on 2026-09-25 and now returns HTTP 410; keep this in step with .env.local.
  const model = process.env.OLLAMA_MODEL || 'deepseek-v4.1-flash:cloud';
  const apiKey = process.env.OLLAMA_API_KEY || '';

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const body = { model, messages, stream: false };
  if (temperature !== undefined) body.temperature = temperature;
  if (json) body.format = 'json';

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Ollama request failed (${res.status}): ${text}`);
  }
  const data = await res.json();
  return data?.message?.content || '';
}

// ---------------------------------------------------------------------------
// Serve the built frontend (production). In dev, Vite serves the app and
// proxies /api to this server.
// ---------------------------------------------------------------------------
const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  // SPA fallback: serve index.html for any non-API GET request.
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    next();
  });
}

function rowToProfile(row) {
  return {
    id: String(row.id),
    name: row.name,
    dob: row.dob,
    time: row.time,
    location: row.location,
    lat: row.lat,
    lon: row.lon,
    locationType: row.location_type,
    timezone: row.timezone || undefined,
    lifeContext: row.life_context ? JSON.parse(row.life_context) : undefined,
    interview: row.interview ? JSON.parse(row.interview) : undefined,
    data: row.data ? JSON.parse(row.data) : undefined,
    date: row.created_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.listen(PORT, () => {
  console.log(`Celestial Insights server running on http://localhost:${PORT}`);
});

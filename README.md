# Celestial Insights

An AI-powered astrologer that generates detailed horoscopes, compatibility analyses, and life guidance from birth details — powered by Ollama (DeepSeek V4 Flash) and a SQLite backend.

## Features
- **Natal chart analysis** (Western & Vedic)
- **Compatibility match** (Pro)
- **AI astrologer chat** (Pro)
- **Yearly & decade forecasts**
- **Vedic depth**: Nakshatras, D-9 Navamsa, transits, Gun Milan
- **PDF report export** (Pro)
- **Profile storage** in SQLite (birth details + full chart data)
- **Landing page** with email capture and Stripe subscriptions

## Tech stack
- **Frontend**: React 19 + Vite + Tailwind (CDN)
- **Backend**: Node.js + Express + better-sqlite3
- **LLM**: Ollama (local server, `deepseek-v4-flash:0731-cloud`)
- **Payments**: Stripe (optional)

## Run locally

**Prerequisites:** Node.js 22+, Ollama running on `localhost:11434`

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` (see below).
3. Run the app (starts backend on **3001** + frontend on **5175**):
   ```bash
   npm run dev
   ```
4. Open http://localhost:5175

## Environment (`.env.local`)

| Variable | Purpose |
|----------|---------|
| `OLLAMA_BASE_URL` | Ollama server URL (default `http://localhost:11434`) |
| `OLLAMA_MODEL` | Model to use (default `deepseek-v4-flash:0731-cloud`) |
| `OLLAMA_API_KEY` | Optional — for direct Ollama cloud API |
| `STRIPE_SECRET_KEY` | Stripe secret key (enables checkout) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_PRO` | Stripe Price ID for the Pro plan |
| `STRIPE_PRICE_PREMIUM` | Stripe Price ID for the Premium plan |

## Production build

```bash
npm run build
npm start   # serves the built app + API on port 3001
```

## Deploying

The server serves both the API and the built frontend, so a single Node process is all you need.

### Option A — Render / Railway (easiest)
1. Push this repo to GitHub.
2. Create a new **Web Service** on Render (or Railway).
3. Build command: `npm install && npm run build`
4. Start command: `npm start`
5. Add the `.env.local` variables in the service's environment settings.
6. Set `PORT=3001` (or your platform's port).

### Option B — VPS (DigitalOcean, etc.)
1. Install Node 22+ and Ollama on the server.
2. Clone the repo, `npm install`, `npm run build`.
3. Run with a process manager:
   ```bash
   npm install -g pm2
   pm2 start server/index.js --name celestial
   ```
4. Put a reverse proxy (nginx/Caddy) in front of port 3001 and enable HTTPS.

### Stripe setup
1. Create a Stripe account and get your **secret key**.
2. Create **Pro** and **Premium** subscription products/prices in the Stripe dashboard.
3. Add the Price IDs to `.env.local`.
4. Set the webhook endpoint to `https://your-domain.com/api/stripe/webhook` and add the signing secret.

## Notes
- The Ollama server must be running for LLM features.
- Profiles are stored in `celestial.db` (gitignored).
- The migration from the old IndexedDB storage is automatic and safe (it never clears browser data).

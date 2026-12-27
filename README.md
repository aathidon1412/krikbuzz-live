# Krikbuzz Live

Real-time, mobile-first cricket match centre with sub-second WebSocket fan-out, sequenced reconnect replay, live over predictions, moderated fan chat, grounded AI commentary & **Ask the match**, and an offline-first PWA scorecard.

## Stack
- **Client:** React 18, TypeScript, Vite, Tailwind CSS, Lucide React, `vite-plugin-pwa`
- **Server:** Node.js, Express 4, `ws`, TypeScript, Zod
- **Data:** Neon PostgreSQL (`DATABASE_URL`), Upstash Redis (`REDIS_URL` with in-memory fallback)
- **AI:** Google Gemini (`GEMINI_API_KEY`) with deterministic fallbacks

## Setup

1. Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and build both client and server:
   ```bash
   npm run build
   ```
3. Start the server (runs idempotent schema + seed and serves `client/dist` on `PORT`):
   ```bash
   npm start
   ```

For local development with hot reload:
```bash
npm run dev:server
npm run dev:client
```

## Seeded Test Logins
Seeded automatically on startup by `server/src/db/seed.ts` using `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `FAN_SEED_EMAIL`, and `FAN_SEED_PASSWORD` from `.env`:
- **Admin:** `admin@krikbuzz.live` / `Admin@123` (can trigger `POST /api/matches/:id/simulate` via the header **Simulate Ball** button)
- **Fan:** `fan@krikbuzz.live` / `Fan@123` (cannot simulate balls — receives `403`)

*(Local `.env.example` provides placeholder values that you can override for your own environment.)*

## Feature Matrix

| Milestone | Feature | Status |
| :--- | :--- | :--- |
| M1 | Auth (JWT + bcrypt), `fan`/`admin` role guards, safe signup | Done |
| M2 | Sequenced balls, scorecard math (`WD`/`NB` extras, `RR`), 3s simulator, admin simulate | Done |
| M3 | WebSocket hub (`/ws`) with buffer-and-flush reconnect replay + 25s heartbeat | Done |
| M4 | Over run-bucket predictions (`0-5`, `6-10`, `11+`), lock/duplicate `409`, 10/3/0 leaderboard | Done |
| M5 | Fan chat, Redis rate limit (5 msgs / 10s → `429`), Gemini moderation + profanity fallback (`422`) | Done |
| M6 | Fire-and-forget AI 1-line commentary + strictly grounded **Ask the match** | Done |
| M7 | Minimalist matte dark mobile-first UI, Lucide icons, responsive `lg:` 2-column split | Done |
| Bonus | Offline-first PWA scorecard (`vite-plugin-pwa` + `localStorage` snapshot + `since=<seq>` catch-up) | Done |

## Tests

```bash
# Pure unit tests (scorecard math + 10/3/0 prediction scoring)
npm run test:unit

# REST API contract tests (requires running server)
npm run test:contract

# 50 concurrent WS clients (< 1s fan-out) + reconnect replay dedup
npm run test:ws
```

## Render Deployment Note
Deployed as a single Render Web Service using `npm run build` and `npm start`. On Render's free tier, the service spins down after inactivity and takes ~1 minute to wake on the first request to `/api/health`.

## AI Usage Log
- Built with Antigravity AI coding assistant for architecture scaffolding, TypeScript implementation, test authoring, and documentation review. All Gemini runtime prompts enforce strict JSON grounding and deterministic fallbacks.

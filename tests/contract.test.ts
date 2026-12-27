import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

// Load .env values without printing them so npm run test:contract works out of the box
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim();
    }
  }
}

const PORT = process.env.PORT || '4000';
const BASE = process.env.TEST_BASE_URL || `http://localhost:${PORT}`;
const ADMIN_EMAIL = process.env.ADMIN_SEED_EMAIL || 'admin@krikbuzz.local';
const ADMIN_PASSWORD = process.env.ADMIN_SEED_PASSWORD || 'ChangeMeAdmin123!';
const FAN_EMAIL = process.env.FAN_SEED_EMAIL || 'fan@krikbuzz.local';
const FAN_PASSWORD = process.env.FAN_SEED_PASSWORD || 'ChangeMeFan123!';

async function req(path: string, init: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

describe('REST API contract', () => {
  it('health returns ok', async () => {
    const r = await req('/api/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: 'ok' });
  });

  it('matches includes demo and balls since works', async () => {
    const r = await req('/api/matches');
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.matches)).toBe(true);
    expect(r.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);

    const b = await req('/api/matches/demo/balls?since=0');
    expect(b.status).toBe(200);
    expect(Array.isArray(b.body.balls)).toBe(true);
    for (let i = 1; i < b.body.balls.length; i++) {
      expect(b.body.balls[i].seq).toBeGreaterThan(b.body.balls[i - 1].seq);
    }
  });

  it('enforces auth, role guards, prediction locks, chat 422/429, and ask endpoint', async () => {
    const fanLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: FAN_EMAIL, password: FAN_PASSWORD }),
    });
    expect(fanLogin.status).toBe(200);
    const fanToken = fanLogin.body.token as string;
    expect(fanLogin.body.user.role).toBe('fan');

    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.token as string;
    expect(adminLogin.body.user.role).toBe('admin');

    // Fan forbidden on simulate
    const simFan = await req('/api/matches/demo/simulate', { method: 'POST' }, fanToken);
    expect(simFan.status).toBe(403);

    // Admin allowed on simulate
    const simAdmin = await req('/api/matches/demo/simulate', { method: 'POST' }, adminToken);
    expect(simAdmin.status).toBe(200);
    expect(simAdmin.body.ball.seq).toBeGreaterThan(0);

    // Signup always creates fan even if role: admin supplied
    const testEmail = `test_${Date.now()}@example.com`;
    const signup = await req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: testEmail, password: 'Password123!', name: 'Test User', role: 'admin' }),
    });
    expect(signup.status).toBe(201);
    expect(signup.body.user.role).toBe('fan');
    const newToken = signup.body.token as string;

    // Prediction duplicate check on future over
    const matches = await req('/api/matches');
    const demo = matches.body.matches.find((m: { id: string }) => m.id === 'demo');
    const futureOver = demo.current_over + 2;

    const p1 = await req('/api/matches/demo/predictions', {
      method: 'POST',
      body: JSON.stringify({ innings: demo.current_innings, over: futureOver, bucket: '6-10' }),
    }, newToken);
    expect(p1.status).toBe(201);

    const p2 = await req('/api/matches/demo/predictions', {
      method: 'POST',
      body: JSON.stringify({ innings: demo.current_innings, over: futureOver, bucket: '11+' }),
    }, newToken);
    expect(p2.status).toBe(409);

    // Locked over check
    const pLocked = await req('/api/matches/demo/predictions', {
      method: 'POST',
      body: JSON.stringify({ innings: demo.current_innings, over: demo.current_over, bucket: '0-5' }),
    }, newToken);
    expect(pLocked.status).toBe(409);

    // Chat 422 abusive moderation
    const abusive = await req('/api/matches/demo/chat', {
      method: 'POST',
      body: JSON.stringify({ text: 'you are a fucking idiot' }),
    }, newToken);
    expect(abusive.status).toBe(422);

    // Chat 429 rate limit (5 / 10s)
    const rlStatuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const c = await req('/api/matches/demo/chat', {
        method: 'POST',
        body: JSON.stringify({ text: `Great shot #${i}` }),
      }, newToken);
      rlStatuses.push(c.status);
    }
    expect(rlStatuses).toContain(429);

    // Ask the match returns { answer }
    const askRes = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the current run rate?' }),
    });
    expect(askRes.status).toBe(200);
    expect(typeof askRes.body.answer).toBe('string');
    expect(askRes.body.answer.length).toBeGreaterThan(0);
  }, 30000);
});

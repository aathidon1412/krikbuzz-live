import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { comparePassword, hashPassword, signToken, type UserRole } from '../lib/auth.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().trim().min(1).max(80),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/api/auth/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);

  try {
    // Always ignore any role supplied by client; public signup creates 'fan' only.
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'fan')
       RETURNING id, email, name, role`,
      [email, passwordHash, parsed.data.name]
    );
    const user = result.rows[0] as { id: number; email: string; name: string; role: UserRole };
    const token = signToken(user);
    res.status(201).json({ token, user });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }
    console.error('[auth] signup error:', err);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

authRouter.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT id, email, password_hash, name, role FROM users WHERE email = $1`,
      [parsed.data.email.toLowerCase()]
    );
    const row = result.rows[0];
    if (!row) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const ok = await comparePassword(parsed.data.password, row.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const user = { id: row.id, email: row.email, name: row.name, role: row.role as UserRole };
    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    console.error('[auth] login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

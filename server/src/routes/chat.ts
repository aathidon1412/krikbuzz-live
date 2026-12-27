import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';
import { checkRateLimit } from '../redis/client.js';
import { moderateMessage } from '../ai/gemini.js';
import { broadcastEvent } from '../ws/hub.js';

export const chatRouter = Router();

const chatSchema = z.object({
  text: z.string().trim().min(1).max(280),
});

chatRouter.get('/api/matches/:id/chat', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, match_id, user_id, user_name, text, created_at
       FROM chat_messages
       WHERE match_id = $1
       ORDER BY created_at DESC
       LIMIT 60`,
      [req.params.id]
    );
    res.json({
      messages: result.rows.reverse().map((row) => ({
        ...row,
        created_at: new Date(row.created_at).toISOString(),
      })),
    });
  } catch (err) {
    console.error('[chat] history error:', err);
    res.status(500).json({ error: 'Failed to load chat' });
  }
});

chatRouter.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message must be 1 to 280 characters' });
    return;
  }

  const matchId = req.params.id;
  const user = req.user!;

  // 5 messages / 10 seconds per user per match
  const limit = await checkRateLimit(`chat_rl:${matchId}:${user.id}`, 5, 10);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      error: 'Rate limit exceeded (max 5 messages per 10 seconds)',
      retryAfterSec: limit.retryAfterSec,
    });
    return;
  }

  const mod = await moderateMessage(parsed.data.text);
  if (!mod.allowed) {
    res.status(422).json({
      error: 'Message blocked by moderation',
      reason: mod.reason,
    });
    return;
  }

  try {
    const insertRes = await pool.query(
      `INSERT INTO chat_messages (match_id, user_id, user_name, text)
       VALUES ($1, $2, $3, $4)
       RETURNING id, match_id, user_id, user_name, text, created_at`,
      [matchId, user.id, user.name, parsed.data.text]
    );
    const msg = {
      ...insertRes.rows[0],
      created_at: new Date(insertRes.rows[0].created_at).toISOString(),
    };

    broadcastEvent(matchId, { type: 'chat', message: msg });
    res.status(201).json({ message: msg });
  } catch (err) {
    console.error('[chat] insert error:', err);
    res.status(500).json({ error: 'Failed to post chat message' });
  }
});

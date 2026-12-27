import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth } from '../lib/auth.js';

export const predictionsRouter = Router();

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1).max(50),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

predictionsRouter.post('/api/matches/:id/predictions', requireAuth, async (req, res) => {
  const parsed = predictionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid prediction payload', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const matchId = req.params.id;
  const userId = req.user!.id;
  const { innings, over, bucket } = parsed.data;

  try {
    const matchRes = await pool.query(
      `SELECT cycle_num, current_innings, current_over FROM matches WHERE id = $1`,
      [matchId]
    );
    if (matchRes.rows.length === 0) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const { cycle_num: cycleNum, current_innings: currentInnings, current_over: currentOver } = matchRes.rows[0];
    if (innings < currentInnings || (innings === currentInnings && over <= currentOver)) {
      res.status(409).json({ error: `Over ${over} is already locked` });
      return;
    }

    const insertRes = await pool.query(
      `INSERT INTO predictions (match_id, user_id, cycle_num, innings, over_num, bucket)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, match_id, user_id, cycle_num, innings, over_num, bucket, points_awarded, created_at`,
      [matchId, userId, cycleNum, innings, over, bucket]
    );

    res.status(201).json({ prediction: insertRes.rows[0] });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'You already submitted a prediction for this over' });
      return;
    }
    console.error('[predictions] submit error:', err);
    res.status(500).json({ error: 'Failed to submit prediction' });
  }
});

predictionsRouter.get('/api/matches/:id/predictions/me', requireAuth, async (req, res) => {
  try {
    const matchRes = await pool.query(`SELECT cycle_num FROM matches WHERE id = $1`, [req.params.id]);
    const cycleNum = matchRes.rows[0]?.cycle_num ?? 1;

    const result = await pool.query(
      `SELECT id, innings, over_num, bucket, points_awarded, created_at
       FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND cycle_num = $3
       ORDER BY innings DESC, over_num DESC`,
      [req.params.id, req.user!.id, cycleNum]
    );
    res.json({ predictions: result.rows });
  } catch (err) {
    console.error('[predictions] me error:', err);
    res.status(500).json({ error: 'Failed to load predictions' });
  }
});

predictionsRouter.get('/api/matches/:id/leaderboard', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         u.id AS "userId",
         u.name,
         COALESCE(SUM(p.points_awarded), 0)::int AS points,
         COUNT(*) FILTER (WHERE p.points_awarded = 10)::int AS "exactHits"
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY u.id, u.name
       ORDER BY points DESC, "exactHits" DESC, u.name ASC
       LIMIT 50`,
      [req.params.id]
    );

    const leaderboard = result.rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.userId,
      name: row.name,
      points: row.points,
      exactHits: row.exactHits,
    }));

    res.json({ leaderboard });
  } catch (err) {
    console.error('[leaderboard] error:', err);
    res.status(500).json({ error: 'Failed to load leaderboard' });
  }
});

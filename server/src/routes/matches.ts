import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../lib/auth.js';
import { computeScorecard, type BallRecord } from '../lib/scorecard.js';
import { emitNextBall } from '../simulator/loop.js';

export const matchesRouter = Router();

matchesRouter.get('/api/matches', async (_req, res) => {
  try {
    const matchRes = await pool.query(
      `SELECT id, title, team_a, team_b, status, cycle_num, current_innings, current_over, target_runs
       FROM matches
       ORDER BY created_at ASC`
    );

    const matches = await Promise.all(
      matchRes.rows.map(async (m) => {
        const ballsRes = await pool.query(
          `SELECT seq, innings, over_num, ball_in_over, is_legal, runs_scored, extras_type, is_wicket
           FROM balls
           WHERE match_id = $1 AND cycle_num = $2 AND innings = $3
           ORDER BY seq ASC`,
          [m.id, m.cycle_num, m.current_innings]
        );
        const scorecard = computeScorecard(ballsRes.rows as BallRecord[], m.current_innings);
        return {
          ...m,
          scorecard,
        };
      })
    );

    res.json({ matches });
  } catch (err) {
    console.error('[matches] list error:', err);
    res.status(500).json({ error: 'Failed to load matches' });
  }
});

matchesRouter.get('/api/matches/:id/balls', async (req, res) => {
  const matchId = req.params.id;
  const sinceRaw = req.query.since ?? '0';
  const sinceNum = Number(sinceRaw);
  if (!Number.isInteger(sinceNum) || sinceNum < 0) {
    res.status(400).json({ error: 'since must be a non-negative integer' });
    return;
  }

  try {
    const result = await pool.query(
      `SELECT seq, match_id, cycle_num, innings, over_num, ball_in_over, is_legal,
              runs_scored, extras_type, is_wicket, batter, bowler, event_text, commentary, created_at
       FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC`,
      [matchId, sinceNum]
    );

    res.json({
      balls: result.rows.map((row) => ({
        ...row,
        created_at: new Date(row.created_at).toISOString(),
      })),
    });
  } catch (err) {
    console.error('[matches] balls error:', err);
    res.status(500).json({ error: 'Failed to load balls' });
  }
});

matchesRouter.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  try {
    const ball = await emitNextBall(req.params.id);
    res.status(200).json({ ball });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Simulation error';
    if (msg.includes('not found')) {
      res.status(404).json({ error: msg });
      return;
    }
    console.error('[matches] simulate error:', err);
    res.status(500).json({ error: 'Failed to simulate ball' });
  }
});

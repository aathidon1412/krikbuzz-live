import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { computeScorecard, formatBallBadge, type BallRecord } from '../lib/scorecard.js';
import { answerMatchQuestion, type GroundedMatchStats } from '../ai/gemini.js';

export const askRouter = Router();

const askSchema = z.object({
  question: z.string().trim().min(1).max(400),
});

askRouter.post('/api/matches/:id/ask', async (req, res) => {
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Question is required' });
    return;
  }

  const matchId = req.params.id;
  try {
    const matchRes = await pool.query(
      `SELECT title, cycle_num, current_innings, target_runs FROM matches WHERE id = $1`,
      [matchId]
    );
    if (matchRes.rows.length === 0) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const { title, cycle_num: cycleNum, current_innings: currentInnings, target_runs: targetRuns } = matchRes.rows[0];
    const ballsRes = await pool.query(
      `SELECT seq, innings, over_num, ball_in_over, is_legal, runs_scored, extras_type, is_wicket, batter, bowler
       FROM balls
       WHERE match_id = $1 AND cycle_num = $2 AND innings = $3
       ORDER BY seq ASC`,
      [matchId, cycleNum, currentInnings]
    );

    const balls = ballsRes.rows as Array<BallRecord & { batter: string; bowler: string }>;
    const summary = computeScorecard(balls, currentInnings);

    const battersMap = new Map<string, { name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }>();
    const bowlersMap = new Map<string, { name: string; wickets: number; runsConceded: number; legalBalls: number }>();
    const oversMap = new Map<number, { over: number; runs: number; wickets: number }>();

    for (const b of balls) {
      const bat = battersMap.get(b.batter) ?? { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
      if (!b.extras_type) {
        bat.runs += b.runs_scored;
        if (b.runs_scored === 4) bat.fours += 1;
        if (b.runs_scored === 6) bat.sixes += 1;
      }
      if (b.is_legal) bat.balls += 1;
      if (b.is_wicket) bat.out = true;
      battersMap.set(b.batter, bat);

      const bowl = bowlersMap.get(b.bowler) ?? { name: b.bowler, wickets: 0, runsConceded: 0, legalBalls: 0 };
      bowl.runsConceded += b.runs_scored;
      if (b.is_legal) bowl.legalBalls += 1;
      if (b.is_wicket) bowl.wickets += 1;
      bowlersMap.set(b.bowler, bowl);

      const ov = oversMap.get(b.over_num) ?? { over: b.over_num, runs: 0, wickets: 0 };
      ov.runs += b.runs_scored;
      if (b.is_wicket) ov.wickets += 1;
      oversMap.set(b.over_num, ov);
    }

    const batterStats = Array.from(battersMap.values()).sort((a, b) => b.runs - a.runs);
    const bowlerStats = Array.from(bowlersMap.values()).sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
    const last5Overs = Array.from(oversMap.values()).sort((a, b) => a.over - b.over).slice(-5);

    const stats: GroundedMatchStats = {
      matchTitle: title,
      innings: currentInnings,
      score: summary.totalRuns,
      wickets: summary.wickets,
      overs: summary.overs,
      runRate: summary.runRate,
      targetRuns,
      topScorer: batterStats[0]
        ? { name: batterStats[0].name, runs: batterStats[0].runs, balls: batterStats[0].balls }
        : null,
      topWicketTaker: bowlerStats[0]
        ? { name: bowlerStats[0].name, wickets: bowlerStats[0].wickets, runsConceded: bowlerStats[0].runsConceded }
        : null,
      batterStats,
      bowlerStats,
      last5Overs,
      last6Balls: balls.slice(-6).map(formatBallBadge),
    };

    const answer = await answerMatchQuestion(parsed.data.question, stats);
    res.json({ answer });
  } catch (err) {
    console.error('[ask] error:', err);
    res.status(500).json({ error: 'Failed to answer question' });
  }
});

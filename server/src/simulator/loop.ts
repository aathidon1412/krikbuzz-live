import { pool } from '../db/pool.js';
import { computeScorecard, type BallRecord } from '../lib/scorecard.js';
import { scorePrediction, type PredictionBucket } from '../lib/predictions.js';
import { generateBallCommentary, fallbackCommentary } from '../ai/gemini.js';
import { broadcastBall, broadcastEvent, getConnectedClientCount } from '../ws/hub.js';

const IND_BATTERS = ['R. Sharma', 'V. Kohli', 'S. Yadav', 'H. Pandya', 'R. Jadeja', 'R. Pant'];
const AUS_BATTERS = ['D. Warner', 'T. Head', 'S. Smith', 'G. Maxwell', 'M. Marsh', 'P. Cummins'];
const IND_BOWLERS = ['J. Bumrah', 'M. Shami', 'A. Singh', 'K. Yadav'];
const AUS_BOWLERS = ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa'];

const MAX_OVERS_PER_INNINGS = 20;

interface RandomBallOutcome {
  runsScored: number;
  extrasType: 'WD' | 'NB' | null;
  isLegal: boolean;
  isWicket: boolean;
}

function rollBallOutcome(): RandomBallOutcome {
  const r = Math.random();
  if (r < 0.05) return { runsScored: 1, extrasType: 'WD', isLegal: false, isWicket: false };
  if (r < 0.08) return { runsScored: 1, extrasType: 'NB', isLegal: false, isWicket: false };
  if (r < 0.14) return { runsScored: 0, extrasType: null, isLegal: true, isWicket: true };
  if (r < 0.42) return { runsScored: 0, extrasType: null, isLegal: true, isWicket: false };
  if (r < 0.68) return { runsScored: 1, extrasType: null, isLegal: true, isWicket: false };
  if (r < 0.80) return { runsScored: 2, extrasType: null, isLegal: true, isWicket: false };
  if (r < 0.92) return { runsScored: 4, extrasType: null, isLegal: true, isWicket: false };
  return { runsScored: 6, extrasType: null, isLegal: true, isWicket: false };
}

function buildEventText(
  outcome: RandomBallOutcome,
  batter: string,
  bowler: string
): string {
  if (outcome.isWicket) return `WICKET! ${batter} dismissed by ${bowler}`;
  if (outcome.extrasType === 'WD') return `Wide ball by ${bowler}`;
  if (outcome.extrasType === 'NB') return `No ball by ${bowler}`;
  if (outcome.runsScored === 6) return `SIX! ${batter} smashes ${bowler}`;
  if (outcome.runsScored === 4) return `FOUR! ${batter} drives ${bowler}`;
  if (outcome.runsScored === 0) return `Dot ball, ${bowler} to ${batter}`;
  return `${outcome.runsScored} run${outcome.runsScored > 1 ? 's' : ''} by ${batter} off ${bowler}`;
}

export async function emitNextBall(matchId: string) {
  const client = await pool.connect();
  let committedBall: {
    seq: number;
    matchId: string;
    cycle_num: number;
    innings: number;
    over_num: number;
    ball_in_over: number;
    is_legal: boolean;
    runs_scored: number;
    extras_type: 'WD' | 'NB' | null;
    is_wicket: boolean;
    batter: string;
    bowler: string;
    event_text: string;
    commentary: string | null;
    created_at: string;
  } | null = null;
  let scorecardSnapshot: ReturnType<typeof computeScorecard> | null = null;
  let completedOverToScore: { cycleNum: number; innings: number; overNum: number } | null = null;

  try {
    await client.query('BEGIN');

    // Lock match row so concurrent simulator + admin /simulate never collide on seq
    const matchRes = await client.query(
      `SELECT id, cycle_num, current_innings, current_over, target_runs
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId]
    );
    if (matchRes.rows.length === 0) {
      await client.query('ROLLBACK');
      throw new Error(`Match ${matchId} not found`);
    }

    let cycleNum: number = matchRes.rows[0].cycle_num;
    let innings: number = matchRes.rows[0].current_innings;
    let targetRuns: number | null = matchRes.rows[0].target_runs;

    const existingBallsRes = await client.query(
      `SELECT seq, innings, over_num, ball_in_over, is_legal, runs_scored, extras_type, is_wicket
       FROM balls
       WHERE match_id = $1 AND cycle_num = $2 AND innings = $3
       ORDER BY seq ASC`,
      [matchId, cycleNum, innings]
    );

    const existing = existingBallsRes.rows as BallRecord[];
    const currentSummary = computeScorecard(existing, innings);

    // Rollover seamlessly if innings/match finished, keeping seq globally monotonic
    const inningsDone =
      currentSummary.legalBalls >= MAX_OVERS_PER_INNINGS * 6 ||
      currentSummary.wickets >= 10 ||
      (innings === 2 && targetRuns !== null && currentSummary.totalRuns > targetRuns);

    if (inningsDone) {
      if (innings === 1) {
        innings = 2;
        targetRuns = currentSummary.totalRuns + 1;
      } else {
        cycleNum += 1;
        innings = 1;
        targetRuns = null;
      }
      await client.query(
        `UPDATE matches
         SET cycle_num = $2, current_innings = $3, current_over = 1, target_runs = $4
         WHERE id = $1`,
        [matchId, cycleNum, innings, targetRuns]
      );
    }

    const activeBallsRes = inningsDone
      ? { rows: [] as BallRecord[] }
      : existingBallsRes;
    const activeBalls = activeBallsRes.rows as BallRecord[];
    const activeLegalCount = activeBalls.filter((b) => b.is_legal).length;
    const overNum = Math.floor(activeLegalCount / 6) + 1;
    const ballInOver = (activeLegalCount % 6) + 1;

    const seqRes = await client.query(
      `SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM balls WHERE match_id = $1`,
      [matchId]
    );
    const nextSeq: number = Number(seqRes.rows[0].next_seq);

    const batters = innings === 1 ? IND_BATTERS : AUS_BATTERS;
    const bowlers = innings === 1 ? AUS_BOWLERS : IND_BOWLERS;
    const currentWickets = activeBalls.filter((b) => b.is_wicket).length;
    const batter = batters[Math.min(currentWickets, batters.length - 1)];
    const bowler = bowlers[(overNum - 1) % bowlers.length];

    const outcome = rollBallOutcome();
    const eventText = buildEventText(outcome, batter, bowler);

    const insertRes = await client.query(
      `INSERT INTO balls (
         match_id, seq, cycle_num, innings, over_num, ball_in_over,
         is_legal, runs_scored, extras_type, is_wicket, batter, bowler, event_text
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING seq, match_id, cycle_num, innings, over_num, ball_in_over,
                 is_legal, runs_scored, extras_type, is_wicket, batter, bowler,
                 event_text, commentary, created_at`,
      [
        matchId,
        nextSeq,
        cycleNum,
        innings,
        overNum,
        ballInOver,
        outcome.isLegal,
        outcome.runsScored,
        outcome.extrasType,
        outcome.isWicket,
        batter,
        bowler,
        eventText,
      ]
    );

    const row = insertRes.rows[0];
    const newLegalCount = activeLegalCount + (outcome.isLegal ? 1 : 0);
    const newCurrentOver = Math.floor(newLegalCount / 6) + 1;

    await client.query(
      `UPDATE matches SET current_over = $2, current_innings = $3, cycle_num = $4, target_runs = $5 WHERE id = $1`,
      [matchId, newCurrentOver, innings, cycleNum, targetRuns]
    );

    if (outcome.isLegal && newLegalCount % 6 === 0) {
      completedOverToScore = { cycleNum, innings, overNum };
    }

    await client.query('COMMIT');

    committedBall = {
      seq: row.seq,
      matchId: row.match_id,
      cycle_num: row.cycle_num,
      innings: row.innings,
      over_num: row.over_num,
      ball_in_over: row.ball_in_over,
      is_legal: row.is_legal,
      runs_scored: row.runs_scored,
      extras_type: row.extras_type,
      is_wicket: row.is_wicket,
      batter: row.batter,
      bowler: row.bowler,
      event_text: row.event_text,
      commentary: row.commentary,
      created_at: new Date(row.created_at).toISOString(),
    };

    const updatedBalls = [...activeBalls, committedBall];
    scorecardSnapshot = computeScorecard(updatedBalls, innings);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (!committedBall) throw new Error('Failed to commit ball');

  // 1. Fan out immediately BEFORE waiting on AI commentary
  broadcastBall(matchId, { type: 'ball', ...committedBall });
  if (scorecardSnapshot) {
    broadcastEvent(matchId, {
      type: 'scorecard',
      matchId,
      cycle_num: committedBall.cycle_num,
      scorecard: scorecardSnapshot,
    });
  }

  // 2. Score completed over predictions asynchronously
  if (completedOverToScore) {
    scoreCompletedOver(matchId, completedOverToScore.cycleNum, completedOverToScore.innings, completedOverToScore.overNum)
      .catch((err) => console.error('[predictions] scoring failed:', err));
  }

  // 3. Fire-and-forget 1-line AI commentary (only call Gemini when clients connected)
  const ballForCommentary = committedBall;
  void (async () => {
    try {
      const input = {
        over: ballForCommentary.over_num,
        ball: ballForCommentary.ball_in_over,
        batter: ballForCommentary.batter,
        bowler: ballForCommentary.bowler,
        runs: ballForCommentary.runs_scored,
        extras: ballForCommentary.extras_type,
        isWicket: ballForCommentary.is_wicket,
      };
      const line =
        getConnectedClientCount(matchId) > 0
          ? await generateBallCommentary(input)
          : fallbackCommentary(input);

      await pool.query(
        `UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2`,
        [matchId, ballForCommentary.seq, line]
      );

      broadcastEvent(matchId, {
        type: 'commentary',
        matchId,
        seq: ballForCommentary.seq,
        commentary: line,
      });
    } catch (err) {
      console.error('[commentary] failed:', err);
    }
  })();

  return committedBall;
}

async function scoreCompletedOver(
  matchId: string,
  cycleNum: number,
  innings: number,
  overNum: number
): Promise<void> {
  const runsRes = await pool.query(
    `SELECT COALESCE(SUM(runs_scored), 0) AS total_runs
     FROM balls
     WHERE match_id = $1 AND cycle_num = $2 AND innings = $3 AND over_num = $4`,
    [matchId, cycleNum, innings, overNum]
  );
  const actualRuns = Number(runsRes.rows[0].total_runs);

  const predsRes = await pool.query(
    `SELECT id, bucket
     FROM predictions
     WHERE match_id = $1 AND cycle_num = $2 AND innings = $3 AND over_num = $4 AND points_awarded IS NULL`,
    [matchId, cycleNum, innings, overNum]
  );

  if (predsRes.rows.length === 0) return;

  for (const pred of predsRes.rows) {
    const pts = scorePrediction(pred.bucket as PredictionBucket, actualRuns);
    await pool.query(
      `UPDATE predictions SET points_awarded = $2 WHERE id = $1`,
      [pred.id, pts]
    );
  }

  broadcastEvent(matchId, {
    type: 'leaderboard_update',
    matchId,
    innings,
    over: overNum,
    actualRuns,
  });
}

let timer: NodeJS.Timeout | null = null;
let ticking = false;

export function startDemoSimulator(matchId = 'demo', intervalMs = 3000): void {
  if (timer) return;
  timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      await emitNextBall(matchId);
    } catch (err) {
      console.error('[simulator] tick error (ignored to keep server alive):', err);
    } finally {
      ticking = false;
    }
  }, intervalMs);
  console.log(`[simulator] running for "${matchId}" every ${intervalMs}ms`);
}

export function stopDemoSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

export interface BallRecord {
  seq: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  is_legal: boolean;
  runs_scored: number;
  extras_type: 'WD' | 'NB' | null;
  is_wicket: boolean;
  batter?: string;
  bowler?: string;
  event_text?: string;
  commentary?: string | null;
}

export interface ScorecardSummary {
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  lastSix: string[];
  innings: number;
  currentOver: number;
  lastSeq: number;
}

export function formatBallBadge(ball: Pick<BallRecord, 'runs_scored' | 'extras_type' | 'is_wicket'>): string {
  if (ball.is_wicket) return 'W';
  if (ball.extras_type === 'WD') return 'WD';
  if (ball.extras_type === 'NB') return 'NB';
  return String(ball.runs_scored);
}

export function computeOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function computeRunRate(totalRuns: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((totalRuns / (legalBalls / 6)).toFixed(2));
}

export function computeScorecard(balls: BallRecord[], fallbackInnings = 1): ScorecardSummary {
  if (balls.length === 0) {
    return {
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
      lastSix: [],
      innings: fallbackInnings,
      currentOver: 1,
      lastSeq: 0,
    };
  }

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let lastSeq = 0;

  for (const b of balls) {
    totalRuns += Number(b.runs_scored) || 0;
    if (b.is_wicket) wickets += 1;
    if (b.is_legal) legalBalls += 1;
    if (b.seq > lastSeq) lastSeq = b.seq;
  }

  const last = balls[balls.length - 1];
  const currentOver = Math.floor(legalBalls / 6) + 1;

  return {
    totalRuns,
    wickets,
    legalBalls,
    overs: computeOvers(legalBalls),
    runRate: computeRunRate(totalRuns, legalBalls),
    lastSix: balls.slice(-6).map(formatBallBadge),
    innings: last.innings,
    currentOver,
    lastSeq,
  };
}

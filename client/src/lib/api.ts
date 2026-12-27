export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface Scorecard {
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

export interface MatchSummary {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  cycle_num: number;
  current_innings: number;
  current_over: number;
  target_runs: number | null;
  scorecard: Scorecard;
}

export interface BallEvent {
  seq: number;
  matchId?: string;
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
}

export interface ChatMessage {
  id: number;
  match_id: string;
  user_id: number;
  user_name: string;
  text: string;
  created_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  name: string;
  points: number;
  exactHits: number;
}

export interface PredictionRecord {
  id: number;
  innings: number;
  over_num: number;
  bucket: '0-5' | '6-10' | '11+';
  points_awarded: number | null;
  created_at: string;
}

export class ApiError extends Error {
  status: number;
  reason?: string;
  retryAfterSec?: number;

  constructor(status: number, message: string, reason?: string, retryAfterSec?: number) {
    super(message);
    this.status = status;
    this.reason = reason;
    this.retryAfterSec = retryAfterSec;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error || `Request failed (${res.status})`,
      data?.reason,
      data?.retryAfterSec
    );
  }
  return data as T;
}

export function ballBadgeLabel(ball: Pick<BallEvent, 'runs_scored' | 'extras_type' | 'is_wicket'>): string {
  if (ball.is_wicket) return 'W';
  if (ball.extras_type === 'WD') return 'WD';
  if (ball.extras_type === 'NB') return 'NB';
  return String(ball.runs_scored);
}

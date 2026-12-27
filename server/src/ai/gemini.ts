import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/env.js';

const genAI = env.GEMINI_API_KEY ? new GoogleGenerativeAI(env.GEMINI_API_KEY) : null;
const MODEL_NAME = 'gemini-2.0-flash';

const PROFANITY_PATTERNS: RegExp[] = [
  /\bfuck\w*/i,
  /\bmotherfuck\w*/i,
  /\bshit\w*/i,
  /\bbitch\w*/i,
  /\basshole\w*/i,
  /\bbastard\w*/i,
  /\bcunt\w*/i,
  /\bdick\w*/i,
  /\bwhore\w*/i,
  /\bslut\w*/i,
  /\bnigg\w*/i,
  /\bfaggot\w*/i,
  /\bkys\b/i,
  /\bkill\s+yourself\b/i,
];

function deterministicModeration(text: string): { allowed: boolean; reason: string } {
  for (const regex of PROFANITY_PATTERNS) {
    if (regex.test(text)) {
      return { allowed: false, reason: 'Contains abusive or profane language' };
    }
  }
  return { allowed: true, reason: 'ok' };
}

export async function moderateMessage(text: string): Promise<{ allowed: boolean; reason: string }> {
  // Fast deterministic pre-check for blatant slurs/profanity
  const preCheck = deterministicModeration(text);
  if (!preCheck.allowed) return preCheck;

  if (!genAI) {
    return { allowed: true, reason: 'ok' };
  }

  try {
    const model = genAI.getGenerativeModel({ model: MODEL_NAME });
    const prompt = `You are a chat moderator for a live cricket match fan chat.
Decide if this fan message is allowed.
ALLOW normal passionate cricket banter such as: "destroy them", "smashed", "dead ball", "robbed", "what a fraud bowler", "cook them", "brutal over".
BLOCK hate speech, slurs, harassment, threats of real-world violence, severe profanity, or spam.
Reply strictly with raw JSON only: {"allowed": true|false, "reason": "short reason"}

Message: ${JSON.stringify(text)}`;

    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500)),
    ]);

    const raw = result.response.text().trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return preCheck;
    const parsed = JSON.parse(jsonMatch[0]) as { allowed?: boolean; reason?: string };
    return {
      allowed: typeof parsed.allowed === 'boolean' ? parsed.allowed : true,
      reason: typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : 'ok',
    };
  } catch {
    return preCheck;
  }
}

export interface BallCommentaryInput {
  over: number;
  ball: number;
  batter: string;
  bowler: string;
  runs: number;
  extras: 'WD' | 'NB' | null;
  isWicket: boolean;
}

export function fallbackCommentary(input: BallCommentaryInput): string {
  const { batter, bowler, runs, extras, isWicket } = input;
  if (isWicket) return `OUT! ${bowler} strikes and removes ${batter}.`;
  if (extras === 'WD') return `Wide from ${bowler}, extra run added to the total.`;
  if (extras === 'NB') return `No-ball by ${bowler}, ${runs} added from the delivery.`;
  if (runs === 6) return `SIX! ${batter} launches ${bowler} over the boundary.`;
  if (runs === 4) return `FOUR! ${batter} threads ${bowler} away to the fence.`;
  if (runs === 0) return `Dot ball, ${bowler} keeps ${batter} quiet.`;
  return `${batter} takes ${runs} run${runs > 1 ? 's' : ''} off ${bowler}.`;
}

export async function generateBallCommentary(input: BallCommentaryInput): Promise<string> {
  if (!genAI) return fallbackCommentary(input);

  try {
    const model = genAI.getGenerativeModel({ model: MODEL_NAME });
    const prompt = `Write exactly 1 crisp cricket commentary sentence (max 18 words) using ONLY these facts. Do not invent match score, history, venue, or player stats.
Facts: ${JSON.stringify(input)}`;

    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500)),
    ]);

    const line = result.response.text().replace(/\s+/g, ' ').trim();
    return line || fallbackCommentary(input);
  } catch {
    return fallbackCommentary(input);
  }
}

export interface GroundedMatchStats {
  matchTitle: string;
  innings: number;
  score: number;
  wickets: number;
  overs: string;
  runRate: number;
  targetRuns: number | null;
  topScorer: { name: string; runs: number; balls: number } | null;
  topWicketTaker: { name: string; wickets: number; runsConceded: number } | null;
  batterStats: Array<{ name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }>;
  bowlerStats: Array<{ name: string; wickets: number; runsConceded: number; legalBalls: number }>;
  last5Overs: Array<{ over: number; runs: number; wickets: number }>;
  last6Balls: string[];
}

function fallbackAnswer(question: string, stats: GroundedMatchStats): string {
  const q = question.toLowerCase();
  if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest')) {
    if (!stats.topScorer) return 'No batting data is available yet from the match.';
    return `${stats.topScorer.name} is the top scorer with ${stats.topScorer.runs} runs off ${stats.topScorer.balls} balls.`;
  }
  if (q.includes('top wicket') || q.includes('most wicket') || q.includes('wicket taker') || q.includes('best bowler')) {
    if (!stats.topWicketTaker || stats.topWicketTaker.wickets === 0) {
      return `There are ${stats.wickets} wickets fallen so far in ${stats.overs} overs.`;
    }
    return `${stats.topWicketTaker.name} leads with ${stats.topWicketTaker.wickets} wicket(s) conceding ${stats.topWicketTaker.runsConceded} runs.`;
  }
  if (q.includes('wicket')) {
    return `There are ${stats.wickets} wicket(s) fallen so far in ${stats.overs} overs.`;
  }
  if (q.includes('run rate') || /\brr\b/.test(q)) {
    return `The current run rate (RR) is ${stats.runRate} at ${stats.score}/${stats.wickets} (${stats.overs} overs).`;
  }
  if (q.includes('score') || q.includes('over') || q.includes('last 6') || q.includes('recent')) {
    return `Score is ${stats.score}/${stats.wickets} in ${stats.overs} overs (RR ${stats.runRate}). Last 6 balls: ${stats.last6Balls.join(', ') || 'none'}.`;
  }
  return 'I do not have that information from the match data. I can only answer using tracked stats: score, wickets, overs, run rate (RR), batters, bowlers, last 5 overs, and last 6 balls.';
}

export async function answerMatchQuestion(
  question: string,
  stats: GroundedMatchStats
): Promise<string> {
  if (!genAI) return fallbackAnswer(question, stats);

  try {
    const model = genAI.getGenerativeModel({ model: MODEL_NAME });
    const prompt = `You are "Ask the match", a strictly grounded cricket stats assistant.
Answer the user's question in 1-3 concise sentences strictly using the JSON stats provided below.
Never invent, estimate, or extrapolate any number.
If the data cannot answer the question (for example: DRS/reviews, umpires, weather, pitch, toss, or untracked events), explicitly say you do not have that information from the match data.

Match Stats JSON:
${JSON.stringify(stats)}

Question: ${question}`;

    const result = await Promise.race([
      model.generateContent(prompt),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
    ]);

    const answer = result.response.text().trim();
    return answer || fallbackAnswer(question, stats);
  } catch (err) {
    console.warn('[gemini] ask failed, using grounded fallback:', err instanceof Error ? err.message : err);
    return fallbackAnswer(question, stats);
  }
}

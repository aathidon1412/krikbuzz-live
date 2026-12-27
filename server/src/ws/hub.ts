import crypto from 'crypto';
import type { Server } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { pool } from '../db/pool.js';
import { computeScorecard, type BallRecord } from '../lib/scorecard.js';
import { publishMatchEvent, subscribeMatchEvents } from '../redis/client.js';

const INSTANCE_ID = crypto.randomUUID();

interface BallEvent {
  type: 'ball';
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
}

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  state: 'replaying' | 'live';
  buffer: BallEvent[];
  lastSentSeq: number;
  isAlive: boolean;
}

const sessionsByMatch = new Map<string, Set<ClientSession>>();

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function getConnectedClientCount(matchId: string): number {
  const set = sessionsByMatch.get(matchId);
  if (!set) return 0;
  let count = 0;
  for (const s of set) {
    if (s.ws.readyState === WebSocket.OPEN) count += 1;
  }
  return count;
}

function broadcastBallLocal(matchId: string, event: BallEvent): void {
  const set = sessionsByMatch.get(matchId);
  if (!set) return;

  for (const session of set) {
    if (session.ws.readyState !== WebSocket.OPEN) continue;
    if (session.state === 'replaying') {
      session.buffer.push(event);
    } else if (event.seq > session.lastSentSeq) {
      session.lastSentSeq = event.seq;
      safeSend(session.ws, event);
    }
  }
}

export function broadcastBall(matchId: string, event: BallEvent): void {
  broadcastBallLocal(matchId, event);
  publishMatchEvent({
    sourceInstanceId: INSTANCE_ID,
    kind: 'ball',
    matchId,
    payload: event,
  });
}

function broadcastEventLocal(matchId: string, payload: Record<string, unknown>): void {
  const set = sessionsByMatch.get(matchId);
  if (!set) return;
  const serialized = JSON.stringify(payload);
  for (const session of set) {
    if (session.ws.readyState === WebSocket.OPEN && session.state === 'live') {
      session.ws.send(serialized);
    }
  }
}

export function broadcastEvent(matchId: string, payload: Record<string, unknown>): void {
  broadcastEventLocal(matchId, payload);
  publishMatchEvent({
    sourceInstanceId: INSTANCE_ID,
    kind: 'event',
    matchId,
    payload,
  });
}

export function attachWebSocketHub(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  // G1: Sync live balls/chat/commentary/scorecard across multiple server instances via Redis pub/sub
  subscribeMatchEvents((msg) => {
    if (msg.sourceInstanceId === INSTANCE_ID) return;
    const matchId = typeof msg.matchId === 'string' ? msg.matchId : '';
    if (!matchId || !msg.payload) return;
    if (msg.kind === 'ball') {
      broadcastBallLocal(matchId, msg.payload as BallEvent);
    } else if (msg.kind === 'event') {
      broadcastEventLocal(matchId, msg.payload as Record<string, unknown>);
    }
  });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const sinceRaw = url.searchParams.get('since') ?? '0';
    const since = Number.isInteger(Number(sinceRaw)) && Number(sinceRaw) >= 0 ? Number(sinceRaw) : 0;

    const session: ClientSession = {
      ws,
      matchId,
      state: 'replaying',
      buffer: [],
      lastSentSeq: since,
      isAlive: true,
    };

    let set = sessionsByMatch.get(matchId);
    if (!set) {
      set = new Set();
      sessionsByMatch.set(matchId, set);
    }
    set.add(session);

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('close', () => {
      set?.delete(session);
      if (set && set.size === 0) {
        sessionsByMatch.delete(matchId);
      }
    });

    ws.on('error', () => {
      set?.delete(session);
    });

    try {
      const missedResult = await pool.query(
        `SELECT seq, match_id, cycle_num, innings, over_num, ball_in_over, is_legal,
                runs_scored, extras_type, is_wicket, batter, bowler, event_text, commentary, created_at
         FROM balls
         WHERE match_id = $1 AND seq > $2
         ORDER BY seq ASC`,
        [matchId, since]
      );

      for (const row of missedResult.rows) {
        const evt: BallEvent = {
          type: 'ball',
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
        if (evt.seq > session.lastSentSeq) {
          session.lastSentSeq = evt.seq;
          safeSend(ws, evt);
        }
      }

      // Flush buffered events arriving during DB replay, deduping by lastSentSeq
      session.buffer.sort((a, b) => a.seq - b.seq);
      for (const evt of session.buffer) {
        if (evt.seq > session.lastSentSeq) {
          session.lastSentSeq = evt.seq;
          safeSend(ws, evt);
        }
      }
      session.buffer = [];
      session.state = 'live';

      // Send current scorecard snapshot for convenience
      const matchRes = await pool.query(
        `SELECT cycle_num, current_innings FROM matches WHERE id = $1`,
        [matchId]
      );
      if (matchRes.rows[0]) {
        const { cycle_num, current_innings } = matchRes.rows[0];
        const scRes = await pool.query(
          `SELECT seq, innings, over_num, ball_in_over, is_legal, runs_scored, extras_type, is_wicket
           FROM balls
           WHERE match_id = $1 AND cycle_num = $2 AND innings = $3
           ORDER BY seq ASC`,
          [matchId, cycle_num, current_innings]
        );
        const scorecard = computeScorecard(scRes.rows as BallRecord[], current_innings);
        safeSend(ws, { type: 'scorecard', matchId, cycle_num, scorecard });
      }
    } catch (err) {
      console.error('[ws] replay error:', err);
      session.state = 'live';
    }
  });

  const heartbeat = setInterval(() => {
    for (const set of sessionsByMatch.values()) {
      for (const session of set) {
        if (!session.isAlive) {
          session.ws.terminate();
          set.delete(session);
          continue;
        }
        session.isAlive = false;
        if (session.ws.readyState === WebSocket.OPEN) {
          session.ws.ping();
        }
      }
    }
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}

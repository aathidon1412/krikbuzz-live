import { useEffect, useRef, useState } from 'react';
import { ballBadgeLabel, type BallEvent, type ChatMessage, type Scorecard } from '../lib/api';

export type ConnectionStatus = 'LIVE' | 'REPLAYING' | 'OFFLINE';

interface Snapshot {
  scorecard: Scorecard;
  balls: BallEvent[];
  lastSeq: number;
}

const DEFAULT_SCORECARD: Scorecard = {
  totalRuns: 0,
  wickets: 0,
  legalBalls: 0,
  overs: '0.0',
  runRate: 0,
  lastSix: [],
  innings: 1,
  currentOver: 1,
  lastSeq: 0,
};

function computeScorecardFromBalls(balls: BallEvent[], fallbackInnings = 1): Scorecard {
  if (balls.length === 0) return { ...DEFAULT_SCORECARD, innings: fallbackInnings };
  const last = balls[balls.length - 1];
  const active = balls.filter((b) => b.cycle_num === last.cycle_num && b.innings === last.innings);
  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  for (const b of active) {
    totalRuns += Number(b.runs_scored) || 0;
    if (b.is_wicket) wickets += 1;
    if (b.is_legal) legalBalls += 1;
  }
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls === 0 ? 0 : Number((totalRuns / (legalBalls / 6)).toFixed(2));
  return {
    totalRuns,
    wickets,
    legalBalls,
    overs,
    runRate,
    lastSix: active.slice(-6).map(ballBadgeLabel),
    innings: last.innings,
    currentOver: Math.floor(legalBalls / 6) + 1,
    lastSeq: last.seq,
  };
}

function cacheKey(matchId: string) {
  return `krikbuzz_snapshot_${matchId}`;
}

export function useMatchSocket(matchId: string) {
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'REPLAYING'
  );
  const [isBrowserOffline, setIsBrowserOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [balls, setBalls] = useState<BallEvent[]>(() => {
    try {
      const raw = localStorage.getItem(cacheKey(matchId));
      return raw ? ((JSON.parse(raw) as Snapshot).balls || []) : [];
    } catch {
      return [];
    }
  });
  const [scorecard, setScorecard] = useState<Scorecard>(() => {
    try {
      const raw = localStorage.getItem(cacheKey(matchId));
      return raw ? ((JSON.parse(raw) as Snapshot).scorecard || DEFAULT_SCORECARD) : DEFAULT_SCORECARD;
    } catch {
      return DEFAULT_SCORECARD;
    }
  });
  const [lastSeq, setLastSeq] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(cacheKey(matchId));
      return raw ? ((JSON.parse(raw) as Snapshot).lastSeq || 0) : 0;
    } catch {
      return 0;
    }
  });
  const [liveChatMessage, setLiveChatMessage] = useState<ChatMessage | null>(null);
  const [leaderboardTick, setLeaderboardTick] = useState(0);

  const lastSeqRef = useRef(lastSeq);
  const ballsRef = useRef(balls);
  const scorecardRef = useRef(scorecard);

  useEffect(() => {
    lastSeqRef.current = lastSeq;
    ballsRef.current = balls;
    scorecardRef.current = scorecard;
  }, [lastSeq, balls, scorecard]);

  const persistSnapshot = (nextBalls: BallEvent[], nextScorecard: Scorecard, nextSeq: number) => {
    try {
      const snapshot: Snapshot = {
        balls: nextBalls.slice(-150),
        scorecard: nextScorecard,
        lastSeq: nextSeq,
      };
      localStorage.setItem(cacheKey(matchId), JSON.stringify(snapshot));
    } catch {
      // ignore storage quota errors
    }
  };

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      if (!navigator.onLine) {
        setIsBrowserOffline(true);
        setStatus('OFFLINE');
        return;
      }

      setIsBrowserOffline(false);
      setStatus('REPLAYING');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (cancelled) return;
        setStatus('LIVE');
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const data = JSON.parse(event.data as string);
          if (data.type === 'ball') {
            const incoming = data as BallEvent;
            if (incoming.seq <= lastSeqRef.current) return;

            const merged = [...ballsRef.current, incoming].slice(-200);
            const nextScorecard = computeScorecardFromBalls(merged, incoming.innings);
            lastSeqRef.current = incoming.seq;
            ballsRef.current = merged;
            scorecardRef.current = nextScorecard;

            setBalls(merged);
            setScorecard(nextScorecard);
            setLastSeq(incoming.seq);
            setStatus('LIVE');
            persistSnapshot(merged, nextScorecard, incoming.seq);
          } else if (data.type === 'scorecard' && data.scorecard) {
            const next = data.scorecard as Scorecard;
            scorecardRef.current = next;
            setScorecard(next);
            persistSnapshot(ballsRef.current, next, Math.max(lastSeqRef.current, next.lastSeq || 0));
          } else if (data.type === 'commentary') {
            const seq = Number(data.seq);
            const commentary = String(data.commentary || '');
            const updated = ballsRef.current.map((b) =>
              b.seq === seq ? { ...b, commentary } : b
            );
            ballsRef.current = updated;
            setBalls(updated);
            persistSnapshot(updated, scorecardRef.current, lastSeqRef.current);
          } else if (data.type === 'chat' && data.message) {
            setLiveChatMessage(data.message as ChatMessage);
          } else if (data.type === 'leaderboard_update') {
            setLeaderboardTick((t) => t + 1);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setStatus(navigator.onLine ? 'REPLAYING' : 'OFFLINE');
        reconnectTimer = window.setTimeout(connect, 1800);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      setIsBrowserOffline(false);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      connect();
    };

    const handleOffline = () => {
      setIsBrowserOffline(true);
      setStatus('OFFLINE');
      ws?.close();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId]);

  return {
    status,
    isBrowserOffline,
    balls,
    scorecard,
    lastSeq,
    liveChatMessage,
    leaderboardTick,
  };
}

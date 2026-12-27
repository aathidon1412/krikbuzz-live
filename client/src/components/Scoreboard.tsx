import { WifiOff } from 'lucide-react';
import type { Scorecard } from '../lib/api';

interface ScoreboardProps {
  title: string;
  teamA: string;
  teamB: string;
  targetRuns: number | null;
  scorecard: Scorecard;
  isOffline: boolean;
  lastSeq: number;
}

function pillClass(badge: string): string {
  if (badge === 'W') return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
  if (badge === '6') return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  if (badge === '4') return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  if (badge === 'WD' || badge === 'NB') return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
  return 'border-zinc-700 bg-zinc-800/80 text-zinc-300';
}

export function Scoreboard({
  title,
  teamA,
  teamB,
  targetRuns,
  scorecard,
  isOffline,
  lastSeq,
}: ScoreboardProps) {
  const battingTeam = scorecard.innings === 1 ? teamA : teamB;

  return (
    <section
      aria-live="polite"
      className="rounded-xl border border-zinc-800 bg-[#14171c] p-4 shadow-sm"
    >
      {isOffline && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Offline — showing score at Over {scorecard.overs} (seq #{lastSeq})
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-zinc-400">{title}</p>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {battingTeam}
            </span>
            <span className="text-3xl font-bold tracking-tight text-zinc-50 tabular-nums">
              {scorecard.totalRuns}/{scorecard.wickets}
            </span>
            <span className="text-sm font-medium text-zinc-400 tabular-nums">
              ({scorecard.overs} ov)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-zinc-800 bg-[#1b1f26] px-3 py-1.5 text-right">
            <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Run Rate (RR)
            </div>
            <div className="text-sm font-semibold text-emerald-400 tabular-nums">
              {scorecard.runRate.toFixed(2)}
            </div>
          </div>
          {targetRuns !== null && scorecard.innings === 2 && (
            <div className="rounded-lg border border-zinc-800 bg-[#1b1f26] px-3 py-1.5 text-right">
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Target
              </div>
              <div className="text-sm font-semibold text-amber-300 tabular-nums">
                {targetRuns}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-800/80 pt-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Last 6 Balls
        </span>
        <div className="flex items-center gap-1.5">
          {scorecard.lastSix.length === 0 ? (
            <span className="text-xs text-zinc-500">Waiting for first ball...</span>
          ) : (
            scorecard.lastSix.map((badge, idx) => (
              <span
                key={`${idx}-${badge}`}
                className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-md border px-1.5 text-xs font-semibold tabular-nums ${pillClass(badge)}`}
              >
                {badge}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

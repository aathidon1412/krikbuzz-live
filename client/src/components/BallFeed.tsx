import { Activity } from 'lucide-react';
import { ballBadgeLabel, type BallEvent } from '../lib/api';

interface BallFeedProps {
  balls: BallEvent[];
}

function badgeColor(label: string): string {
  if (label === 'W') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  if (label === '6') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  if (label === '4') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (label === 'WD' || label === 'NB') return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  return 'bg-zinc-800 text-zinc-300 border-zinc-700';
}

export function BallFeed({ balls }: BallFeedProps) {
  const ordered = [...balls].reverse();

  if (ordered.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-[#14171c] p-8 text-center">
        <Activity className="mx-auto h-6 w-6 text-zinc-600" aria-hidden="true" />
        <p className="mt-2 text-sm text-zinc-400">Waiting for live deliveries...</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {ordered.map((ball) => {
        const label = ballBadgeLabel(ball);
        const overDisplay = `${ball.over_num - 1}.${ball.ball_in_over}`;
        return (
          <article
            key={ball.seq}
            className="fade-in flex gap-3 rounded-xl border border-zinc-800/90 bg-[#14171c] p-3"
          >
            <div className="flex flex-col items-center gap-1 shrink-0 w-10">
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${badgeColor(label)}`}
              >
                {label}
              </span>
              <span className="text-[10px] font-medium text-zinc-500 tabular-nums">
                {overDisplay}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-zinc-100">{ball.event_text}</p>
                <span className="shrink-0 text-[10px] text-zinc-600 tabular-nums">
                  #{ball.seq}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {ball.bowler} to {ball.batter}
                {ball.innings === 2 ? ' · 2nd Inn' : ''}
              </p>
              {ball.commentary && (
                <p className="fade-in mt-1.5 text-xs leading-relaxed text-zinc-300 border-l-2 border-emerald-500/40 pl-2.5">
                  {ball.commentary}
                </p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

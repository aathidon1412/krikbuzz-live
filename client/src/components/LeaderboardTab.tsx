import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { apiFetch, type AuthUser, type LeaderboardEntry } from '../lib/api';

interface LeaderboardTabProps {
  matchId: string;
  user: AuthUser | null;
  refreshTick: number;
}

export function LeaderboardTab({ matchId, user, refreshTick }: LeaderboardTabProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`)
      .then((res) => {
        if (active) setEntries(res.leaderboard);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matchId, refreshTick]);

  return (
    <div className="rounded-xl border border-zinc-800 bg-[#14171c] p-4">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-zinc-100">Live Leaderboard</h2>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2">
          <div className="h-8 animate-pulse rounded bg-zinc-800/70" />
          <div className="h-8 animate-pulse rounded bg-zinc-800/70" />
        </div>
      ) : entries.length === 0 ? (
        <p className="mt-3 text-xs text-zinc-500">
          No scored predictions yet. Lock a pick in the Predict tab!
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Fan</th>
                <th className="py-2 pr-2 text-right">Exact</th>
                <th className="py-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {entries.map((entry) => {
                const isMe = user?.id === entry.userId;
                return (
                  <tr
                    key={entry.userId}
                    className={isMe ? 'bg-emerald-500/10 text-emerald-200' : 'text-zinc-300'}
                  >
                    <td className="py-2 pr-2 font-semibold tabular-nums">{entry.rank}</td>
                    <td className="py-2 pr-2 font-medium">
                      {entry.name} {isMe ? <span className="text-[10px] text-emerald-400">(you)</span> : null}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{entry.exactHits}</td>
                    <td className="py-2 text-right font-semibold tabular-nums">{entry.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Lock, Target } from 'lucide-react';
import { apiFetch, ApiError, type AuthUser, type PredictionRecord, type Scorecard } from '../lib/api';

interface PredictTabProps {
  matchId: string;
  token: string | null;
  user: AuthUser | null;
  scorecard: Scorecard;
  onRequireAuth: () => void;
}

const BUCKETS: Array<'0-5' | '6-10' | '11+'> = ['0-5', '6-10', '11+'];

export function PredictTab({ matchId, token, user, scorecard, onRequireAuth }: PredictTabProps) {
  const targetOver = scorecard.currentOver + 1;
  const [selectedBucket, setSelectedBucket] = useState<'0-5' | '6-10' | '11+'>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [history, setHistory] = useState<PredictionRecord[]>([]);

  const loadHistory = async () => {
    if (!token) {
      setHistory([]);
      return;
    }
    try {
      const res = await apiFetch<{ predictions: PredictionRecord[] }>(
        `/api/matches/${matchId}/predictions/me`,
        {},
        token
      );
      setHistory(res.predictions);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [matchId, token, scorecard.currentOver]);

  const submitPrediction = async () => {
    if (!token || !user) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(
        `/api/matches/${matchId}/predictions`,
        {
          method: 'POST',
          body: JSON.stringify({
            innings: scorecard.innings,
            over: targetOver,
            bucket: selectedBucket,
          }),
        },
        token
      );
      setSuccess(`Locked ${selectedBucket} runs for Over ${targetOver}.`);
      await loadHistory();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not submit prediction');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const alreadyPredictedTarget = history.some(
    (p) => p.innings === scorecard.innings && p.over_num === targetOver
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-zinc-800 bg-[#14171c] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Predict Over {targetOver} Runs
            </h2>
          </div>
          <span className="text-[11px] text-zinc-500">
            Exact +10 · Adjacent +3
          </span>
        </div>

        <p className="mt-1.5 text-xs text-zinc-400">
          Over {scorecard.currentOver} is live and locked. Pick the run bucket for Over {targetOver}.
        </p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((bucket) => (
            <button
              key={bucket}
              type="button"
              onClick={() => setSelectedBucket(bucket)}
              className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                selectedBucket === bucket
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
              }`}
            >
              {bucket}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {success}
          </div>
        )}

        <button
          type="button"
          onClick={submitPrediction}
          disabled={submitting || alreadyPredictedTarget}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          {alreadyPredictedTarget ? (
            <>
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Submitted for Over {targetOver}</span>
            </>
          ) : user ? (
            <span>{submitting ? 'Submitting...' : `Lock Prediction (${selectedBucket})`}</span>
          ) : (
            <span>Sign in to Predict</span>
          )}
        </button>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-[#14171c] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Your Predictions
        </h3>
        {!user ? (
          <p className="mt-2 text-xs text-zinc-500">Sign in to track your over picks and points.</p>
        ) : history.length === 0 ? (
          <p className="mt-2 text-xs text-zinc-500">No predictions placed yet in this cycle.</p>
        ) : (
          <ul className="mt-2.5 divide-y divide-zinc-800/80">
            {history.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-2 text-xs">
                <span className="text-zinc-300">
                  Inn {item.innings} · Over {item.over_num} —{' '}
                  <strong className="text-zinc-100">{item.bucket}</strong>
                </span>
                {item.points_awarded === null ? (
                  <span className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                    Pending
                  </span>
                ) : (
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      item.points_awarded === 10
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : item.points_awarded === 3
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-700 bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    +{item.points_awarded}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

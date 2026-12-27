import { FormEvent, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';

interface AskMatchTabProps {
  matchId: string;
}

interface QAItem {
  id: number;
  question: string;
  answer: string;
}

const QUICK_PROMPTS = [
  'Who is the top scorer?',
  'Current run rate?',
  'Recent wickets?',
];

export function AskMatchTab({ matchId }: AskMatchTabProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<QAItem[]>([]);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ answer: string }>(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });
      setItems((prev) => [{ id: Date.now(), question: trimmed, answer: res.answer }, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to get answer');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-[#14171c] p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-zinc-100">Ask the match</h2>
      </div>
      <p className="mt-1 text-xs text-zinc-400">
        Grounded strictly in live scorecard data from PostgreSQL.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => void ask(chip)}
            className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, batters, RR, wickets..."
          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Ask the match"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {error && (
        <div className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="mt-3 space-y-2.5">
        {items.map((item) => (
          <div key={item.id} className="fade-in rounded-lg border border-zinc-800 bg-[#1b1f26] p-3">
            <p className="text-[11px] font-medium text-zinc-400">{item.question}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-100">{item.answer}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

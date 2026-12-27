import { FormEvent, useEffect, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { apiFetch, ApiError, type AuthUser, type ChatMessage } from '../lib/api';

interface ChatTabProps {
  matchId: string;
  token: string | null;
  user: AuthUser | null;
  liveMessage: ChatMessage | null;
  onRequireAuth: () => void;
}

export function ChatTab({ matchId, token, user, liveMessage, onRequireAuth }: ChatTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'error' | 'warn'; text: string } | null>(null);

  useEffect(() => {
    apiFetch<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`)
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [matchId]);

  useEffect(() => {
    if (!liveMessage) return;
    setMessages((prev) =>
      prev.some((m) => m.id === liveMessage.id) ? prev : [...prev, liveMessage].slice(-80)
    );
  }, [liveMessage]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setBanner(null);
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/matches/${matchId}/chat`,
        { method: 'POST', body: JSON.stringify({ text: trimmed }) },
        token
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message].slice(-80)
      );
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setBanner({ kind: 'warn', text: err.message });
        } else if (err.status === 422) {
          setBanner({
            kind: 'error',
            text: err.reason ? `Blocked: ${err.reason}` : err.message,
          });
        } else {
          setBanner({ kind: 'error', text: err.message });
        }
      } else {
        setBanner({ kind: 'error', text: 'Failed to send message' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-zinc-800 bg-[#14171c] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-zinc-100">Fan Chat</h2>
        </div>
        <span className="text-[11px] text-zinc-500">5 msgs / 10s</span>
      </div>

      <div className="mt-3 max-h-72 min-h-[180px] space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="text-xs text-zinc-500">No messages yet. Start the banter!</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="rounded-lg border border-zinc-800/80 bg-[#1b1f26] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-300">{m.user_name}</span>
                <span className="text-[10px] text-zinc-500 tabular-nums">
                  {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-200 break-words">{m.text}</p>
            </div>
          ))
        )}
      </div>

      {banner && (
        <div
          className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
            banner.kind === 'warn'
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {banner.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={280}
          placeholder={user ? 'Write a message...' : 'Sign in to chat...'}
          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send message"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

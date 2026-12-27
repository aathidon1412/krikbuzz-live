import { LogIn, LogOut, Play, Radio, RefreshCw, WifiOff } from 'lucide-react';
import type { AuthUser } from '../lib/api';
import type { ConnectionStatus } from '../hooks/useMatchSocket';

interface HeaderProps {
  status: ConnectionStatus;
  lastSeq: number;
  user: AuthUser | null;
  simulating: boolean;
  onSimulate: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Header({
  status,
  lastSeq,
  user,
  simulating,
  onSimulate,
  onOpenAuth,
  onLogout,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#0d0f12]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30">
            <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
              Krikbuzz Live
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] font-medium">
              {status === 'LIVE' && (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE
                </span>
              )}
              {status === 'REPLAYING' && (
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                  REPLAYING
                </span>
              )}
              {status === 'OFFLINE' && (
                <span className="inline-flex items-center gap-1 text-rose-400">
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  OFFLINE — seq #{lastSeq}
                </span>
              )}
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-400">seq #{lastSeq}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={onSimulate}
              disabled={simulating}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{simulating ? 'Sending...' : 'Simulate Ball'}</span>
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-300">
                {user.role}
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Login</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

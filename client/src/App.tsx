import { useEffect, useState } from 'react';
import { Activity, MessageSquare, Sparkles, Target, Trophy } from 'lucide-react';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { PredictTab } from './components/PredictTab';
import { LeaderboardTab } from './components/LeaderboardTab';
import { ChatTab } from './components/ChatTab';
import { AskMatchTab } from './components/AskMatchTab';
import { AuthModal } from './components/AuthModal';
import { useAuth } from './hooks/useAuth';
import { useMatchSocket } from './hooks/useMatchSocket';
import { apiFetch, type MatchSummary } from './lib/api';

type TabKey = 'feed' | 'predict' | 'leaderboard' | 'chat' | 'ask';

const MATCH_ID = 'demo';

export function App() {
  const { token, user, login, signup, logout } = useAuth();
  const {
    status,
    isBrowserOffline,
    balls,
    scorecard,
    lastSeq,
    liveChatMessage,
    leaderboardTick,
  } = useMatchSocket(MATCH_ID);

  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  const [showAuth, setShowAuth] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ matches: MatchSummary[] }>('/api/matches')
      .then((res) => {
        const demo = res.matches.find((m) => m.id === MATCH_ID) || res.matches[0];
        if (demo) setMatch(demo);
      })
      .catch(() => {});
  }, []);

  const handleSimulate = async () => {
    if (!token) return;
    setSimulating(true);
    setSimError(null);
    try {
      await apiFetch(`/api/matches/${MATCH_ID}/simulate`, { method: 'POST' }, token);
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Activity; mobileOnly?: boolean }> = [
    { key: 'feed', label: 'Live Feed', icon: Activity, mobileOnly: true },
    { key: 'predict', label: 'Predict', icon: Target },
    { key: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { key: 'chat', label: 'Chat', icon: MessageSquare },
    { key: 'ask', label: 'Ask the match', icon: Sparkles },
  ];

  const desktopTab: Exclude<TabKey, 'feed'> = activeTab === 'feed' ? 'predict' : activeTab;

  return (
    <div className="min-h-screen bg-[#0d0f12] text-zinc-100">
      <Header
        status={status}
        lastSeq={lastSeq}
        user={user}
        simulating={simulating}
        onSimulate={() => void handleSimulate()}
        onOpenAuth={() => setShowAuth(true)}
        onLogout={logout}
      />

      <main className="mx-auto max-w-6xl px-4 py-4">
        {simError && (
          <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {simError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left column (60%): Sticky Scoreboard + Live Feed */}
          <div className="space-y-4 lg:col-span-7">
            <div className="lg:sticky lg:top-[72px] lg:z-20">
              <Scoreboard
                title={match?.title || 'India vs Australia — Live T20'}
                teamA={match?.team_a || 'IND'}
                teamB={match?.team_b || 'AUS'}
                targetRuns={match?.target_runs ?? null}
                scorecard={scorecard}
                isOffline={isBrowserOffline}
                lastSeq={lastSeq}
              />
            </div>

            {/* Mobile Tab Bar */}
            <div
              role="tablist"
              aria-label="Match sections"
              className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      active
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-[#14171c] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Mobile Panel Switcher */}
            <div className="lg:hidden">
              {activeTab === 'feed' && <BallFeed balls={balls} />}
              {activeTab === 'predict' && (
                <PredictTab
                  matchId={MATCH_ID}
                  token={token}
                  user={user}
                  scorecard={scorecard}
                  onRequireAuth={() => setShowAuth(true)}
                />
              )}
              {activeTab === 'leaderboard' && (
                <LeaderboardTab
                  matchId={MATCH_ID}
                  user={user}
                  refreshTick={leaderboardTick}
                />
              )}
              {activeTab === 'chat' && (
                <ChatTab
                  matchId={MATCH_ID}
                  token={token}
                  user={user}
                  liveMessage={liveChatMessage}
                  onRequireAuth={() => setShowAuth(true)}
                />
              )}
              {activeTab === 'ask' && <AskMatchTab matchId={MATCH_ID} />}
            </div>

            {/* Desktop always shows Live Feed in left column */}
            <div className="hidden lg:block">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Live Ball Feed
                </h2>
                <span className="text-[11px] text-zinc-500 tabular-nums">
                  {balls.length} balls loaded
                </span>
              </div>
              <BallFeed balls={balls} />
            </div>
          </div>

          {/* Right column (40%): Desktop tabbed panels */}
          <aside className="hidden lg:col-span-5 lg:block">
            <div className="sticky top-[72px] space-y-3">
              <div
                role="tablist"
                aria-label="Interactive match panels"
                className="grid grid-cols-4 gap-1 rounded-xl border border-zinc-800 bg-[#14171c] p-1"
              >
                {tabs
                  .filter((t) => !t.mobileOnly)
                  .map((tab) => {
                    const Icon = tab.icon;
                    const active = desktopTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        role="tab"
                        type="button"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.key)}
                        className={`inline-flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                          active
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200 border border-transparent'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="truncate max-w-full">{tab.label}</span>
                      </button>
                    );
                  })}
              </div>

              {desktopTab === 'predict' && (
                <PredictTab
                  matchId={MATCH_ID}
                  token={token}
                  user={user}
                  scorecard={scorecard}
                  onRequireAuth={() => setShowAuth(true)}
                />
              )}
              {desktopTab === 'leaderboard' && (
                <LeaderboardTab
                  matchId={MATCH_ID}
                  user={user}
                  refreshTick={leaderboardTick}
                />
              )}
              {desktopTab === 'chat' && (
                <ChatTab
                  matchId={MATCH_ID}
                  token={token}
                  user={user}
                  liveMessage={liveChatMessage}
                  onRequireAuth={() => setShowAuth(true)}
                />
              )}
              {desktopTab === 'ask' && <AskMatchTab matchId={MATCH_ID} />}
            </div>
          </aside>
        </div>
      </main>

      {showAuth && (
        <AuthModal
          onClose={() => setShowAuth(false)}
          onLogin={login}
          onSignup={signup}
        />
      )}
    </div>
  );
}

export default App;

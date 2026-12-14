import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crown, Play, RefreshCw, ShieldCheck, Trophy } from 'lucide-react';
import type { GameMode } from '@tetris-arena/engine';
import { Navbar } from '../components/Navbar';
import { arenaApi } from '../network/api';
import type { LeaderboardEntry } from '../network/api';
import { useProfileStore } from '../stores/profileStore';

type BoardMode = Exclude<GameMode, 'zen'>;

const BOARD_TABS: { id: BoardMode; label: string; color: string }[] = [
  { id: 'classic', label: 'Classic', color: '#00F0FF' },
  { id: 'sprint', label: 'Sprint (40L)', color: '#00FF88' },
  { id: 'ultra', label: 'Ultra (2m)', color: '#FF006E' },
  { id: 'cheese', label: 'Cheese Race', color: '#FFD60A' },
  { id: 'ai_versus', label: 'AI Versus', color: '#FF2A4B' },
];

function formatTime(ms: number): string {
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(2)}s`;
  const mins = Math.floor(sec / 60);
  const rem = (sec % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

export function LeaderboardsPage() {
  const [activeMode, setActiveMode] = useState<BoardMode>('classic');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currentUserId = useProfileStore((s) => s.userId);

  const loadBoard = async (mode: BoardMode) => {
    setLoading(true);
    setError(null);
    try {
      const res = await arenaApi.getLeaderboard(mode, 25);
      setEntries(res.entries);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load leaderboard. Make sure pnpm dev:server is running.',
      );
      setEntries([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBoard(activeMode);
  }, [activeMode]);

  const activeTab = BOARD_TABS.find((t) => t.id === activeMode)!;
  const timePrimary = activeMode === 'sprint' || activeMode === 'cheese';

  const rankBadgeStyle = (rank: number) => {
    if (rank === 1) return 'text-[#FFD60A] drop-shadow-[0_0_8px_rgba(255,214,10,0.7)]';
    if (rank === 2) return 'text-[#00F0FF] drop-shadow-[0_0_8px_rgba(0,240,255,0.65)]';
    if (rank === 3) return 'text-[#FF006E] drop-shadow-[0_0_8px_rgba(255,0,110,0.65)]';
    return 'text-slate-400';
  };

  return (
    <div className="arena-grid-bg relative flex min-h-screen flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(640px circle at 50% 15%, rgba(0, 240, 255, 0.11), transparent 65%)',
        }}
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold tracking-[0.22em] text-[#00F0FF] uppercase font-display">
                <Trophy className="h-4 w-4" />
                Verified Arena Rankings
              </div>
              <h1 className="font-display mt-2 text-3xl font-black tracking-wide text-white sm:text-4xl">
                Global Leaderboards
              </h1>
              <p className="font-mono-tech mt-1.5 text-xs text-slate-400">
                Every score and time is deterministically re-simulated on the server before
                posting.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadBoard(activeMode)}
              className="font-display inline-flex items-center gap-2 self-start rounded border border-white/15 bg-[#0A0D18] px-4 py-2 text-xs font-bold tracking-[0.16em] text-slate-300 uppercase transition hover:border-[#00F0FF] hover:text-[#00F0FF] sm:self-auto"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {/* Mode Tabs */}
          <div className="mt-7 flex flex-wrap gap-2">
            {BOARD_TABS.map((tab) => {
              const selected = tab.id === activeMode;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveMode(tab.id)}
                  className={`font-display rounded border px-4 py-2 text-xs font-bold tracking-[0.14em] uppercase transition ${
                    selected
                      ? 'bg-white/[0.08] text-white'
                      : 'border-white/10 bg-[#080A12] text-slate-400 hover:border-white/25 hover:text-white'
                  }`}
                  style={{
                    borderColor: selected ? tab.color : undefined,
                    boxShadow: selected ? `0 0 16px ${tab.color}33` : undefined,
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Leaderboard Card */}
          <section className="mt-5 overflow-hidden rounded-lg border border-white/10 bg-[#090B14]/95 shadow-[0_0_30px_rgba(0,0,0,0.5)]">
            {error ? (
              <div className="p-8 text-center">
                <p className="font-mono-tech text-xs text-[#FF2A4B]">{error}</p>
                <button
                  type="button"
                  onClick={() => void loadBoard(activeMode)}
                  className="neon-cyan-btn font-display mt-4 rounded px-5 py-2 text-xs font-bold tracking-[0.16em] uppercase"
                >
                  Retry
                </button>
              </div>
            ) : loading && entries.length === 0 ? (
              <div className="font-mono-tech p-12 text-center text-xs text-slate-400">
                Loading {activeTab.label} standings...
              </div>
            ) : entries.length === 0 ? (
              <div className="p-12 text-center">
                <p className="font-mono-tech text-xs text-slate-400">
                  No verified {activeTab.label} runs posted yet. Be the first to claim #1!
                </p>
                <Link
                  to="/play"
                  className="neon-cyan-btn font-display mt-4 inline-block rounded px-6 py-2.5 text-xs font-bold tracking-[0.16em] uppercase"
                >
                  Play {activeTab.label}
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="font-display border-b border-white/10 bg-[#060810] text-[10px] tracking-[0.2em] text-slate-500 uppercase">
                      <th className="py-3.5 pl-5 pr-3">Rank</th>
                      <th className="px-3 py-3.5">Player</th>
                      <th className="px-3 py-3.5">
                        {timePrimary ? 'Time' : 'Score'}
                      </th>
                      <th className="px-3 py-3.5">
                        {timePrimary ? 'Score' : 'Lines'}
                      </th>
                      <th className="px-3 py-3.5">PPS</th>
                      <th className="py-3.5 pl-3 pr-5 text-right">Replay</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-tech divide-y divide-white/[0.06]">
                    {entries.map((entry) => {
                      const isMe =
                        currentUserId !== null && entry.userId === currentUserId;
                      return (
                        <tr
                          key={entry.runId}
                          className={`transition hover:bg-white/[0.03] ${
                            isMe ? 'bg-[#00F0FF]/[0.06]' : ''
                          }`}
                        >
                          <td className="py-3.5 pl-5 pr-3">
                            <span
                              className={`font-display inline-flex items-center gap-1.5 text-sm font-black ${rankBadgeStyle(entry.rank)}`}
                            >
                              {entry.rank === 1 && <Crown className="h-3.5 w-3.5" />}
                              #{entry.rank}
                            </span>
                          </td>

                          <td className="px-3 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-display text-xs font-bold text-white">
                                {entry.username}
                              </span>
                              {isMe && (
                                <span className="rounded border border-[#00F0FF]/40 bg-[#00F0FF]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#00F0FF] uppercase">
                                  You
                                </span>
                              )}
                              <span
                                title="Server-verified replay"
                                className="inline-flex items-center text-[#00FF88]"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                              </span>
                            </div>
                          </td>

                          <td
                            className="font-display px-3 py-3.5 text-sm font-bold"
                            style={{ color: activeTab.color }}
                          >
                            {timePrimary
                              ? formatTime(entry.durationMs)
                              : entry.score.toLocaleString()}
                          </td>

                          <td className="px-3 py-3.5 text-slate-300">
                            {timePrimary
                              ? entry.score.toLocaleString()
                              : `${entry.lines} lines`}
                          </td>

                          <td className="px-3 py-3.5 text-slate-300">
                            {entry.pps.toFixed(2)}
                          </td>

                          <td className="py-3.5 pl-3 pr-5 text-right">
                            <Link
                              to={`/replays/${entry.runId}`}
                              className="font-display inline-flex items-center gap-1.5 rounded border border-[#00F0FF]/35 bg-[#00F0FF]/10 px-3 py-1.5 text-[10px] font-bold tracking-[0.14em] text-[#00F0FF] uppercase transition hover:border-[#00F0FF] hover:bg-[#00F0FF]/20"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              Watch
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
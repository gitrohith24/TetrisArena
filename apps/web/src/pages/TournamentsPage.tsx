import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Crown,
  Play,
  Plus,
  RefreshCw,
  Swords,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { arenaApi } from '../network/api';
import type {
  FriendSummary,
  TournamentData,
  TournamentMatch,
} from '../network/api';
import { useProfileStore } from '../stores/profileStore';

export function TournamentsPage() {
  const authToken = useProfileStore((s) => s.authToken);
  const userId = useProfileStore((s) => s.userId);
  const hydrateFromServer = useProfileStore((s) => s.hydrateFromServer);

  const [tab, setTab] = useState<'tournaments' | 'friends'>('tournaments');
  const [tournaments, setTournaments] = useState<TournamentData[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newFormat, setNewFormat] = useState<'4-player' | '8-player'>('4-player');

  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [directory, setDirectory] = useState<FriendSummary[]>([]);
  const [friendInput, setFriendInput] = useState('');

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const tRes = await arenaApi.getTournaments();
      setTournaments(tRes.tournaments);
      setSelectedId((prev) => prev ?? tRes.tournaments[0]?.id ?? null);

      if (authToken) {
        const fRes = await arenaApi.getFriends(authToken);
        setFriends(fRes.friends);
        setDirectory(fRes.directory);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Could not reach server. Ensure pnpm dev:server is running.',
      });
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3200);
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      showToast('err', 'Connecting to server session — try again in a second.');
      return;
    }
    try {
      const { tournament } = await arenaApi.createTournament(
        { name: newName, format: newFormat },
        authToken,
      );
      setNewName('');
      setTournaments((prev) => [tournament, ...prev]);
      setSelectedId(tournament.id);
      showToast('ok', `Created "${tournament.name}"!`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to create cup.');
    }
  };

  const handleJoinTournament = async (id: string) => {
    if (!authToken) return;
    try {
      const { tournament } = await arenaApi.joinTournament(id, authToken);
      setTournaments((prev) => prev.map((t) => (t.id === id ? tournament : t)));
      showToast('ok', `Enrolled in ${tournament.name}!`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not join.');
    }
  };

  const handleStartTournament = async (id: string) => {
    if (!authToken) return;
    try {
      const { tournament } = await arenaApi.startTournament(id, authToken);
      setTournaments((prev) => prev.map((t) => (t.id === id ? tournament : t)));
      showToast('ok', 'Bracket seeded and launched!');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not start bracket.');
    }
  };

  const handleReportMatch = async (
    tournamentId: string,
    match: TournamentMatch,
    winnerId?: string,
  ) => {
    if (!authToken) return;
    try {
      const res = await arenaApi.reportTournamentMatch(
        tournamentId,
        match.id,
        { winnerId },
        authToken,
      );
      setTournaments((prev) =>
        prev.map((t) => (t.id === tournamentId ? res.tournament : t)),
      );
      if (res.user) hydrateFromServer(res.user);
      if (res.tournament.champion) {
        showToast(
          'ok',
          `Champion crowned: ${res.tournament.champion.username}!`,
        );
      }
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not report match.');
    }
  };

  const handleAddFriend = async (targetUsername: string) => {
    if (!authToken || !targetUsername.trim()) return;
    try {
      const res = await arenaApi.addFriend(targetUsername.trim(), authToken);
      setFriendInput('');
      showToast('ok', `Added ${res.added.username} to your friends list!`);
      await loadData();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not add friend.');
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    if (!authToken) return;
    try {
      await arenaApi.removeFriend(friendId, authToken);
      await loadData();
    } catch {
      // Ignore
    }
  };

  const selectedTournament =
    tournaments.find((t) => t.id === selectedId) ?? tournaments[0] ?? null;

  const getRoundLabel = (roundIndex: number, totalRounds: number) => {
    const remaining = totalRounds - roundIndex;
    if (remaining === 1) return 'Grand Finals';
    if (remaining === 2) return 'Semifinals';
    return 'Quarterfinals';
  };

  return (
    <div className="arena-grid-bg relative flex min-h-screen flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(640px circle at 50% 14%, rgba(176, 38, 255, 0.12), transparent 65%)',
        }}
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar />

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-8">
          {/* Top Header & Tab Switcher */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="font-display inline-flex items-center gap-2 text-xs font-bold tracking-[0.22em] text-[#B026FF] uppercase">
                <Trophy className="h-4 w-4" />
                Competitive Hub
              </div>
              <h1 className="font-display mt-1.5 text-3xl font-black tracking-wide text-white sm:text-4xl">
                Tournaments & Friends
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('tournaments')}
                className={`font-display inline-flex items-center gap-2 rounded border px-4 py-2 text-xs font-bold tracking-[0.14em] uppercase transition ${
                  tab === 'tournaments'
                    ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                    : 'border-white/15 bg-[#090B14] text-slate-400 hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                Brackets ({tournaments.length})
              </button>

              <button
                type="button"
                onClick={() => setTab('friends')}
                className={`font-display inline-flex items-center gap-2 rounded border px-4 py-2 text-xs font-bold tracking-[0.14em] uppercase transition ${
                  tab === 'friends'
                    ? 'border-[#00FF88] bg-[#00FF88]/15 text-[#00FF88]'
                    : 'border-white/15 bg-[#090B14] text-slate-400 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Friends ({friends.length})
              </button>

              <button
                type="button"
                onClick={() => void loadData()}
                title="Refresh"
                className="flex h-9 w-9 items-center justify-center rounded border border-white/15 bg-[#090B14] text-slate-400 transition hover:border-[#00F0FF] hover:text-[#00F0FF]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded border px-4 py-2.5 font-mono-tech text-xs ${
                feedback.type === 'ok'
                  ? 'border-[#00FF88]/45 bg-[#00FF88]/10 text-[#00FF88]'
                  : 'border-[#FF2A4B]/45 bg-[#FF2A4B]/10 text-[#FF2A4B]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: AUTOMATED TOURNAMENT BRACKETS */}
          {tab === 'tournaments' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Sidebar: Create + List */}
              <aside className="space-y-4 lg:col-span-4">
                <form
                  onSubmit={(e) => void handleCreateTournament(e)}
                  className="rounded-lg border border-[#00F0FF]/25 bg-[#090B14]/95 p-4"
                >
                  <div className="font-display mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.18em] text-[#00F0FF] uppercase">
                    <Plus className="h-4 w-4" /> Host New Bracket
                  </div>

                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Cup Name (e.g., Midnight Blitz)"
                    maxLength={40}
                    className="font-mono-tech w-full rounded border border-white/15 bg-[#060811] px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-[#00F0FF] focus:outline-none"
                  />

                  <div className="mt-2.5 flex gap-2">
                    {(['4-player', '8-player'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setNewFormat(fmt)}
                        className={`font-display flex-1 rounded border py-1.5 text-[10px] font-bold tracking-[0.14em] uppercase transition ${
                          newFormat === fmt
                            ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                            : 'border-white/10 bg-black/40 text-slate-400 hover:text-white'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>

                  <button
                    type="submit"
                    className="neon-cyan-btn font-display mt-3 w-full rounded py-2 text-xs font-extrabold tracking-[0.16em] uppercase"
                  >
                    Create Tournament
                  </button>
                </form>

                <div className="space-y-2">
                  {tournaments.map((t) => {
                    const active = selectedTournament?.id === t.id;
                    const cap = t.format === '8-player' ? 8 : 4;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedId(t.id)}
                        className={`w-full rounded-lg border p-3.5 text-left transition ${
                          active
                            ? 'border-[#00F0FF]/60 bg-[#0D1120]'
                            : 'border-white/10 bg-[#090B14]/90 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-xs font-bold text-white">
                            {t.name}
                          </span>
                          <span
                            className={`font-mono-tech rounded px-1.5 py-0.5 text-[10px] uppercase ${
                              t.status === 'completed'
                                ? 'bg-[#FFD60A]/15 text-[#FFD60A]'
                                : t.status === 'active'
                                  ? 'bg-[#00FF88]/15 text-[#00FF88]'
                                  : 'bg-[#00F0FF]/15 text-[#00F0FF]'
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>
                        <div className="font-mono-tech mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {t.participants.length} / {cap} Players · {t.format}
                          </span>
                          {t.champion && (
                            <span className="inline-flex items-center gap-1 text-[#FFD60A]">
                              <Crown className="h-3 w-3" /> {t.champion.username}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Right Main Area: Selected Bracket View */}
              <section className="rounded-lg border border-white/10 bg-[#090B14]/95 p-5 lg:col-span-8">
                {!selectedTournament ? (
                  <div className="py-16 text-center font-mono-tech text-xs text-slate-500">
                    Create or select a tournament bracket to begin.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                      <div>
                        <h2 className="font-display text-xl font-black text-white">
                          {selectedTournament.name}
                        </h2>
                        <p className="font-mono-tech mt-1 text-[11px] text-slate-400">
                          Hosted by {selectedTournament.createdBy} ·{' '}
                          {selectedTournament.format.toUpperCase()} Single Elimination ·
                          Winner Bonus: +250 XP
                        </p>
                      </div>

                      {selectedTournament.status === 'open' && (
                        <div className="flex flex-wrap gap-2">
                          {!selectedTournament.participants.some(
                            (p) => p.userId === userId,
                          ) && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleJoinTournament(selectedTournament.id)
                              }
                              className="font-display rounded border border-[#00FF88]/50 bg-[#00FF88]/15 px-4 py-2 text-xs font-bold tracking-[0.14em] text-[#00FF88] uppercase hover:bg-[#00FF88]/25"
                            >
                              Join Bracket
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleStartTournament(selectedTournament.id)
                            }
                            className="neon-cyan-btn font-display inline-flex items-center gap-1.5 rounded px-4 py-2 text-xs font-bold tracking-[0.14em] uppercase"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" /> Fill Bots &
                            Launch
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedTournament.champion && (
                      <div className="mt-4 flex items-center justify-between rounded border border-[#FFD60A]/45 bg-[#FFD60A]/10 px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Crown className="h-5 w-5 text-[#FFD60A]" />
                          <div>
                            <div className="font-display text-[10px] tracking-[0.2em] text-[#FFD60A] uppercase">
                              Tournament Champion
                            </div>
                            <div className="font-display text-base font-black text-white">
                              {selectedTournament.champion.username}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono-tech text-xs font-bold text-[#FFD60A]">
                          +250 XP
                        </span>
                      </div>
                    )}

                    {/* Open Registration Roster */}
                    {selectedTournament.status === 'open' ? (
                      <div className="mt-5">
                        <h3 className="font-display mb-3 text-xs font-bold tracking-[0.18em] text-slate-400 uppercase">
                          Registered Players ({selectedTournament.participants.length}/
                          {selectedTournament.format === '8-player' ? 8 : 4})
                        </h3>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {selectedTournament.participants.map((p, idx) => (
                            <div
                              key={p.userId}
                              className="flex items-center justify-between rounded border border-white/10 bg-[#060811] px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono-tech text-slate-500">
                                  #{idx + 1}
                                </span>
                                <span className="font-display font-bold text-white">
                                  {p.username}
                                </span>
                                {p.isBot && (
                                  <Bot className="h-3.5 w-3.5 text-[#B026FF]" />
                                )}
                              </div>
                              <span className="font-mono-tech text-[#00F0FF]">
                                {p.rating} SR
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      /* Live Bracket Rounds */
                      <div className="mt-5 grid grid-cols-1 gap-4 overflow-x-auto md:grid-cols-2 xl:grid-cols-3">
                        {selectedTournament.rounds.map((round, rIdx) => (
                          <div key={rIdx} className="space-y-3">
                            <div className="font-display text-[11px] font-bold tracking-[0.2em] text-[#00F0FF] uppercase">
                              {getRoundLabel(rIdx, selectedTournament.rounds.length)}
                            </div>

                            {round.map((match) => {
                              const pA = match.playerA;
                              const pB = match.playerB;
                              const canResolve =
                                match.status === 'ready' && pA && pB;
                              const bothBots = Boolean(pA?.isBot && pB?.isBot);

                              return (
                                <div
                                  key={match.id}
                                  className="rounded border border-white/10 bg-[#060811] p-3 text-xs"
                                >
                                  {[pA, pB].map((player, slotIdx) => {
                                    const isWinner =
                                      player && match.winnerId === player.userId;
                                    const score =
                                      slotIdx === 0 ? match.scoreA : match.scoreB;

                                    return (
                                      <div
                                        key={slotIdx}
                                        className={`flex items-center justify-between rounded px-2 py-1.5 ${
                                          isWinner
                                            ? 'bg-[#00FF88]/10 text-[#00FF88]'
                                            : 'text-slate-300'
                                        }`}
                                      >
                                        <span className="font-display truncate font-bold">
                                          {player ? player.username : 'TBD'}
                                        </span>
                                        <span className="font-mono-tech ml-2 text-[11px]">
                                          {score !== null ? score : player ? player.rating : '—'}
                                        </span>
                                      </div>
                                    );
                                  })}

                                  {canResolve && (
                                    <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
                                      {bothBots ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleReportMatch(
                                              selectedTournament.id,
                                              match,
                                            )
                                          }
                                          className="font-display w-full rounded border border-[#B026FF]/45 bg-[#B026FF]/15 py-1 text-[10px] font-bold tracking-wider text-[#B026FF] uppercase hover:bg-[#B026FF]/25"
                                        >
                                          Simulate Bot Match
                                        </button>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleReportMatch(
                                                selectedTournament.id,
                                                match,
                                                pA.userId,
                                              )
                                            }
                                            className="font-display flex-1 truncate rounded border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-2 py-1 text-[10px] font-bold text-[#00F0FF] uppercase hover:bg-[#00F0FF]/20"
                                          >
                                            {pA.username.split(' ')[0]} Won
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleReportMatch(
                                                selectedTournament.id,
                                                match,
                                                pB.userId,
                                              )
                                            }
                                            className="font-display flex-1 truncate rounded border border-[#FF006E]/40 bg-[#FF006E]/10 px-2 py-1 text-[10px] font-bold text-[#FF006E] uppercase hover:bg-[#FF006E]/20"
                                          >
                                            {pB.username.split(' ')[0]} Won
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: FRIENDS LIST & ARENA DIRECTORY */}
          {tab === 'friends' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section className="space-y-4 rounded-lg border border-white/10 bg-[#090B14]/95 p-5 lg:col-span-7">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <h2 className="font-display text-sm font-bold tracking-[0.18em] text-white uppercase">
                    Your Friends ({friends.length})
                  </h2>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAddFriend(friendInput);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={friendInput}
                      onChange={(e) => setFriendInput(e.target.value)}
                      placeholder="Add by username..."
                      className="font-mono-tech rounded border border-white/15 bg-[#060811] px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:border-[#00FF88] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="font-display inline-flex items-center gap-1 rounded border border-[#00FF88]/45 bg-[#00FF88]/15 px-3 py-1.5 text-[10px] font-bold tracking-wider text-[#00FF88] uppercase hover:bg-[#00FF88]/25"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Add
                    </button>
                  </form>
                </div>

                {friends.length === 0 ? (
                  <div className="rounded border border-dashed border-white/10 py-10 text-center font-mono-tech text-xs text-slate-500">
                    No friends added yet. Add a player by username or pick from the Arena
                    Directory.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {friends.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between rounded border border-white/10 bg-[#060811] px-4 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-bold text-white">
                              {f.username}
                            </span>
                            <span
                              className="font-display text-[10px] font-bold"
                              style={{ color: f.tier.color }}
                            >
                              {f.tier.name}
                            </span>
                          </div>
                          <div className="font-mono-tech mt-0.5 text-[11px] text-slate-400">
                            {f.glickoRating} SR · {f.wins}W / {f.losses}L ·{' '}
                            {f.gamesPlayed} games
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Link
                            to="/versus"
                            className="font-display inline-flex items-center gap-1 rounded border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3 py-1.5 text-[10px] font-bold tracking-wider text-[#00F0FF] uppercase hover:bg-[#00F0FF]/20"
                          >
                            <Swords className="h-3 w-3" /> Challenge
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleRemoveFriend(f.id)}
                            title="Remove friend"
                            className="rounded border border-white/10 p-1.5 text-slate-500 transition hover:border-[#FF2A4B]/50 hover:text-[#FF2A4B]"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-lg border border-white/10 bg-[#090B14]/95 p-5 lg:col-span-5">
                <h2 className="font-display mb-3 text-sm font-bold tracking-[0.18em] text-[#00F0FF] uppercase">
                  Arena Directory
                </h2>
                {directory.length === 0 ? (
                  <p className="font-mono-tech text-xs text-slate-500">
                    Other accounts created on this server will appear here for one-click
                    friend requests.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {directory.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded border border-white/10 bg-[#060811] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-display font-bold text-white">
                            {p.username}
                          </div>
                          <div className="font-mono-tech text-[11px] text-slate-400">
                            {p.glickoRating} SR ·{' '}
                            <span style={{ color: p.tier.color }}>{p.tier.name}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAddFriend(p.username)}
                          className="font-display inline-flex items-center gap-1 rounded border border-[#00FF88]/40 bg-[#00FF88]/10 px-2.5 py-1 text-[10px] font-bold text-[#00FF88] uppercase hover:bg-[#00FF88]/20"
                        >
                          <UserPlus className="h-3 w-3" /> Add
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
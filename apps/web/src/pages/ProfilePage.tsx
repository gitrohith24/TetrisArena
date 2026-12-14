import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Check,
  Clock,
  Cloud,
  CloudOff,
  Edit3,
  Flame,
  Gamepad2,
  LogOut,
  Pin,
  Play,
  Shield,
  Sparkles,
  Target,
  Trophy,
  UserPlus,
} from 'lucide-react';
import { RANK_TIERS } from '@tetris-arena/engine';
import { Navbar } from '../components/Navbar';
import { useAuthModal } from '../components/AuthModal';
import { soundEngine } from '../audio/soundEngine';
import {
  ACHIEVEMENT_CATALOG,
  useProfileStore,
  useProfileSummary,
} from '../stores/profileStore';

function formatSprintTime(ms: number | null): string {
  if (ms === null) return '—';
  const sec = (ms / 1000).toFixed(2);
  return `${sec}s`;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getTimeUntilUtcMidnight(): string {
  const now = new Date();
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
  );
  const diffMs = Math.max(0, nextMidnight - now.getTime());
  const hrs = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  return `${hrs}h ${mins}m`;
}

export function ProfilePage() {
  const {
    username,
    totalXp,
    glickoRating,
    glickoRd,
    levelInfo,
    tier,
    isGuest,
    serverConnected,
  } = useProfileSummary();

  const email = useProfileStore((s) => s.email);
  const gamesPlayed = useProfileStore((s) => s.gamesPlayed);
  const totalLines = useProfileStore((s) => s.totalLines);
  const bestClassicScore = useProfileStore((s) => s.bestClassicScore);
  const bestSprintMs = useProfileStore((s) => s.bestSprintMs);
  const bestUltraScore = useProfileStore((s) => s.bestUltraScore);
  const wins = useProfileStore((s) => s.wins);
  const losses = useProfileStore((s) => s.losses);
  const history = useProfileStore((s) => s.history);
  const dailyMissions = useProfileStore((s) => s.dailyMissions);
  const unlockedAchievements = useProfileStore((s) => s.unlockedAchievements);
  const pinnedAchievements = useProfileStore((s) => s.pinnedAchievements);

  const setUsername = useProfileStore((s) => s.setUsername);
  const ensureDailyMissionsFresh = useProfileStore(
    (s) => s.ensureDailyMissionsFresh,
  );
  const claimMission = useProfileStore((s) => s.claimMission);
  const togglePinAchievement = useProfileStore((s) => s.togglePinAchievement);
  const logoutAccount = useProfileStore((s) => s.logoutAccount);
  const openAuth = useAuthModal((s) => s.open);

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(username);
  const [nameError, setNameError] = useState<string | null>(null);
  const [claimToast, setClaimToast] = useState<string | null>(null);
  const [resetCountdown, setResetCountdown] = useState(getTimeUntilUtcMidnight);

  useEffect(() => {
    ensureDailyMissionsFresh();
    const timer = setInterval(() => {
      setResetCountdown(getTimeUntilUtcMidnight());
      ensureDailyMissionsFresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [ensureDailyMissionsFresh]);

  const handleSaveName = async () => {
    setNameError(null);
    const err = await setUsername(draftName);
    if (err) {
      setNameError(err);
      return;
    }
    setIsEditingName(false);
  };

  const handleClaim = async (missionId: string) => {
    const gained = await claimMission(missionId);
    if (gained > 0) {
      soundEngine.levelUp();
      setClaimToast(`+${gained} XP added to your profile!`);
      setTimeout(() => setClaimToast(null), 2600);
    }
  };

  const currentTierIndex = RANK_TIERS.findIndex((t) => t.name === tier.name);
  const nextTier =
    currentTierIndex >= 0 && currentTierIndex < RANK_TIERS.length - 1
      ? RANK_TIERS[currentTierIndex + 1]
      : null;

  const totalVersus = wins + losses;
  const winRate =
    totalVersus > 0 ? `${Math.round((wins / totalVersus) * 100)}%` : '—';

  const pinnedDefs = ACHIEVEMENT_CATALOG.filter((a) =>
    pinnedAchievements.includes(a.id),
  );

  return (
    <div className="arena-grid-bg relative flex min-h-screen flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(620px circle at 50% 12%, rgba(0, 240, 255, 0.1), transparent 65%)',
        }}
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar />

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-8">
          {/* Guest Upgrade Callout */}
          {isGuest && (
            <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-[#00F0FF]/35 bg-[#091220]/90 px-5 py-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <UserPlus className="h-5 w-5 shrink-0 text-[#00F0FF]" />
                <div>
                  <div className="font-display text-xs font-bold tracking-[0.14em] text-white uppercase">
                    Playing as Guest — Lock In Your Progress
                  </div>
                  <p className="font-mono-tech mt-0.5 text-[11px] text-slate-400">
                    Create a free cloud account to sync your Level, XP, Rank, and verified
                    leaderboard entries across devices.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAuth('register')}
                  className="neon-cyan-btn font-display rounded px-4 py-2 text-[11px] font-bold tracking-[0.14em] uppercase"
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="font-display rounded border border-white/20 px-3.5 py-2 text-[11px] font-bold tracking-[0.14em] text-slate-300 uppercase hover:border-[#00F0FF] hover:text-[#00F0FF]"
                >
                  Sign In
                </button>
              </div>
            </div>
          )}

          {claimToast && (
            <div className="flex items-center justify-center gap-2 rounded border border-[#00FF88]/50 bg-[#00FF88]/10 px-4 py-2.5 text-xs font-bold text-[#00FF88] shadow-[0_0_20px_rgba(0,255,136,0.2)]">
              <Sparkles className="h-4 w-4" />
              <span className="font-display tracking-[0.14em] uppercase">
                {claimToast}
              </span>
            </div>
          )}

          {/* HERO PROFILE CARD */}
          <section className="rounded-lg border border-[#00F0FF]/30 bg-[#090B14]/95 p-6 shadow-[0_0_32px_rgba(0,240,255,0.1)]">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="flex items-start gap-4 sm:items-center">
                <div
                  className="font-display flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border-2 bg-[#060812] text-2xl font-black"
                  style={{
                    borderColor: tier.color,
                    color: tier.color,
                    boxShadow: `0 0 22px ${tier.color}40`,
                  }}
                >
                  {username.slice(0, 2).toUpperCase()}
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {isEditingName ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveName();
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          autoFocus
                          maxLength={18}
                          className="font-display w-48 rounded border border-[#00F0FF] bg-black px-2.5 py-1 text-lg font-bold text-white outline-none"
                        />
                        <button
                          type="submit"
                          className="font-display rounded bg-[#00F0FF] px-3 py-1.5 text-[10px] font-bold text-black uppercase"
                        >
                          Save
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftName(username);
                          setNameError(null);
                          setIsEditingName(true);
                        }}
                        className="group inline-flex items-center gap-2 text-left"
                        title="Click to edit display name"
                      >
                        <h1 className="font-display text-2xl font-black tracking-wide text-white group-hover:text-[#00F0FF]">
                          {username}
                        </h1>
                        <Edit3 className="h-4 w-4 text-slate-500 transition group-hover:text-[#00F0FF]" />
                      </button>
                    )}

                    <span
                      className={`font-mono-tech inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] tracking-wider uppercase ${
                        serverConnected && !isGuest
                          ? 'border-[#00FF88]/40 bg-[#00FF88]/10 text-[#00FF88]'
                          : 'border-white/15 bg-white/[0.04] text-slate-400'
                      }`}
                    >
                      {serverConnected ? (
                        <Cloud className="h-3 w-3" />
                      ) : (
                        <CloudOff className="h-3 w-3" />
                      )}
                      {isGuest
                        ? serverConnected
                          ? 'Guest · Server Session'
                          : 'Guest · Offline'
                        : email ?? 'Cloud Account'}
                    </span>

                    {!isGuest && (
                      <button
                        type="button"
                        onClick={() => void logoutAccount()}
                        className="font-mono-tech inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-slate-400 transition hover:border-[#FF2A4B]/60 hover:text-[#FF2A4B]"
                      >
                        <LogOut className="h-3 w-3" /> Sign Out
                      </button>
                    )}
                  </div>

                  {nameError && (
                    <p className="font-mono-tech mt-1 text-[11px] text-[#FF2A4B]">
                      {nameError}
                    </p>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {pinnedDefs.length > 0 ? (
                      pinnedDefs.map((badge) => (
                        <span
                          key={badge.id}
                          className="font-display inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase"
                          style={{
                            borderColor: `${badge.color}55`,
                            color: badge.color,
                            backgroundColor: `${badge.color}12`,
                          }}
                        >
                          <Award className="h-3 w-3" />
                          {badge.title}
                        </span>
                      ))
                    ) : (
                      <span className="font-mono-tech text-[11px] text-slate-500">
                        Unlock and pin up to 3 achievement badges to display here.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Rank Emblem Box */}
              <div
                className="flex items-center gap-4 rounded-lg border bg-[#060812] px-5 py-3.5"
                style={{
                  borderColor: `${tier.color}55`,
                  boxShadow: `0 0 20px ${tier.color}22`,
                }}
              >
                <Shield className="h-9 w-9 shrink-0" style={{ color: tier.color }} />
                <div>
                  <div className="font-display text-[10px] tracking-[0.22em] text-slate-400 uppercase">
                    Competitive Rank
                  </div>
                  <div
                    className="font-display text-xl font-black tracking-wider"
                    style={{ color: tier.color }}
                  >
                    {tier.name}
                  </div>
                  <div className="font-mono-tech text-xs text-slate-300">
                    {glickoRating} <span className="text-slate-500">±{glickoRd}</span>
                    {nextTier && (
                      <span className="ml-2 text-[11px] text-slate-500">
                        ({Math.max(0, nextTier.minRating - glickoRating)} to{' '}
                        {nextTier.name})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* LEVEL & XP PROGRESS BAR */}
            <div className="mt-6 rounded-md border border-white/10 bg-[#060811] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-display rounded bg-[#00F0FF]/15 px-2.5 py-1 text-xs font-extrabold tracking-[0.16em] text-[#00F0FF]">
                    LEVEL {levelInfo.level}
                  </span>
                  <span className="font-mono-tech text-slate-400">
                    Total Career XP:{' '}
                    <strong className="text-white">
                      {totalXp.toLocaleString()}
                    </strong>
                  </span>
                </div>

                <span className="font-mono-tech text-xs text-[#00F0FF]">
                  {levelInfo.currentLevelXp.toLocaleString()} /{' '}
                  {levelInfo.nextLevelXp.toLocaleString()} XP (
                  {levelInfo.progressPercent}%)
                </span>
              </div>

              <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#00F0FF] via-[#B026FF] to-[#FF006E] shadow-[0_0_14px_rgba(0,240,255,0.65)] transition-all duration-500"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>
            </div>

            {/* RANK TIER ROADMAP */}
            <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-7">
              {RANK_TIERS.map((t) => {
                const isCurrent = t.name === tier.name;
                const isPassed = glickoRating >= t.minRating;
                return (
                  <div
                    key={t.name}
                    className={`rounded border px-2 py-2 text-center transition ${
                      isCurrent
                        ? 'bg-white/[0.06]'
                        : isPassed
                          ? 'border-white/15 bg-black/30 opacity-85'
                          : 'border-white/5 bg-black/20 opacity-40'
                    }`}
                    style={{
                      borderColor: isCurrent ? t.color : undefined,
                      boxShadow: isCurrent ? `0 0 14px ${t.color}33` : undefined,
                    }}
                  >
                    <div
                      className="font-display text-[10px] font-bold tracking-wider"
                      style={{ color: t.color }}
                    >
                      {t.name}
                    </div>
                    <div className="font-mono-tech mt-0.5 text-[10px] text-slate-500">
                      {t.minRating}+
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* CAREER STATISTICS GRID */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: 'Best Classic',
                value: bestClassicScore.toLocaleString(),
                color: '#00F0FF',
              },
              {
                label: 'Best 40L Sprint',
                value: formatSprintTime(bestSprintMs),
                color: '#00FF88',
              },
              {
                label: 'Best Ultra',
                value: bestUltraScore.toLocaleString(),
                color: '#FF006E',
              },
              {
                label: 'Total Lines',
                value: totalLines.toLocaleString(),
                color: '#B026FF',
              },
              {
                label: 'Games Played',
                value: gamesPlayed.toLocaleString(),
                color: '#FFD60A',
              },
              {
                label: 'Versus Win Rate',
                value: winRate,
                color: '#FF2A4B',
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-white/10 bg-[#090B14]/90 p-4"
              >
                <div className="font-display text-[10px] tracking-[0.16em] text-slate-500 uppercase">
                  {stat.label}
                </div>
                <div
                  className="font-display mt-2 text-xl font-bold"
                  style={{ color: stat.color }}
                >
                  {stat.value}
                </div>
              </div>
            ))}
          </section>

          {/* DAILY MISSIONS & ACHIEVEMENTS */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-white/10 bg-[#090B14]/95 p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-[#00F0FF]" />
                  <h2 className="font-display text-sm font-bold tracking-[0.18em] text-white uppercase">
                    Daily Missions
                  </h2>
                </div>
                <span className="font-mono-tech inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-[#00F0FF]" />
                  Resets in {resetCountdown}
                </span>
              </div>

              <div className="space-y-3">
                {dailyMissions.map((mission) => {
                  const pct = Math.min(
                    100,
                    Math.round((mission.progress / mission.target) * 100),
                  );
                  const readyToClaim =
                    mission.progress >= mission.target && !mission.claimed;

                  return (
                    <div
                      key={mission.id}
                      className="rounded border border-white/10 bg-[#060811] p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-display text-xs font-bold text-white">
                            {mission.title}
                          </div>
                          <div className="font-mono-tech mt-0.5 text-[11px] text-slate-400">
                            {mission.description}
                          </div>
                        </div>

                        {mission.claimed ? (
                          <span className="font-display inline-flex items-center gap-1 rounded border border-[#00FF88]/30 bg-[#00FF88]/10 px-2.5 py-1 text-[10px] font-bold text-[#00FF88] uppercase">
                            <Check className="h-3 w-3" /> Claimed
                          </span>
                        ) : readyToClaim ? (
                          <button
                            type="button"
                            onClick={() => void handleClaim(mission.id)}
                            className="neon-cyan-btn font-display shrink-0 rounded px-3 py-1.5 text-[10px] font-extrabold tracking-[0.14em] uppercase"
                          >
                            Claim +{mission.xpReward} XP
                          </button>
                        ) : (
                          <span className="font-mono-tech shrink-0 text-[11px] font-bold text-[#00F0FF]">
                            +{mission.xpReward} XP
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-center gap-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: mission.claimed
                                ? '#00FF88'
                                : '#00F0FF',
                            }}
                          />
                        </div>
                        <span className="font-mono-tech w-20 text-right text-[11px] text-slate-400">
                          {mission.progress.toLocaleString()} /{' '}
                          {mission.target.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-lg border border-white/10 bg-[#090B14]/95 p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-[#FFD60A]" />
                  <h2 className="font-display text-sm font-bold tracking-[0.18em] text-white uppercase">
                    Achievements
                  </h2>
                </div>
                <span className="font-mono-tech text-[11px] text-slate-400">
                  {unlockedAchievements.length} / {ACHIEVEMENT_CATALOG.length}{' '}
                  Unlocked
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {ACHIEVEMENT_CATALOG.map((ach) => {
                  const isUnlocked = unlockedAchievements.includes(ach.id);
                  const isPinned = pinnedAchievements.includes(ach.id);

                  return (
                    <div
                      key={ach.id}
                      className={`flex flex-col justify-between rounded border p-3.5 transition ${
                        isUnlocked
                          ? 'bg-[#060811]'
                          : 'border-white/5 bg-black/30 opacity-45'
                      }`}
                      style={{
                        borderColor: isUnlocked ? `${ach.color}55` : undefined,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Flame
                            className="h-4 w-4 shrink-0"
                            style={{
                              color: isUnlocked ? ach.color : '#64748B',
                            }}
                          />
                          <span
                            className="font-display text-xs font-bold"
                            style={{
                              color: isUnlocked ? ach.color : '#94A3B8',
                            }}
                          >
                            {ach.title}
                          </span>
                        </div>

                        {isUnlocked && (
                          <button
                            type="button"
                            onClick={() => void togglePinAchievement(ach.id)}
                            title={isPinned ? 'Unpin badge' : 'Pin badge to profile'}
                            className={`rounded p-1 transition ${
                              isPinned
                                ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                                : 'text-slate-500 hover:text-white'
                            }`}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="font-mono-tech mt-2 text-[11px] leading-relaxed text-slate-400">
                        {ach.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* RECENT MATCH HISTORY */}
          <section className="rounded-lg border border-white/10 bg-[#090B14]/95 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-4 w-4 text-[#FF006E]" />
                <h2 className="font-display text-sm font-bold tracking-[0.18em] text-white uppercase">
                  Recent Match History
                </h2>
              </div>
              <Link
                to="/play"
                className="font-display text-[11px] font-bold tracking-[0.16em] text-[#00F0FF] uppercase hover:underline"
              >
                + Play a Match
              </Link>
            </div>

            {history.length === 0 ? (
              <div className="rounded border border-dashed border-white/10 py-10 text-center">
                <p className="font-mono-tech text-xs text-slate-500">
                  No matches recorded yet. Finish any game mode to earn XP and build your
                  career log!
                </p>
                <Link
                  to="/play"
                  className="neon-cyan-btn font-display mt-4 inline-block rounded px-5 py-2 text-xs font-bold tracking-[0.16em] uppercase"
                >
                  Enter Arena
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="font-display border-b border-white/10 text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                      <th className="pb-2.5 pr-4">Mode</th>
                      <th className="pb-2.5 pr-4">Score</th>
                      <th className="pb-2.5 pr-4">Lines</th>
                      <th className="pb-2.5 pr-4">PPS</th>
                      <th className="pb-2.5 pr-4">Duration</th>
                      <th className="pb-2.5 pr-4">XP Earned</th>
                      <th className="pb-2.5 text-right">Replay</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-tech divide-y divide-white/5">
                    {history.map((item) => (
                      <tr key={item.id} className="hover:bg-white/[0.02]">
                        <td className="font-display py-2.5 pr-4 text-[11px] font-bold text-white uppercase">
                          {item.mode.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 pr-4 font-bold text-[#00F0FF]">
                          {item.score.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-300">{item.lines}</td>
                        <td className="py-2.5 pr-4 text-slate-300">
                          {item.pps.toFixed(2)}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-400">
                          {formatDuration(item.durationMs)}
                        </td>
                        <td className="py-2.5 pr-4 font-bold text-[#00FF88]">
                          +{item.xpEarned} XP
                        </td>
                        <td className="py-2.5 text-right">
                          {item.verified ? (
                            <Link
                              to={`/replays/${item.id}`}
                              className="font-display inline-flex items-center gap-1 rounded border border-[#00F0FF]/35 bg-[#00F0FF]/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.14em] text-[#00F0FF] uppercase transition hover:border-[#00F0FF] hover:bg-[#00F0FF]/20"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" />
                              Watch
                            </Link>
                          ) : (
                            <span className="text-[11px] text-slate-600">Local</span>
                          )}
                        </td>
                      </tr>
                    ))}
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
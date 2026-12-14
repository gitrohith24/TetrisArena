import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Edit3 } from 'lucide-react';
import { useProfileStore, useProfileSummary } from '../stores/profileStore';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? 'X';
  }
  return code;
}

export function VersusPage() {
  const { username, glickoRating, glickoRd, tier } = useProfileSummary();
  const setUsername = useProfileStore((s) => s.setUsername);

  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(username);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const saveName = () => {
    setUsername(draftName);
    setIsEditingName(false);
  };

  const handleCreateRoom = () => {
    setQueueNotice(null);
    setActiveRoomCode(generateRoomCode());
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomCodeInput.trim().toUpperCase();
    if (cleaned.length < 4) return;
    setQueueNotice(null);
    setActiveRoomCode(cleaned.slice(0, 6));
  };

  const copyRoomCode = async () => {
    if (!activeRoomCode) return;
    try {
      await navigator.clipboard.writeText(activeRoomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  // ---------------------------------------------------------------------------
  // VIEW 2: GLOWING ROOM CODE WAITING LOBBY (Matches Reference Screenshot 6)
  // ---------------------------------------------------------------------------
  if (activeRoomCode) {
    return (
      <div className="flex min-h-screen flex-col bg-[#05060A] text-white">
        <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
          <button
            type="button"
            onClick={() => setActiveRoomCode(null)}
            className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase transition hover:text-[#00F0FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <span className="font-display text-xs font-bold tracking-[0.25em] text-[#00F0FF] uppercase">
            Versus
          </span>

          <div
            className="h-2.5 w-2.5 rounded-full bg-[#FF2A4B] shadow-[0_0_8px_rgba(255,42,75,0.85)]"
            title="Live WebSocket server activates in Phase 5"
          />
        </header>

        <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <div className="w-full max-w-sm rounded border border-[#00F0FF]/30 bg-[#080B14] px-8 py-7 shadow-[0_0_28px_rgba(0,240,255,0.12)]">
            <div className="font-display text-[11px] tracking-[0.25em] text-slate-400 uppercase">
              Room Code
            </div>

            <button
              type="button"
              onClick={copyRoomCode}
              className="neon-cyan-text font-display mt-3 inline-flex items-center gap-3 text-4xl font-black tracking-[0.28em] transition hover:opacity-90"
              title="Click to copy room code"
            >
              <span>{activeRoomCode}</span>
              {copied ? (
                <Check className="h-5 w-5 text-[#00FF88]" />
              ) : (
                <Copy className="h-5 w-5 text-[#00F0FF]/70" />
              )}
            </button>

            <p className="font-mono-tech mt-4 text-xs text-slate-400">
              {copied
                ? 'Room code copied to clipboard!'
                : 'Share this code with your opponent'}
            </p>

            <div className="font-mono-tech mt-4 rounded border border-white/10 bg-black/40 px-3 py-2 text-[11px] text-slate-500">
              Socket.IO real-time sync connects when the server comes online in Phase 5.
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveRoomCode(null)}
            className="font-display mt-8 text-xs font-bold tracking-[0.25em] text-slate-400 uppercase transition hover:text-[#FF006E]"
          >
            Leave
          </button>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // VIEW 1: VERSUS HUB (Matches Reference Screenshot 5)
  // ---------------------------------------------------------------------------
  return (
    <div className="flex min-h-screen flex-col bg-[#05060A] text-white">
      <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
        <Link
          to="/"
          className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase transition hover:text-[#00F0FF]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>

        <span className="font-display text-xs font-bold tracking-[0.25em] text-[#00F0FF] uppercase">
          Versus
        </span>

        <div
          className="h-2.5 w-2.5 rounded-full bg-[#FF2A4B] shadow-[0_0_8px_rgba(255,42,75,0.85)]"
          title="Realtime server offline — connects in Phase 5"
        />
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 py-12">
        {/* Editable Player Identity & Glicko-2 Rating Pill */}
        <div className="mb-8 flex flex-wrap items-center justify-center gap-2.5 rounded border border-white/15 bg-[#090C16] px-5 py-2.5 text-xs">
          <span className="font-mono-tech text-slate-400">Playing as</span>

          {isEditingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={saveName}
                autoFocus
                maxLength={18}
                className="font-display w-36 rounded border border-[#00F0FF]/60 bg-black px-2 py-0.5 text-xs font-bold text-[#00F0FF] outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftName(username);
                setIsEditingName(true);
              }}
              className="font-display inline-flex items-center gap-1.5 font-bold text-[#00F0FF] hover:underline"
              title="Edit display name"
            >
              <span>{username}</span>
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}

          <span className="font-mono-tech text-slate-400">
            {glickoRating} ±{glickoRd}
          </span>
          <span
            className="font-display rounded border border-white/10 bg-black/50 px-2 py-0.5 text-[10px] font-bold"
            style={{ color: tier.color }}
          >
            {tier.name}
          </span>
        </div>

        <h1 className="font-display text-3xl font-bold tracking-wide text-white sm:text-4xl">
          Versus
        </h1>
        <p className="font-mono-tech mt-3 text-center text-xs text-slate-400">
          Challenge players worldwide in real-time Tetris battles.
        </p>

        {/* 3 Mode Cards: Ranked, Casual, Private Lobby */}
        <div className="mt-10 grid w-full grid-cols-1 gap-4 md:grid-cols-3">
          <button
            type="button"
            onClick={() =>
              setQueueNotice(
                'Glicko-2 Ranked matchmaking activates when our Socket.IO server launches in Phase 5. Try AI Versus right now to practice garbage attacks!',
              )
            }
            className="flex flex-col rounded border border-white/10 bg-[#0A0C16] p-6 text-left transition hover:-translate-y-0.5 hover:border-[#00F0FF]/50 hover:bg-[#0D101E]"
          >
            <h2 className="font-display text-base font-bold text-[#00F0FF]">Ranked</h2>
            <p className="font-mono-tech mt-3 text-xs leading-relaxed text-slate-400">
              Compete for rating. Glicko-2 matchmaking finds your closest rival.
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setQueueNotice(
                'Casual live matchmaking activates when our Socket.IO server launches in Phase 5. Create a Private Room preview below or warm up in AI Versus!',
              )
            }
            className="flex flex-col rounded border border-white/10 bg-[#0A0C16] p-6 text-left transition hover:-translate-y-0.5 hover:border-[#00FF88]/50 hover:bg-[#0D101E]"
          >
            <h2 className="font-display text-base font-bold text-[#00FF88]">Casual</h2>
            <p className="font-mono-tech mt-3 text-xs leading-relaxed text-slate-400">
              Play for fun with no rating on the line. Quick FIFO matchmaking.
            </p>
          </button>

          <button
            type="button"
            onClick={handleCreateRoom}
            className="flex flex-col rounded border border-white/10 bg-[#0A0C16] p-6 text-left transition hover:-translate-y-0.5 hover:border-[#B026FF]/50 hover:bg-[#0D101E]"
          >
            <h2 className="font-display text-base font-bold text-[#B026FF]">
              Private Lobby
            </h2>
            <p className="font-mono-tech mt-3 text-xs leading-relaxed text-slate-400">
              Create a room and share the code with a friend.
            </p>
          </button>
        </div>

        {/* Bottom Private Room Actions Bar */}
        <div className="mt-5 flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={handleCreateRoom}
            className="font-display flex-1 rounded border border-[#00F0FF]/45 bg-[#00F0FF]/[0.04] px-5 py-3 text-xs font-bold tracking-[0.18em] text-[#00F0FF] uppercase transition hover:bg-[#00F0FF]/15"
          >
            + Create Private Room
          </button>

          <form onSubmit={handleJoinRoom} className="flex flex-1 gap-2">
            <input
              type="text"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              placeholder="ROOM CODE"
              maxLength={6}
              className="font-display flex-1 rounded border border-white/15 bg-[#090B14] px-4 py-3 text-xs tracking-[0.22em] text-white uppercase placeholder:text-slate-600 focus:border-[#00F0FF]/60 focus:outline-none"
            />
            <button
              type="submit"
              className="font-display rounded border border-[#00F0FF]/45 bg-[#00F0FF]/15 px-6 py-3 text-xs font-bold tracking-[0.18em] text-[#00F0FF] uppercase transition hover:bg-[#00F0FF]/25"
            >
              Join
            </button>
          </form>
        </div>

        {/* Honest Pre-Server Notice */}
        {queueNotice && (
          <div className="mt-6 flex w-full flex-col items-center justify-between gap-3 rounded border border-[#00F0FF]/30 bg-[#0A0E1B] px-5 py-4 text-xs sm:flex-row">
            <p className="font-mono-tech text-slate-300">{queueNotice}</p>
            <Link
              to="/play"
              className="neon-cyan-btn font-display shrink-0 rounded px-4 py-2 text-[11px] font-bold tracking-[0.14em] uppercase"
            >
              Play AI Versus
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
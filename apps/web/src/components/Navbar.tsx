import { Link, useLocation } from 'react-router-dom';
import { User } from 'lucide-react';
import { useProfileSummary } from '../stores/profileStore';
import { TetrisArenaLogo } from './TetrisArenaLogo';

export function Navbar() {
  const { pathname } = useLocation();
  const { username, levelInfo, tier } = useProfileSummary();

  const navLinkClass = (path: string) =>
    `font-display text-xs tracking-[0.2em] uppercase transition-colors ${
      pathname.startsWith(path)
        ? 'text-[#00F0FF] drop-shadow-[0_0_8px_rgba(0,240,255,0.7)]'
        : 'text-slate-300 hover:text-[#00F0FF]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#06070B]/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-8">
        {/* Exact Top-Left Logo */}
        <Link
          to="/"
          className="group flex items-center select-none transition-transform hover:scale-[1.02]"
          aria-label="TetrisArena Home"
        >
          <TetrisArenaLogo height={26} />
        </Link>

        {/* Center Nav */}
        <nav className="hidden items-center gap-8 md:flex">
          <Link to="/play" className={navLinkClass('/play')}>
            Play
          </Link>
          <Link to="/versus" className={navLinkClass('/versus')}>
            Versus
          </Link>
          <Link to="/leaderboards" className={navLinkClass('/leaderboards')}>
            Leaderboards
          </Link>
          <Link to="/profile" className={navLinkClass('/profile')}>
            Profile
          </Link>
        </nav>

        {/* Right Side: Live Profile XP Pill + Play Free */}
        <div className="flex items-center gap-3">
          <Link
            to="/profile"
            className="hidden items-center gap-3 rounded border border-white/15 bg-[#0D101B] px-3 py-1.5 transition hover:border-[#00F0FF]/50 sm:flex"
            title="View Profile, XP & Rank"
          >
            <User className="h-4 w-4 text-[#00F0FF]" />
            <div className="flex flex-col">
              <div className="flex items-center gap-2 text-[11px]">
                <span className="font-bold text-white">{username}</span>
                <span
                  className="font-display text-[10px] font-bold"
                  style={{ color: tier.color }}
                >
                  {tier.name}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="font-mono-tech text-[10px] text-[#00F0FF]">
                  LVL {levelInfo.level}
                </span>
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-[#00F0FF] to-[#FF006E] transition-all duration-300"
                    style={{ width: `${levelInfo.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </Link>

          <Link
            to="/play"
            className="neon-cyan-btn font-display rounded px-4 py-2 text-xs font-bold tracking-[0.14em] uppercase"
          >
            Play Free
          </Link>
        </div>
      </div>
    </header>
  );
}
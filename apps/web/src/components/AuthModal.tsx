import { useState } from 'react';
import { create } from 'zustand';
import { AlertCircle, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useProfileStore } from '../stores/profileStore';

type AuthMode = 'register' | 'login';

interface AuthModalState {
  isOpen: boolean;
  mode: AuthMode;
  open: (mode?: AuthMode) => void;
  close: () => void;
}

export const useAuthModal = create<AuthModalState>((set) => ({
  isOpen: false,
  mode: 'register',
  open: (mode = 'register') => set({ isOpen: true, mode }),
  close: () => set({ isOpen: false }),
}));

export function AuthModal() {
  const { isOpen, mode, open, close } = useAuthModal();
  const currentUsername = useProfileStore((s) => s.username);
  const isGuest = useProfileStore((s) => s.isGuest);
  const serverConnected = useProfileStore((s) => s.serverConnected);
  const registerAccount = useProfileStore((s) => s.registerAccount);
  const loginAccount = useProfileStore((s) => s.loginAccount);

  const [username, setUsername] = useState(currentUsername);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthMode) => {
    setError(null);
    if (nextMode === 'register' && !username) {
      setUsername(currentUsername);
    }
    open(nextMode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'register') {
        await registerAccount({ username, email, password });
      } else {
        await loginAccount({ email, password });
      }
      setPassword('');
      close();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the TetrisArena server. Make sure pnpm dev:server is running.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#00F0FF]/35 bg-[#090B14] shadow-[0_0_40px_rgba(0,240,255,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            {mode === 'register' ? (
              <UserPlus className="h-4 w-4 text-[#00F0FF]" />
            ) : (
              <LogIn className="h-4 w-4 text-[#00F0FF]" />
            )}
            <h2 className="font-display text-sm font-bold tracking-[0.2em] text-white uppercase">
              {mode === 'register' ? 'Save Your Profile' : 'Sign In'}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close Auth Modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 border-b border-white/10">
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`font-display border-b-2 py-3 text-[11px] font-bold tracking-[0.16em] uppercase transition ${
              mode === 'register'
                ? 'border-[#00F0FF] text-[#00F0FF]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`font-display border-b-2 py-3 text-[11px] font-bold tracking-[0.16em] uppercase transition ${
              mode === 'login'
                ? 'border-[#00F0FF] text-[#00F0FF]'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {mode === 'register' && isGuest && (
            <div className="flex items-start gap-2.5 rounded border border-[#00FF88]/30 bg-[#00FF88]/10 p-3 text-xs text-[#00FF88]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-mono-tech text-[11px] leading-relaxed">
                Upgrading keeps your current Guest XP, Level, Rank, and Daily Mission
                progress automatically.
              </span>
            </div>
          )}

          {!serverConnected && (
            <div className="flex items-start gap-2.5 rounded border border-[#FFD60A]/35 bg-[#FFD60A]/10 p-3 text-xs text-[#FFD60A]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-mono-tech text-[11px] leading-relaxed">
                Backend server is offline. Run <strong>pnpm dev:server</strong> in a
                split VS Code terminal to sign in or save accounts.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded border border-[#FF2A4B]/50 bg-[#FF2A4B]/15 px-3.5 py-2.5 font-mono-tech text-xs text-[#FF2A4B]">
              {error}
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="font-display mb-1.5 block text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                Username
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={18}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="NeonMaster"
                className="font-mono-tech w-full rounded border border-white/15 bg-[#060811] px-3.5 py-2.5 text-xs text-white focus:border-[#00F0FF] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="font-display mb-1.5 block text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@tetrisarena.gg"
              className="font-mono-tech w-full rounded border border-white/15 bg-[#060811] px-3.5 py-2.5 text-xs text-white focus:border-[#00F0FF] focus:outline-none"
            />
          </div>

          <div>
            <label className="font-display mb-1.5 block text-[10px] tracking-[0.2em] text-slate-400 uppercase">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 6 characters"
              className="font-mono-tech w-full rounded border border-white/15 bg-[#060811] px-3.5 py-2.5 text-xs text-white focus:border-[#00F0FF] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="neon-cyan-btn font-display mt-2 w-full rounded py-3 text-xs font-extrabold tracking-[0.18em] uppercase disabled:opacity-50"
          >
            {submitting
              ? 'Connecting...'
              : mode === 'register'
                ? 'Create Cloud Account'
                : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
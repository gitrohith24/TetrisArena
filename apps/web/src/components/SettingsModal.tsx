import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { RotateCcw, Sliders, X } from 'lucide-react';
import { useSettingsStore } from '../stores/settingsStore';
import type { KeyBindings } from '../stores/settingsStore';

interface SettingsModalState {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

export const useSettingsModal = create<SettingsModalState>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
}));

const KEYBIND_LABELS: { key: keyof KeyBindings; label: string }[] = [
  { key: 'left', label: 'Move Left' },
  { key: 'right', label: 'Move Right' },
  { key: 'softDrop', label: 'Soft Drop' },
  { key: 'hardDrop', label: 'Hard Drop' },
  { key: 'rotateCw', label: 'Rotate CW' },
  { key: 'rotateCcw', label: 'Rotate CCW' },
  { key: 'rotate180', label: 'Rotate 180°' },
  { key: 'hold', label: 'Hold Piece' },
  { key: 'pause', label: 'Pause' },
  { key: 'restart', label: 'Quick Restart' },
];

function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Arrow')) return code.slice(5).toUpperCase();
  if (code === 'Space') return 'SPACE';
  if (code === 'ShiftLeft') return 'L-SHIFT';
  return code.toUpperCase();
}

export function SettingsModal() {
  const { isOpen, close } = useSettingsModal();
  const [tab, setTab] = useState<'gameplay' | 'visuals' | 'controls'>('gameplay');
  const [listeningKey, setListeningKey] = useState<keyof KeyBindings | null>(null);

  const settings = useSettingsStore();

  useEffect(() => {
    if (!isOpen) {
      setListeningKey(null);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (listeningKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code !== 'Escape') {
          settings.updateKeybind(listeningKey, e.code);
        }
        setListeningKey(null);
        return;
      }

      if (e.code === 'Escape') {
        close();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, listeningKey, close, settings]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="w-full max-w-xl rounded-lg border border-[#00F0FF]/35 bg-[#090B14] shadow-[0_0_40px_rgba(0,240,255,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-4 w-4 text-[#00F0FF]" />
            <h2 className="font-display text-sm font-bold tracking-[0.2em] text-white uppercase">
              Arena Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            className="rounded p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close Settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/10 px-6">
          {(
            [
              { id: 'gameplay', label: 'Handling & Audio' },
              { id: 'visuals', label: 'Glow & Visuals' },
              { id: 'controls', label: 'Keybinds' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setListeningKey(null);
              }}
              className={`font-display border-b-2 px-4 py-3 text-[11px] font-bold tracking-[0.16em] uppercase transition ${
                tab === item.id
                  ? 'border-[#00F0FF] text-[#00F0FF]'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="max-h-[62vh] space-y-5 overflow-y-auto px-6 py-5">
          {tab === 'gameplay' && (
            <>
              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="text-slate-300">DAS (Delayed Auto Shift)</span>
                    <span className="font-mono-tech font-bold text-[#00F0FF]">
                      {settings.handling.dasMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={250}
                    step={5}
                    value={settings.handling.dasMs}
                    onChange={(e) =>
                      settings.updateHandling({ dasMs: Number(e.target.value) })
                    }
                    className="w-full accent-[#00F0FF]"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="text-slate-300">ARR (Auto Repeat Rate)</span>
                    <span className="font-mono-tech font-bold text-[#00F0FF]">
                      {settings.handling.arrMs === 0
                        ? '0 ms (Instant)'
                        : `${settings.handling.arrMs} ms`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={2}
                    value={settings.handling.arrMs}
                    onChange={(e) =>
                      settings.updateHandling({ arrMs: Number(e.target.value) })
                    }
                    className="w-full accent-[#00F0FF]"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="text-slate-300">SDF (Soft Drop Speed)</span>
                    <span className="font-mono-tech font-bold text-[#00F0FF]">
                      {settings.handling.sdf === Infinity
                        ? '∞ (Instant)'
                        : `${settings.handling.sdf}x`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={41}
                    step={1}
                    value={settings.handling.sdf === Infinity ? 41 : settings.handling.sdf}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      settings.updateHandling({ sdf: val >= 41 ? Infinity : val });
                    }}
                    className="w-full accent-[#00F0FF]"
                  />
                </div>
              </div>

              <div className="border-t border-white/10 pt-4 space-y-3">
                <label className="flex cursor-pointer items-center justify-between text-xs">
                  <span className="text-slate-300">Sound Effects (Web Audio Synth)</span>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) => settings.setSoundEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#00F0FF]"
                  />
                </label>

                <div>
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="text-slate-300">SFX Volume</span>
                    <span className="font-mono-tech font-bold text-[#00F0FF]">
                      {Math.round(settings.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) => settings.setSfxVolume(Number(e.target.value))}
                    className="w-full accent-[#00F0FF]"
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'visuals' && (
            <div className="space-y-5">
              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-slate-300">Neon Block Glow Intensity</span>
                  <span className="font-mono-tech font-bold text-[#00F0FF]">
                    {Math.round((settings.glowIntensity / 1.5) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.glowIntensity}
                  onChange={(e) => settings.setGlowIntensity(Number(e.target.value))}
                  className="w-full accent-[#00F0FF]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="text-slate-300">Ghost Piece Opacity</span>
                  <span className="font-mono-tech font-bold text-[#00F0FF]">
                    {Math.round((settings.ghostOpacity / 0.6) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.05}
                  value={settings.ghostOpacity}
                  onChange={(e) => settings.setGhostOpacity(Number(e.target.value))}
                  className="w-full accent-[#00F0FF]"
                />
              </div>

              <div className="border-t border-white/10 pt-4 space-y-3">
                <label className="flex cursor-pointer items-center justify-between text-xs">
                  <div>
                    <div className="text-slate-200">Colorblind Block Symbols</div>
                    <div className="text-[11px] text-slate-500">
                      Adds unique geometric shapes inside each tetromino piece
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.colorblindMode}
                    onChange={(e) => settings.setColorblindMode(e.target.checked)}
                    className="h-4 w-4 accent-[#00F0FF]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between text-xs">
                  <div>
                    <div className="text-slate-200">Reduced Motion</div>
                    <div className="text-[11px] text-slate-500">
                      Disables line-clear flashes and softens high-bloom effects
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.reducedMotion}
                    onChange={(e) => settings.setReducedMotion(e.target.checked)}
                    className="h-4 w-4 accent-[#00F0FF]"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-2">
              <p className="font-mono-tech mb-3 text-[11px] text-slate-500">
                Click any key button, then press your desired key (ESC to cancel).
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {KEYBIND_LABELS.map(({ key, label }) => {
                  const isListening = listeningKey === key;
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between rounded border border-white/10 bg-[#0D101B] px-3 py-2"
                    >
                      <span className="text-xs text-slate-300">{label}</span>
                      <button
                        type="button"
                        onClick={() => setListeningKey(isListening ? null : key)}
                        className={`font-mono-tech min-w-[76px] rounded border px-2.5 py-1 text-[11px] font-bold transition ${
                          isListening
                            ? 'border-[#FF006E] bg-[#FF006E]/20 text-[#FF006E]'
                            : 'border-[#00F0FF]/35 bg-[#00F0FF]/10 text-[#00F0FF] hover:border-[#00F0FF]'
                        }`}
                      >
                        {isListening ? 'PRESS...' : formatKeyCode(settings.keybinds[key])}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-3.5">
          <button
            type="button"
            onClick={settings.resetDefaults}
            className="font-mono-tech inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-[#FF006E]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
          </button>

          <button
            type="button"
            onClick={close}
            className="neon-cyan-btn font-display rounded px-5 py-2 text-xs font-bold tracking-[0.16em] uppercase"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { HandlingSettings } from '@tetris-arena/engine';

export interface KeyBindings {
  left: string;
  right: string;
  softDrop: string;
  hardDrop: string;
  rotateCw: string;
  rotateCwAlt: string;
  rotateCcw: string;
  rotate180: string;
  hold: string;
  holdAlt: string;
  pause: string;
  restart: string;
  undo: string;
}

export interface SettingsState {
  soundEnabled: boolean;
  sfxVolume: number; // 0..1
  glowIntensity: number; // 0..1.5
  ghostOpacity: number; // 0..0.6
  reducedMotion: boolean;
  colorblindMode: boolean;
  handling: HandlingSettings;
  keybinds: KeyBindings;
  setSoundEnabled: (enabled: boolean) => void;
  setSfxVolume: (vol: number) => void;
  setGlowIntensity: (val: number) => void;
  setGhostOpacity: (val: number) => void;
  setReducedMotion: (val: boolean) => void;
  setColorblindMode: (val: boolean) => void;
  updateHandling: (patch: Partial<HandlingSettings>) => void;
  updateKeybind: (action: keyof KeyBindings, code: string) => void;
  resetDefaults: () => void;
}

export const DEFAULT_KEYBINDS: KeyBindings = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  softDrop: 'ArrowDown',
  hardDrop: 'Space',
  rotateCw: 'ArrowUp',
  rotateCwAlt: 'KeyX',
  rotateCcw: 'KeyZ',
  rotate180: 'KeyA',
  hold: 'KeyC',
  holdAlt: 'ShiftLeft',
  pause: 'KeyP',
  restart: 'KeyR',
  undo: 'KeyU',
};

const DEFAULT_SETTINGS = {
  soundEnabled: true,
  sfxVolume: 0.45,
  glowIntensity: 1.25,
  ghostOpacity: 0.35,
  reducedMotion: false,
  colorblindMode: false,
  handling: {
    dasMs: 133,
    arrMs: 10,
    sdf: 20,
  },
  keybinds: DEFAULT_KEYBINDS,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,

      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
      setSfxVolume: (sfxVolume) => set({ sfxVolume: Math.max(0, Math.min(1, sfxVolume)) }),
      setGlowIntensity: (glowIntensity) => set({ glowIntensity }),
      setGhostOpacity: (ghostOpacity) => set({ ghostOpacity }),
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setColorblindMode: (colorblindMode) => set({ colorblindMode }),
      updateHandling: (patch) =>
        set((s) => ({ handling: { ...s.handling, ...patch } })),
      updateKeybind: (action, code) =>
        set((s) => ({ keybinds: { ...s.keybinds, [action]: code } })),
      resetDefaults: () => set({ ...DEFAULT_SETTINGS }),
    }),
    { name: 'tetris-arena-settings-v1' },
  ),
);
import { useSettingsStore } from '../stores/settingsStore';

class SoundEngine {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    const { soundEnabled } = useSettingsStore.getState();
    if (!soundEnabled) return null;

    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volumeMultiplier = 1,
    endFreq?: number,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const { sfxVolume } = useSettingsStore.getState();
    const peakGain = Math.max(0.001, sfxVolume * 0.25 * volumeMultiplier);
    const start = ctx.currentTime + delaySec;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + durationSec);
    }

    gain.gain.setValueAtTime(peakGain, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
  }

  move(): void {
    this.playTone(260, 0.035, 'triangle', 0.45, 300);
  }

  rotate(): void {
    this.playTone(440, 0.055, 'sine', 0.55, 620);
  }

  hold(): void {
    this.playTone(340, 0.07, 'triangle', 0.55, 510);
  }

  hardDrop(): void {
    this.playTone(150, 0.08, 'sawtooth', 0.7, 55);
  }

  lock(): void {
    this.playTone(190, 0.045, 'triangle', 0.4, 120);
  }

  clear(lines: number, combo: number, isTSpin: boolean): void {
    // Escalate pitch cleanly on consecutive combos
    const comboSemitones = Math.min(combo, 12);
    const pitchScale = Math.pow(2, comboSemitones / 12);
    const base = (isTSpin ? 520 : 420) * pitchScale;

    this.playTone(base, 0.14, 'triangle', 0.9, base * 1.25, 0);
    if (lines >= 2 || isTSpin) {
      this.playTone(base * 1.25, 0.16, 'sine', 0.85, base * 1.5, 0.05);
    }
    if (lines >= 4) {
      this.playTone(base * 1.5, 0.24, 'sawtooth', 0.75, base * 2, 0.1);
    }
  }

  countdown(step: number): void {
    const freq = step <= 0 ? 880 : 440;
    this.playTone(freq, step <= 0 ? 0.22 : 0.11, 'sine', 0.8);
  }

  levelUp(): void {
    this.playTone(523, 0.1, 'triangle', 0.8, undefined, 0);
    this.playTone(659, 0.1, 'triangle', 0.8, undefined, 0.08);
    this.playTone(784, 0.18, 'triangle', 0.9, undefined, 0.16);
  }

  garbage(): void {
    this.playTone(110, 0.16, 'sawtooth', 0.7, 65);
  }

  win(): void {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.85, undefined, idx * 0.09);
    });
  }

  gameover(): void {
    this.playTone(300, 0.18, 'sawtooth', 0.75, 190, 0);
    this.playTone(190, 0.28, 'sawtooth', 0.75, 85, 0.16);
  }
}

export const soundEngine = new SoundEngine();
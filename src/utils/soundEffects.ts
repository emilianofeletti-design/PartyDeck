// ============================================================================
// TAVOLO SOCIALE — Sintetizzatore Audio Tattile (Web Audio API · 0 File Esterni)
// ============================================================================

const MUTE_STORAGE_KEY = 'tavolo_sociale_audio_muted';

class TabletopSoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private listeners: Set<(muted: boolean) => void> = new Set();

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(this.muted));
    } catch {
      // Ignore storage errors
    }
    this.listeners.forEach((cb) => cb(this.muted));
    if (!this.muted) {
      this.playTokenPlace();
    }
    return this.muted;
  }

  public subscribe(cb: (muted: boolean) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  // Feedback aptico (vibrazione su smartphone supportati quando l'audio non è disattivato)
  public vibrate(pattern: number | number[] = 16): void {
    if (this.muted || typeof navigator === 'undefined') return;
    try {
      if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore on unsupported browsers/devices
    }
  }

  // Suono del Panariello di vimini + estrazione cilindretto di legno
  public playPanarielloShake(): void {
    this.vibrate([18, 40, 24]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 4 rapid wooden clicks (shaking cipparielli inside basket)
    const offsets = [0, 0.06, 0.12, 0.19];
    offsets.forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320 + idx * 55, now + offset);
      osc.frequency.exponentialRampToValueAtTime(140, now + offset + 0.045);

      gain.gain.setValueAtTime(0.14, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });

    // Final resonant wood pop when number is revealed
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(520, now + 0.27);
    popOsc.frequency.exponentialRampToValueAtTime(780, now + 0.36);

    popGain.gain.setValueAtTime(0.2, now + 0.27);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    popOsc.connect(popGain);
    popGain.connect(ctx.destination);
    popOsc.start(now + 0.27);
    popOsc.stop(now + 0.43);
  }

  // Suono fagiolo / gettone posato sulla cartella
  public playTokenPlace(): void {
    this.vibrate(14);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.055);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  // Suono lancio dei dadi sul vassoio in legno e feltro
  public playDiceRoll(): void {
    this.vibrate([22, 35, 28]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bounceTimes = [0, 0.055, 0.11, 0.17, 0.24, 0.32];
    bounceTimes.forEach((t, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const baseFreq = 260 + ((i * 83) % 240);
      osc.frequency.setValueAtTime(baseFreq, now + t);
      osc.frequency.exponentialRampToValueAtTime(95, now + t + 0.038);

      const amp = Math.max(0.04, 0.14 - i * 0.018);
      gain.gain.setValueAtTime(amp, now + t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t + 0.04);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t);
      osc.stop(now + t + 0.045);
    });
  }

  // Suono flip carta e timbro su cartoncino
  public playCardFlip(): void {
    this.vibrate(16);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.07);

    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  // Fanfara di premio (Ambo, Terna, Quaterna, Cinquina, Tombola o Vittoria)
  public playPrizeFanfare(): void {
    this.vibrate([45, 50, 75]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // C5 - E5 - G5 - C6 warm chord arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  // Rintocco campana veneziana / clessidra
  public playBellChime(): void {
    this.vibrate(25);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.45);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  // Tintinnio gettone metallico (acquisto cartella / incasso premio)
  public playCoinClink(): void {
    this.vibrate(15);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    [1318.5, 1760].forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  // Segnale leggero quando tutti hanno chiuso le caselle e si può estrarre
  public playUnlockChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  // Pop vivace per le Reazioni Rapide da Tavolo
  public playReactionPop(): void {
    this.vibrate([18, 25, 18]);
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}

export const tabletopSound = new TabletopSoundEngine();

/**
 * Web Audio Earcons Engine — Inspired by Indriya
 * Generates spatialized 3D earcons, harmonized chord chimes, and state alerts.
 */

export type EarconType = 'navigate' | 'confirm' | 'error' | 'announcement';
export type AudioFeedbackMode = 'both' | 'earcons' | 'tts' | 'off';

let audioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Ignored if autoplay prevents resume without gesture
    });
  }
  return audioCtx;
}

/** Synchronously initialize or resume AudioContext inside a user gesture */
export function unlockAudioContext(): boolean {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume();
    }
    return ctx !== null && ctx.state === 'running';
  } catch {
    return false;
  }
}

/**
 * 1) Spatial Dot Earcon:
 * Dots 1-3 panned to Left ear (-0.85), Dots 4-6 panned to Right ear (+0.85).
 * Distinct pitches for each dot.
 */
export function playDotEarcon(dotNum: number, isOn: boolean, mode: AudioFeedbackMode = 'both'): void {
  if (mode === 'tts' || mode === 'off') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Dot frequency ladder (Hz)
    const DOT_FREQS: Record<number, number> = {
      1: 523.25, // C5
      2: 440.00, // A4
      3: 349.23, // F4
      4: 523.25, // C5
      5: 440.00, // A4
      6: 349.23, // F4
    };

    const freq = DOT_FREQS[dotNum] || 440;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.type = isOn ? 'sine' : 'triangle';

    const panVal = dotNum <= 3 ? -0.85 : 0.85;
    let panner: StereoPannerNode | null = null;
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panVal, ctx.currentTime);
    }

    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isOn ? 0.15 : 0.08, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    if (panner) {
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(ctx.destination);
    } else {
      osc.connect(gain);
      gain.connect(ctx.destination);
    }

    osc.start(now);
    osc.stop(now + 0.13);
  } catch (e) {
    console.debug('Dot earcon playback notice:', e);
  }
}

/**
 * 2) Harmonized Major Triad Chime on Character/Chord Commit (C5 - E5 - G5):
 * Spread across stereo field with gentle stagger.
 */
export function playCommitEarcon(mode: AudioFeedbackMode = 'both'): void {
  if (mode === 'tts' || mode === 'off') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const chord = [523.25, 659.25, 783.99]; // C5, E5, G5
    const now = ctx.currentTime;

    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.02);

      let panner: StereoPannerNode | null = null;
      if (ctx.createStereoPanner) {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime((idx - 1) * 0.35, now);
      }

      const noteStart = now + idx * 0.02;
      gain.gain.setValueAtTime(0.001, noteStart);
      gain.gain.linearRampToValueAtTime(0.18, noteStart + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, noteStart + 0.18);

      if (panner) {
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(ctx.destination);
      } else {
        osc.connect(gain);
        gain.connect(ctx.destination);
      }

      osc.start(noteStart);
      osc.stop(noteStart + 0.2);
    });
  } catch (e) {
    console.debug('Commit earcon notice:', e);
  }
}

/**
 * 3) Delete Earcon (Double downward thud):
 */
export function playDeleteEarcon(mode: AudioFeedbackMode = 'both'): void {
  if (mode === 'tts' || mode === 'off') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    [0, 0.06].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now + offset);
      osc.frequency.exponentialRampToValueAtTime(120, now + offset + 0.08);

      gain.gain.setValueAtTime(0.15, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + offset);
      osc.stop(now + offset + 0.09);
    });
  } catch (e) {
    console.debug('Delete earcon notice:', e);
  }
}

/**
 * 4) Audio Mode Switch Earcon (Harmonic rising sweep):
 */
export function playModeSwitchEarcon(mode: AudioFeedbackMode = 'both'): void {
  if (mode === 'tts' || mode === 'off') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.22);
  } catch (e) {
    console.debug('Mode switch earcon notice:', e);
  }
}

/**
 * Legacy compatibility wrapper:
 */
export function playEarcon(type: EarconType, mode: AudioFeedbackMode = 'both') {
  if (mode === 'tts' || mode === 'off') return;
  if (type === 'confirm') playCommitEarcon(mode);
  else if (type === 'error') playDeleteEarcon(mode);
  else if (type === 'navigate') playModeSwitchEarcon(mode);
  else {
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 1000;
      osc.type = 'sine';
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // ignore
    }
  }
}

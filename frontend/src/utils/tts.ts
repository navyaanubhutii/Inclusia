/**
 * Text-to-Speech & Centralized Audio Controller — Inspired by Indriya
 * Manages SpeechSynthesis, queueing, welcome-mode protection, and audio unlock state.
 */
import { unlockAudioContext, getAudioContext } from '@/utils/earcon';

export type AudioFeedbackMode = 'both' | 'earcons' | 'tts' | 'off';

const AUDIO_MODE_KEY = 'inclusia_audio_mode';

class TextToSpeechController {
  private lastSpokenText: string = '';
  private voice: SpeechSynthesisVoice | null = null;
  private queue: Array<{ text: string; options?: Parameters<TextToSpeechController['speak']>[1] }> = [];
  private audioMode: AudioFeedbackMode = 'both';
  private isUnlocked: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      // Restore persisted audio mode preference
      try {
        const stored = localStorage.getItem(AUDIO_MODE_KEY);
        if (stored === 'both' || stored === 'earcons' || stored === 'tts' || stored === 'off') {
          this.audioMode = stored;
        }
      } catch {
        this.audioMode = 'both';
      }

      if ('speechSynthesis' in window) {
        this.initVoices();
        if (window.speechSynthesis.onvoiceschanged !== undefined) {
          window.speechSynthesis.onvoiceschanged = () => this.initVoices();
        }
      }
    }
  }

  private initVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    this.voice =
      voices.find((v) => v.lang === 'en-IN' || v.name.includes('India')) ||
      voices.find((v) => v.lang.startsWith('en')) ||
      voices[0] ||
      null;
  }

  public isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public isSpeaking(): boolean {
    if (!this.isSupported()) return false;
    return window.speechSynthesis.speaking;
  }

  /**
   * Returns true only if audio has been unlocked in the current page session
   * and the Web Audio context is not suspended by browser autoplay policy.
   * Does NOT use sessionStorage so a hard refresh correctly re-evaluates browser state.
   */
  public isAudioUnlocked(): boolean {
    if (typeof window === 'undefined') return false;
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') return false;
    return this.isUnlocked;
  }

  public setAudioUnlocked(unlocked: boolean = true): void {
    this.isUnlocked = unlocked;
  }

  /**
   * Synchronous audio unlock executed inside a user interaction (click/keydown).
   * Unlocks both the Web Audio API AudioContext and the SpeechSynthesis engine.
   */
  public unlockAudio(): boolean {
    unlockAudioContext();
    this.setAudioUnlocked(true);
    if (this.isSupported()) {
      try {
        // Resume any paused speech synthesis
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        // ignore
      }
    }
    return true;
  }

  public getAudioMode(): AudioFeedbackMode {
    return this.audioMode;
  }

  public setAudioMode(mode: AudioFeedbackMode): void {
    this.audioMode = mode;
    try {
      localStorage.setItem(AUDIO_MODE_KEY, mode);
    } catch {
      // ignore
    }
    if (mode === 'earcons' || mode === 'off') {
      this.stop();
    }
  }

  public cycleAudioMode(): AudioFeedbackMode {
    let next: AudioFeedbackMode = 'both';
    if (this.audioMode === 'both') next = 'earcons';
    else if (this.audioMode === 'earcons') next = 'tts';
    else if (this.audioMode === 'tts') next = 'off';
    else next = 'both';
    this.setAudioMode(next);
    return next;
  }

  public speak(
    text: string,
    options?: {
      rate?: number;
      pitch?: number;
      priority?: 'high' | 'normal' | 'queue';
      lang?: string;
      onStart?: () => void;
      onEnd?: () => void;
      onError?: (err: unknown) => void;
    }
  ): boolean {
    if (!this.isSupported() || !text.trim()) return false;
    if (this.audioMode === 'earcons' || this.audioMode === 'off') return false;

    // If an utterance is currently speaking and priority is 'queue', add to queue
    if (options?.priority === 'queue' && this.isSpeaking()) {
      this.queue.push({ text, options: { ...options, priority: 'normal' } });
      return true;
    }

    // Cancel currently speaking message if priority is 'high' or normal
    this.stop();

    this.lastSpokenText = text;
    const utterance = new SpeechSynthesisUtterance(text);
    if (this.voice) {
      utterance.voice = this.voice;
    }
    utterance.lang = options?.lang || (this.voice?.lang || 'en-IN');
    utterance.rate = options?.rate ?? 0.95;
    utterance.pitch = options?.pitch ?? 1.0;

    utterance.onstart = () => {
      this.setAudioUnlocked(true);
      options?.onStart?.();
    };

    utterance.onend = () => {
      options?.onEnd?.();
      this.processNextInQueue();
    };

    utterance.onerror = (e) => {
      if (e.error !== 'interrupted' && e.error !== 'canceled') {
        options?.onError?.(e);
      }
      this.processNextInQueue();
    };

    try {
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  private processNextInQueue(): void {
    if (this.queue.length > 0 && !this.isSpeaking()) {
      const next = this.queue.shift();
      if (next) {
        this.speak(next.text, next.options);
      }
    }
  }

  public stop(): void {
    if (!this.isSupported()) return;
    this.queue = [];
    window.speechSynthesis.cancel();
  }

  public pause(): void {
    if (!this.isSupported()) return;
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
    }
  }

  public resume(): void {
    if (!this.isSupported()) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  }

  public repeat(): boolean {
    if (this.lastSpokenText) {
      return this.speak(this.lastSpokenText);
    }
    return false;
  }

  public getLastSpokenText(): string {
    return this.lastSpokenText;
  }
}

export const tts = new TextToSpeechController();

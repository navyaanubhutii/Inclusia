import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { setStoredMode, getStoredMode } from '@/utils/preferences';
import { getHealth } from '@/services/api';
import { processSentenceToISL, ISLProcessedSentence } from '@/utils/islEngine';
import { useAccessibilityDetection } from '@/hooks/useAccessibilityDetection';
import { SkipLink } from '@/components/SkipLink';
import { LiveAnnouncer } from '@/components/LiveAnnouncer';
import { StatusBadge } from '@/components/StatusBadge';
import { tts } from '@/utils/tts';
import {
  Volume2,
  VolumeX,
  RotateCcw,
  Eye,
  ArrowRight,
  Keyboard,
  Sparkles,
  Quote,
  ShieldCheck,
  Cpu,
  Layers,
  Send,
  Radio,
  GraduationCap,
} from 'lucide-react';

const WELCOME_VOICE_PROMPT =
  'Welcome to Inclusia. Press Space for Blind Mode. Press D for Deaf Mode. You can also select your preferred learning mode on the screen.';

const QUOTES = [
  {
    text: 'Education is the most powerful weapon which you can use to change the world.',
    author: 'Nelson Mandela',
  },
  {
    text: 'Blindness separates people from things; deafness separates people from people.',
    author: 'Helen Keller',
  },
  {
    text: 'Every child deserves a champion — an adult who will never give up on them.',
    author: 'Rita Pierson',
  },
  {
    text: 'Accessibility allows us to tap into everyone’s potential.',
    author: 'Inclusive Education Foundation',
  },
  {
    text: 'True education must correspond to the surrounding circumstances or it is not healthy growth.',
    author: 'Mahatma Gandhi',
  },
];

const DEMO_SAMPLES = [
  'The teacher reads a book today',
  'Student writes homework in school',
  'We love learning science together',
  'What is your name',
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [announcement, setAnnouncement] = useState<string>('');
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [previousMode, setPreviousMode] = useState<'blind' | 'deaf' | 'unset'>('unset');

  // Audio Guidance state & deduplication
  const [audioState, setAudioState] = useState<'idle' | 'speaking' | 'blocked' | 'completed'>('idle');
  const speechAttemptedRef = useRef<boolean>(false);

  // Quotes carousel
  const [currentQuoteIndex, setCurrentQuoteIndex] = useState<number>(0);

  // Silent Handshake detection
  const a11y = useAccessibilityDetection();
  const [dismissHandshake, setDismissHandshake] = useState<boolean>(false);

  // ISL Live Demo
  const [demoInput, setDemoInput] = useState<string>('The teacher reads a book today');
  const [demoResult, setDemoResult] = useState<ISLProcessedSentence>(() =>
    processSentenceToISL('The teacher reads a book today')
  );
  const [activeFrameIndex, setActiveFrameIndex] = useState<number>(0);

  const speakWelcomeGuidance = useCallback((_force?: boolean) => {
    if (!tts.isSupported()) {
      setAudioState('blocked');
      return;
    }

    tts.stop();

    const initiated = tts.speak(WELCOME_VOICE_PROMPT, {
      onStart: () => {
        setAudioState('speaking');
      },
      onEnd: () => {
        setAudioState('completed');
      },
      onError: (err: unknown) => {
        const errorObj = err as { error?: string };
        if (errorObj?.error === 'not-allowed') {
          setAudioState('blocked');
        } else {
          setAudioState('idle');
        }
      },
    });

    if (!initiated) {
      setAudioState('blocked');
    } else {
      setTimeout(() => {
        if (!tts.isSpeaking() && audioState !== 'completed' && audioState !== 'speaking') {
          setAudioState((prev) => (prev === 'speaking' || prev === 'completed' ? prev : 'blocked'));
        }
      }, 500);
    }
  }, [audioState]);

  useEffect(() => {
    const stored = getStoredMode();
    setPreviousMode(stored);

    // Make welcome instructions immediately available to assistive screen readers
    setAnnouncement(WELCOME_VOICE_PROMPT);

    getHealth()
      .then(() => setApiConnected(true))
      .catch(() => setApiConnected(false));

    // Attempt welcome audio guidance once on mount (respecting autoplay policies)
    if (!speechAttemptedRef.current) {
      speechAttemptedRef.current = true;
      speakWelcomeGuidance(false);
    }

    return () => {
      // Cleanup: stop speech when navigating away from Landing Page
      tts.stop();
    };
  }, [speakWelcomeGuidance]);

  // First user interaction listener: if autoplay was blocked, play audio upon user's first gesture
  useEffect(() => {
    if (audioState !== 'blocked') return;

    const handleFirstUserInteraction = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target?.closest('input') || target?.closest('textarea')) return;

      speakWelcomeGuidance(true);
      window.removeEventListener('click', handleFirstUserInteraction);
      window.removeEventListener('keydown', handleFirstUserInteraction);
    };

    window.addEventListener('click', handleFirstUserInteraction, { once: true });
    window.addEventListener('keydown', handleFirstUserInteraction, { once: true });

    return () => {
      window.removeEventListener('click', handleFirstUserInteraction);
      window.removeEventListener('keydown', handleFirstUserInteraction);
    };
  }, [audioState, speakWelcomeGuidance]);

  // Quotes rotation
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentQuoteIndex((prev) => (prev + 1) % QUOTES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, []);

  // Gesture cycle in demo
  useEffect(() => {
    if (demoResult.frames.length === 0) return;
    const frameTimer = setInterval(() => {
      setActiveFrameIndex((prev) => (prev + 1) % demoResult.frames.length);
    }, 1600);
    return () => clearInterval(frameTimer);
  }, [demoResult]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select, button, a, [contenteditable=true], [role=button]') || e.ctrlKey || e.altKey || e.metaKey || e.repeat) {
        return;
      }

      const key = e.key.toLowerCase();
      if (e.code === 'Space' || key === ' ' || key === 'b' || key === '1') {
        e.preventDefault();
        selectMode('blind');
      } else if (key === 'd' || key === '2') {
        e.preventDefault();
        selectMode('deaf');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  const selectMode = (mode: 'blind' | 'deaf') => {
    tts.stop();
    if (mode === 'blind') {
      tts.unlockAudio();
    }
    setStoredMode(mode);
    navigate(mode === 'blind' ? '/blind' : '/deaf');
  };

  const handleDemoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoInput.trim()) return;
    const result = processSentenceToISL(demoInput);
    setDemoResult(result);
    setActiveFrameIndex(0);
  };

  return (
    <div className="min-h-screen bg-inclusia-bg text-ink-900 flex flex-col justify-between selection:bg-indigo-200">
      <SkipLink targetId="main-content" />
      <LiveAnnouncer assertiveMessage={announcement} />

      {/* Top Navbar */}
      <header className="border-b border-indigo-100 bg-white/80 backdrop-blur-md sticky top-0 z-50 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-extrabold shadow-md shadow-indigo-500/20">
              IN
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-ink-900 flex items-center gap-2">
                Inclusia
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                  Open Inclusive Ed
                </span>
              </h1>
              <p className="text-[11px] text-ink-500 hidden sm:block">
                Digital classroom for Deaf & Blind students in Indian schools
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/teacher')}
              aria-label="Teacher Login — open the teacher portal"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 border border-indigo-700 px-3 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1"
            >
              <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Teacher Login</span>
              <span className="sm:hidden">Teacher</span>
            </button>
            <button
              type="button"
              onClick={() => speakWelcomeGuidance(true)}
              aria-label="Replay welcome voice prompt"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Replay Voice Guidance</span>
              <span className="sm:hidden">Voice</span>
            </button>
            <StatusBadge isOnline={apiConnected} appName="Inclusia API" />
            <a
              href="#isl-demo"
              className="hidden md:inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 px-3 py-1.5 rounded-md hover:bg-indigo-50 transition-colors"
            >
              <span>Try ISL Live Demo</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1 max-w-6xl mx-auto px-6 py-10 w-full space-y-16">
        {/* Prominent Accessible Autoplay Recovery Banner */}
        {audioState === 'blocked' && (
          <div
            role="region"
            aria-label="Audio Guidance Banner"
            className="p-4 bg-amber-50 border-2 border-amber-400 text-amber-950 rounded-xl shadow-md flex flex-wrap items-center justify-between gap-4 animate-fade-in"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-200 text-amber-900 flex items-center justify-center shrink-0">
                <VolumeX className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-amber-950">Audio Guidance Is Ready</h2>
                <p className="text-xs text-amber-900 mt-0.5">
                  Your browser requires a gesture to start audio. Click &quot;Enable Audio Guidance&quot; or press any key to listen.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => speakWelcomeGuidance(true)}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-lg transition-colors flex items-center gap-2 shadow-sm focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500"
              aria-label="Enable audio guidance and listen to welcome voice prompt"
            >
              <Volume2 className="w-4 h-4" aria-hidden="true" />
              <span>Enable Audio Guidance</span>
            </button>
          </div>
        )}
        {/* Silent Handshake Automatic Suggestion Banner */}
        {a11y.suggestedMode && !dismissHandshake && (
          <div
            role="alert"
            className="p-4 bg-gradient-to-r from-indigo-900 to-indigo-800 text-white rounded-xl shadow-lg border border-indigo-700 flex flex-wrap items-center justify-between gap-4 animate-fade-in"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-teal-400 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <span>Silent Handshake Activated</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/30">
                    {a11y.confidenceReason}
                  </span>
                </h2>
                <p className="text-xs text-indigo-200 mt-0.5">
                  We tailored this suggestion from your system accessibility preferences without tracking.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => selectMode(a11y.suggestedMode!)}
                className="px-4 py-2 bg-teal-500 hover:bg-teal-400 text-ink-950 font-bold text-xs rounded-lg transition-colors shadow-sm"
              >
                Launch {a11y.suggestedMode === 'blind' ? 'Blind Mode (Audio/Braille)' : 'Deaf Mode (ISL Visual)'}
              </button>
              <button
                type="button"
                onClick={() => setDismissHandshake(true)}
                className="px-3 py-2 text-xs text-indigo-200 hover:text-white transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Previous Preference Resume Prompt */}
        {previousMode !== 'unset' && !a11y.suggestedMode && (
          <div className="p-3.5 bg-white border border-indigo-200 rounded-xl flex items-center justify-between text-xs shadow-sm">
            <span className="text-ink-700">
              Welcome back! Your previous preference was{' '}
              <strong className="text-indigo-700 font-semibold">
                {previousMode === 'blind' ? 'Blind Mode (Audio & Braille)' : 'Deaf Mode (ISL Visual)'}
              </strong>
              .
            </span>
            <button
              type="button"
              onClick={() => selectMode(previousMode)}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 underline flex items-center gap-1"
            >
              <span>Resume {previousMode === 'blind' ? 'Blind' : 'Deaf'} Track</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Hero Section */}
        <section className="text-center max-w-3xl mx-auto pt-4 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Zero-Specialized Hardware Inclusive Classroom</span>
          </div>

          <h2 className="text-4xl sm:text-5xl font-black text-ink-900 tracking-tight leading-tight">
            Every student deserves to learn <span className="text-indigo-600">without barriers.</span>
          </h2>

          <p className="text-base sm:text-lg text-ink-600 leading-relaxed">
            Bridging Indian classrooms for 18M+ Deaf and Blind students with real-time Indian Sign Language (ISL),
            digital Perkins Braille chords, board OCR, and live teacher broadcasts on standard commodity devices.
          </p>

          {/* Educational Quote Card */}
          <div className="p-4 bg-white/70 border border-indigo-100 rounded-xl shadow-sm text-left flex items-start gap-3">
            <Quote className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm italic text-ink-800">“{QUOTES[currentQuoteIndex].text}”</p>
              <span className="text-xs font-semibold text-indigo-600 mt-1 block">
                — {QUOTES[currentQuoteIndex].author}
              </span>
            </div>
          </div>

          {/* Keyboard Quick Navigation Hint & Voice Guidance */}
          <div
            role="note"
            aria-label="Keyboard navigation and audio guidance"
            className="bg-white border-2 border-indigo-200/80 rounded-xl p-3 text-center text-xs sm:text-sm text-ink-700 flex flex-wrap items-center justify-center gap-3 shadow-sm"
          >
            <div className="flex items-center gap-1.5 text-indigo-700 font-semibold">
              <Keyboard className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>
                Shortcuts: Press <kbd className="px-2 py-0.5 bg-indigo-50 border border-indigo-300 rounded font-mono font-bold text-xs text-indigo-800">Space</kbd>, <kbd className="px-2 py-0.5 bg-indigo-50 border border-indigo-300 rounded font-mono font-bold text-xs text-indigo-800">B</kbd>, or <kbd className="px-2 py-0.5 bg-indigo-50 border border-indigo-300 rounded font-mono font-bold text-xs text-indigo-800">1</kbd> for Blind Mode, or <kbd className="px-2 py-0.5 bg-teal-50 border border-teal-300 rounded font-mono font-bold text-xs text-teal-800">D</kbd> or <kbd className="px-2 py-0.5 bg-teal-50 border border-teal-300 rounded font-mono font-bold text-xs text-teal-800">2</kbd> for Deaf Mode.
              </span>
            </div>
            <button
              type="button"
              onClick={() => speakWelcomeGuidance(true)}
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              aria-label="Replay audio guidance instructions"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{audioState === 'speaking' ? 'Speaking now...' : 'Replay Audio Guidance'}</span>
            </button>
          </div>
        </section>

        {/* Dual Mode Entry Cards */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8" aria-label="Learning Track Selector">
          {/* Blind Mode Card */}
          <button
            type="button"
            onClick={() => selectMode('blind')}
            className="group text-left p-8 bg-white border-2 border-indigo-200 rounded-2xl hover:border-indigo-600 hover:shadow-inclusia focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-600 transition-all flex flex-col justify-between"
            aria-label="Enter Blind Student Experience. Audio-first narration, Perkins Braille keyboard emulator, and live board OCR narration. Press Space or B to enter."
          >
            <div>
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center mb-6 group-hover:bg-indigo-600 group-hover:text-white transition-colors shadow-sm">
                <Volume2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2 mb-3">
                <h3 className="text-2xl font-bold text-ink-900">Blind Experience</h3>
                <span className="text-xs px-2.5 py-0.5 bg-indigo-100 text-indigo-800 rounded-full font-mono font-bold">
                  Space / B
                </span>
              </div>
              <p className="text-sm text-ink-600 mb-6 leading-relaxed">
                Spoken narration, priority earcons, Perkins Braille 6-dot keyboard emulator, curriculum summaries, and Groq/Gemini board image OCR narration.
              </p>

              <div className="space-y-2 mb-6">
                <div className="flex items-center gap-2 text-xs text-ink-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  <span>Virtual 6-dot Perkins keyboard chords (S D F & J K L)</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-ink-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  <span>Real-time teacher speech WebSocket listener</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-ink-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  <span>Instant classroom session bullet summarisation</span>
                </div>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 text-sm font-bold text-indigo-600 group-hover:text-indigo-800 pt-4 border-t border-indigo-50">
              <span>Enter Blind Experience</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" aria-hidden="true" />
            </div>
          </button>

          {/* Deaf Mode Card */}
          <button
            type="button"
            onClick={() => selectMode('deaf')}
            className="group text-left p-8 bg-white border-2 border-teal-200 rounded-2xl hover:border-teal-600 hover:shadow-inclusia focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-600 transition-all flex flex-col justify-between"
            aria-label="Enter Deaf Student Experience. Visual-first learning, Indian Sign Language SOV glosses, animated sign gestures, and teacher captions. Press D to enter."
          >
            <div>
              <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-200 text-teal-600 flex items-center justify-center mb-6 group-hover:bg-teal-600 group-hover:text-white transition-colors shadow-sm">
                <Eye className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="flex items-center gap-2 mb-3">
                <h3 className="text-2xl font-bold text-ink-900">Deaf Experience</h3>
                <span className="text-xs px-2.5 py-0.5 bg-teal-100 text-teal-800 rounded-full font-mono font-bold">
                  Press D
                </span>
              </div>
              <p className="text-sm text-ink-600 mb-6 leading-relaxed">
                Indian Sign Language (ISL) Subject-Object-Verb syntactic glossing, 250+ animated gesture tokens, live microphone captioning, and high-visibility alerts.
              </p>

              <div className="space-y-2 mb-6">
                <div className="flex items-center gap-2 text-xs text-ink-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  <span>Client-side SVO → SOV ISL grammar engine</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-ink-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  <span>Real landmark Vivit sign frames & fingerspelling</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-ink-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                  <span>Groq AI sentence simplifier for difficult academic text</span>
                </div>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 text-sm font-bold text-teal-600 group-hover:text-teal-800 pt-4 border-t border-teal-50">
              <span>Enter Deaf Experience</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" aria-hidden="true" />
            </div>
          </button>
        </section>

        {/* Interactive ISL Live Demo Section */}
        <section className="rounded-3xl bg-indigo-950 text-white p-8 md:p-10 flex flex-wrap gap-6 items-center justify-between" aria-label="Subject learning hub">
          <div className="max-w-2xl"><h2 className="text-2xl md:text-3xl font-black">A world of subjects, at your fingertips.</h2>
            <p className="mt-3 text-indigo-100">Explore Mathematics, English, Geography, Science, History and Computer Science. Read or listen to guided lessons, practise with quizzes, and track your progress without signing in.</p></div>
          <button type="button" onClick={() => navigate('/learn')} className="rounded-xl bg-white text-indigo-900 font-bold px-5 py-3 focus-visible:ring-4">Explore subjects →</button>
        </section>
        <section id="isl-demo" className="p-8 bg-white border border-indigo-100 rounded-3xl shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-indigo-50 pb-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 block mb-1">
                Interactive Technology Demo
              </span>
              <h3 className="text-2xl font-black text-ink-900">
                English & Hindi → ISL Sign Language Pipeline
              </h3>
            </div>
            <span className="text-xs px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full font-semibold border border-indigo-200">
              Zero Server Lag (Runs in Browser)
            </span>
          </div>

          <p className="text-sm text-ink-600">
            Type any sentence or pick a sample below to see Inclusia transform natural English or Hinglish into
            Subject-Object-Verb (SOV) ISL gloss and sequence corresponding gesture cards.
          </p>

          {/* Sample quick buttons */}
          <div className="flex flex-wrap gap-2">
            {DEMO_SAMPLES.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setDemoInput(sample);
                  const res = processSentenceToISL(sample);
                  setDemoResult(res);
                  setActiveFrameIndex(0);
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 font-medium border border-indigo-200 transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>

          {/* Input Form */}
          <form onSubmit={handleDemoSubmit} className="flex gap-2">
            <input
              type="text"
              value={demoInput}
              onChange={(e) => setDemoInput(e.target.value)}
              placeholder="Type an English or Hindi sentence (e.g. 'The teacher reads a book today')..."
              className="flex-1 px-4 py-3 text-sm bg-inclusia-bg border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
            />
            <button
              type="submit"
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm flex items-center gap-2 transition-colors shadow-sm shadow-indigo-600/30"
            >
              <span>Translate</span>
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* Results Display */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2">
            {/* Left 2 Cols: Gloss and Pills */}
            <div className="lg:col-span-2 space-y-4">
              <div className="p-4 bg-inclusia-bg border border-indigo-200 rounded-xl">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 block mb-1">
                  ISL SOV Syntactic Gloss:
                </span>
                <p className="text-xl font-black text-indigo-950 font-mono tracking-wide">
                  {demoResult.gloss || '(Enter a sentence above)'}
                </p>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-ink-500 block mb-2">
                  Recognised Sign Tokens:
                </span>
                <div className="flex flex-wrap gap-2">
                  {demoResult.tokens.map((token, i) => (
                    <span
                      key={i}
                      className="px-3 py-1.5 bg-white border-2 border-indigo-200 text-indigo-900 rounded-lg font-mono text-xs font-extrabold shadow-sm"
                    >
                      {token}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Col: Active Gesture Visual Card */}
            <div className="p-4 bg-indigo-950 text-white rounded-2xl flex flex-col items-center justify-center text-center min-h-[220px]">
              {demoResult.frames.length > 0 ? (
                <>
                  <div className="w-32 h-32 rounded-xl bg-ink-900 border-2 border-indigo-400 overflow-hidden mb-3 flex items-center justify-center">
                    <img
                      src={demoResult.frames[activeFrameIndex]?.url}
                      alt={`ISL sign for ${demoResult.frames[activeFrameIndex]?.label}`}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        // Fallback text if image missing
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  </div>
                  <span className="text-sm font-bold text-indigo-300 font-mono">
                    {demoResult.frames[activeFrameIndex]?.word}
                  </span>
                  <span className="text-[11px] text-indigo-400">
                    Gesture frame {activeFrameIndex + 1} of {demoResult.frames.length}
                  </span>
                </>
              ) : (
                <p className="text-xs text-indigo-300">Enter a sentence to see sign gesture frames</p>
              )}
            </div>
          </div>
        </section>

        {/* Three Mission Pillars */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 bg-white border border-indigo-100 rounded-2xl shadow-sm space-y-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Layers className="w-5 h-5" aria-hidden="true" />
            </div>
            <h4 className="text-base font-bold text-ink-900">Perkins Braille Emulator</h4>
            <p className="text-xs text-ink-600 leading-relaxed">
              Turns any standard laptop keyboard into a 6-dot Perkins Brailler using chords (S D F & J K L), giving blind students tactile-aligned digital writing without costly hardware.
            </p>
          </div>

          <div className="p-6 bg-white border border-indigo-100 rounded-2xl shadow-sm space-y-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <Radio className="w-5 h-5" aria-hidden="true" />
            </div>
            <h4 className="text-base font-bold text-ink-900">Real-Time Classroom Broadcast</h4>
            <p className="text-xs text-ink-600 leading-relaxed">
              Teacher speaks or uploads board notes once; Inclusia instantly broadcasts spoken earcons to blind students and animated ISL gloss to deaf students via WebSockets.
            </p>
          </div>

          <div className="p-6 bg-white border border-indigo-100 rounded-2xl shadow-sm space-y-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Cpu className="w-5 h-5" aria-hidden="true" />
            </div>
            <h4 className="text-base font-bold text-ink-900">Multimodal Board OCR</h4>
            <p className="text-xs text-ink-600 leading-relaxed">
              Snap a photo of any chalkboard or whiteboard; Groq Llama 4 Vision extracts the handwriting and feeds both audio and visual sign streams simultaneously.
            </p>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-indigo-100 bg-white py-6 px-6 text-center text-xs text-ink-500 space-y-2">
        <p className="font-semibold text-ink-700">
          Inclusia — Inclusive Digital Education Platform for Indian Classrooms.
        </p>
        <p>
          Developed for seamless access on standard hardware. Accessible via keyboard shortcuts, screen readers, and high-contrast environments.
        </p>
      </footer>
    </div>
  );
};

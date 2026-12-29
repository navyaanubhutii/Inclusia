import React, { useEffect, useState, useCallback, useRef } from 'react';
import { ModeSwitcher } from '@/components/ModeSwitcher';
import { SkipLink } from '@/components/SkipLink';
import { LiveAnnouncer } from '@/components/LiveAnnouncer';
import { StatusBadge } from '@/components/StatusBadge';
import { BrailleKeyboard } from '@/components/BrailleKeyboard';
import { SubjectLessons } from '@/components/SubjectLessons';
import { ClassroomFeed } from '@/components/ClassroomFeed';
import { tts, AudioFeedbackMode } from '@/utils/tts';
import {
  playDotEarcon,
  playCommitEarcon,
  playDeleteEarcon,
  playModeSwitchEarcon,
} from '@/utils/earcon';
import { useWebSocket } from '@/hooks/useWebSocket';
import {
  getBlindAnnouncements,
  getLessons,
  getHealth,
  uploadBoardImage,
  summariseLesson,
} from '@/services/api';
import {
  BlindAnnouncementView,
  Lesson,
} from '@/types/api';
import { chordToChar, keysToBitmask, KEY_TO_DOT } from '@/utils/braille';
import {
  Volume2,
  VolumeX,
  RotateCcw,
  Bell,
  Camera,
  FileText,
  Radio,
  Sparkles,
  Headphones,
} from 'lucide-react';

export const BlindEntryPage: React.FC = () => {
  const [audioStatus, setAudioStatus] = useState<'active' | 'blocked' | 'idle'>('idle');
  const [audioMode, setAudioMode] = useState<AudioFeedbackMode>(() => tts.getAudioMode());
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [announcements, setAnnouncements] = useState<BlindAnnouncementView[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [ariaMessage, setAriaMessage] = useState<string>('');

  // Braille Input States
  const [brailleBuffer, setBrailleBuffer] = useState<string>('');
  const [currentChords, setCurrentChords] = useState<Set<string>>(new Set());
  const activeKeysRef = useRef<Set<string>>(new Set());
  // Separate held physical keys from the accumulated chord, including staggered releases.
  const heldKeysRef = useRef<Set<string>>(new Set());
  const brailleInputRef = useRef<HTMLDivElement>(null);
  const introSpokenRef = useRef<boolean>(false);

  // Board OCR state
  const [ocrText, setOcrText] = useState<string>('');
  const [isOcrLoading, setIsOcrLoading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lesson summary state
  const [sessionSummary, setSessionSummary] = useState<string>('');
  const [isSummarising, setIsSummarising] = useState<boolean>(false);

  // WebSocket real-time broadcast listener
  const { isConnected: wsConnected, lastMessage } = useWebSocket('blind');

  // Helper to speak with state tracking
  const speakText = useCallback((text: string, priority: 'high' | 'normal' | 'queue' = 'normal') => {
    setAriaMessage(text);
    if (audioMode === 'earcons') return;

    tts.speak(text, {
      priority,
      onStart: () => {
        setIsSpeaking(true);
        setAudioStatus('active');
      },
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }, [audioMode]);

  // Spoken introduction for Blind Mode
  const speakIntroduction = useCallback((force = false) => {
    if (introSpokenRef.current && !force) return;
    introSpokenRef.current = true;

    const intro = 'Welcome to Inclusia. Tab moves between controls. Enter or Space activates a control. Choose Subjects to hear lessons, Braille to write, Board for notes, or Classroom for announcements. Press Alt plus B to enter Braille writing. Press and release the Braille keys together to type a letter. Alt plus A changes audio feedback.';
    speakText(intro, 'high');
  }, [speakText]);

  // Centralized Audio Unlock & Auto-initialization
  useEffect(() => {
    const isUnlocked = tts.isAudioUnlocked();

    if (isUnlocked) {
      setAudioStatus('active');
      speakIntroduction();
    } else {
      // Direct visit or hard refresh without prior user gesture: test if browser allows autoplay
      let hasStarted = false;
      const didSpeak = tts.speak('Inclusia Blind Classroom loaded.', {
        onStart: () => {
          hasStarted = true;
          setAudioStatus('active');
          tts.setAudioUnlocked(true);
          speakIntroduction();
        },
        onError: () => {
          setAudioStatus('blocked');
        },
      });

      if (!didSpeak) {
        setAudioStatus('blocked');
      } else {
        // Fallback: If browser silently ignored the speech call without starting or erroring
        setTimeout(() => {
          if (!hasStarted && !tts.isSpeaking()) {
            setAudioStatus((prev) => (prev === 'active' ? prev : 'blocked'));
          }
        }, 600);
      }
    }
  }, [speakIntroduction]);

  // Autoplay recovery listener: unlocks audio on first user gesture if blocked
  useEffect(() => {
    if (audioStatus !== 'blocked') return;

    const handleFirstGesture = () => {
      tts.unlockAudio();
      setAudioStatus('active');
      speakIntroduction(true);
    };

    window.addEventListener('click', handleFirstGesture, { once: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener('click', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [audioStatus, speakIntroduction]);

  // Handle incoming WebSocket classroom broadcasts
  useEffect(() => {
    if (!lastMessage) return;

    if (lastMessage.type === 'board_note') {
      const msg = `New board note from teacher: ${lastMessage.text}`;
      speakText(msg, 'high');
      setOcrText(lastMessage.text);
    } else if (lastMessage.type === 'teacher_message') {
      const msg = `Teacher announcement: ${lastMessage.text}`;
      speakText(msg, 'high');
    } else if (lastMessage.type === 'speech_input' || lastMessage.type === 'broadcast') {
      const msg = `Classroom broadcast: ${lastMessage.text}`;
      speakText(msg, 'normal');
    }
  }, [lastMessage, speakText]);

  // Fetch announcements and lessons
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setApiError(null);
      try {
        await getHealth();
        setApiConnected(true);

        const [announcementsData, lessonsData] = await Promise.all([
          getBlindAnnouncements().catch(() => []),
          getLessons({ limit: 100 }).catch(() => []),
        ]);

        setAnnouncements(announcementsData);
        setLessons(lessonsData);
      } catch (err) {
        setApiConnected(false);
        setApiError('Classroom server unavailable. Built-in subjects still work.');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleStopSpeech = () => {
    tts.stop();
    setIsSpeaking(false);
    setAriaMessage('Audio stopped.');
  };

  const handleRepeatSpeech = () => {
    tts.repeat();
    setIsSpeaking(true);
    setAriaMessage('Repeating audio narration.');
  };

  // Cycle audio mode: Both -> Earcons Only -> Voice Only -> Off -> Both
  const handleCycleAudioMode = useCallback(() => {
    const next = tts.cycleAudioMode();
    setAudioMode(next);
    if (next !== 'off') {
      playModeSwitchEarcon(next);
    }

    if (next === 'both') {
      speakText('Audio mode: Spatial earcons and voice enabled.');
    } else if (next === 'earcons') {
      setAriaMessage('Audio mode: Earcons only.');
    } else if (next === 'tts') {
      speakText('Audio mode: Voice only.');
    } else {
      setAriaMessage('Audio mode: Muted.');
    }
  }, [speakText]);

  // Commit current Braille chord or space gap
  const commitChord = useCallback(() => {
    tts.unlockAudio();

    if (activeKeysRef.current.size > 0) {
      const bitmask = keysToBitmask(activeKeysRef.current);
      const char = chordToChar(bitmask);

      if (char) {
        setBrailleBuffer((prev) => prev + char);
        playCommitEarcon(audioMode);
        speakText(char);
      } else {
        playDeleteEarcon(audioMode);
        speakText('Unknown chord pattern');
      }

      activeKeysRef.current.clear();
      heldKeysRef.current.clear();
      setCurrentChords(new Set());
    } else {
      // Space word gap
      setBrailleBuffer((prev) => prev + ' ');
      playCommitEarcon(audioMode);
      speakText('Space');
    }
  }, [audioMode, speakText]);

  // Perkins Virtual Keyboard Shortcuts & Simultaneous Chording
  useEffect(() => {
    const resetChord = () => {
      heldKeysRef.current.clear();
      activeKeysRef.current.clear();
      setCurrentChords(new Set());
    };
    const physicalKey = (e: KeyboardEvent) => {
      const code = /^Key([SDFJKL])$/.exec(e.code);
      return code ? code[1].toLowerCase() : e.key.toLowerCase();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (e.isComposing || e.defaultPrevented) return;
      // Never capture text entered in login, assignment, or other editable controls.
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.code === 'KeyA' || e.key.toLowerCase() === 'a') {
          e.preventDefault();
          handleCycleAudioMode();
          return;
        }
        if (e.code === 'KeyB' || e.key.toLowerCase() === 'b') {
          e.preventDefault();
          tts.unlockAudio();
          brailleInputRef.current?.focus();
          return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const key = physicalKey(e);
      const writing = target === brailleInputRef.current;
      // First chord can begin immediately from the page entry/heading or Braille menu.
      // Other controls keep their standard keyboard behavior and screen-reader shortcuts.
      const canStart = !target || target === document.body || target === document.documentElement ||
        target.id === 'blind-heading' || target.id === 'main-content' || target.id === 'blind-menu-braille' ||
        !!target.closest('#braille-section');
      if (key in KEY_TO_DOT && (writing || canStart)) {
        e.preventDefault();
        if (e.repeat) return;
        if (!writing) {
          tts.unlockAudio();
          brailleInputRef.current?.focus();
        }
        tts.unlockAudio();
        heldKeysRef.current.add(key);
        if (!activeKeysRef.current.has(key)) {
          activeKeysRef.current.add(key);
          setCurrentChords(new Set(activeKeysRef.current));
          playDotEarcon(KEY_TO_DOT[key], true, audioMode);
        }
        return;
      }
      if (!writing) return;

      // Space commits a chord (or inserts a word gap) only inside Braille writing.
      if (e.code === 'Space' || key === ' ') {
        e.preventDefault();
        if (!e.repeat) commitChord();
        return;
      }

      // Enter: Read All Text Aloud
      if (e.key === 'Enter') {
        e.preventDefault();
        const textToRead = brailleBuffer.trim();
        speakText(textToRead || 'Output is empty.');
        return;
      }

      // Backspace: Delete Last Character
      if (e.key === 'Backspace') {
        e.preventDefault();
        tts.unlockAudio();
        if (activeKeysRef.current.size > 0) {
          resetChord();
          playDeleteEarcon(audioMode);
          speakText('Chord cancelled');
        } else {
          setBrailleBuffer((prev) => {
            if (!prev) return '';
            const lastChar = prev.slice(-1);
            playDeleteEarcon(audioMode);
            speakText(`Deleted ${lastChar === ' ' ? 'space' : lastChar}`);
            return prev.slice(0, -1);
          });
        }
        return;
      }

      // R: Repeat last speech
      if (key === 'r') {
        e.preventDefault();
        handleRepeatSpeech();
        return;
      }

      // Escape: Stop current audio speech
      if (e.key === 'Escape') {
        e.preventDefault();
        handleStopSpeech();
        return;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = physicalKey(e);
      if (!heldKeysRef.current.has(key)) return;
      e.preventDefault();
      heldKeysRef.current.delete(key);
      // A Perkins character is committed when the final physical key is released.
      if (heldKeysRef.current.size === 0 && activeKeysRef.current.size) commitChord();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', resetChord);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', resetChord);
    };
  }, [audioMode, brailleBuffer, commitChord, handleCycleAudioMode, speakText]);

  // On-screen virtual Perkins key toggle
  const handleVirtualKeyToggle = (key: string) => {
    tts.unlockAudio();
    const dotNum = KEY_TO_DOT[key.toLowerCase()];
    if (activeKeysRef.current.has(key)) {
      activeKeysRef.current.delete(key);
      playDotEarcon(dotNum, false, audioMode);
    } else {
      activeKeysRef.current.add(key);
      playDotEarcon(dotNum, true, audioMode);
    }
    setCurrentChords(new Set(activeKeysRef.current));
  };

  // Board OCR file handler
  const handleBoardFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsOcrLoading(true);
    speakText('Processing classroom board photo using Groq Vision OCR...');

    try {
      const res = await uploadBoardImage(file);
      setOcrText(res.text);
      speakText(`Board OCR complete. Extracted text: ${res.text}`);
    } catch {
      speakText('Failed to read text from board image.');
    } finally {
      setIsOcrLoading(false);
    }
  };

  // Session summarisation
  const handleSummariseSession = async () => {
    const transcriptToSummarise =
      brailleBuffer ||
      ocrText ||
      lessons.map((l) => `${l.title}: ${l.content}`).join(' ') ||
      'No session text available';

    setIsSummarising(true);
    speakText('Summarising classroom session...');

    try {
      const res = await summariseLesson(transcriptToSummarise);
      setSessionSummary(res.summary);
      speakText(`Session summary: ${res.summary}`);
    } catch {
      speakText('Failed to generate summary.');
    } finally {
      setIsSummarising(false);
    }
  };

  const jumpTo = (id: string, instruction: string) => {
    tts.unlockAudio();
    document.getElementById(id)?.focus();
    if(id!=='lessons-section') speakText(instruction, 'high');
  };

  useEffect(() => {
    document.getElementById('blind-heading')?.focus();
  }, []);

  return (
    <div className="min-h-screen bg-ink-950 text-ink-100 flex flex-col justify-between selection:bg-indigo-600 selection:text-white" data-inclusia-mode="blind">
      <SkipLink targetId="main-content" label="Skip to Blind audio and Braille controls" />
      <LiveAnnouncer assertiveMessage={ariaMessage} />

      <ModeSwitcher currentMode="blind" />

      {/* Main Container */}
      <main id="main-content" tabIndex={-1} className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-7 sm:py-10 space-y-7">
        {/* Header & Status Bar */}
        <div className="border-b border-ink-800 pb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="w-3 h-3 shrink-0 rounded-full bg-indigo-400" aria-hidden="true" />
              <h1 id="blind-heading" tabIndex={-1} className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Blind Student Experience — Audio & Braille
              </h1>
            </div>

          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-xs px-2.5 py-1 rounded-full font-mono flex items-center gap-1.5 border ${
                wsConnected
                  ? 'bg-emerald-950 text-emerald-400 border-emerald-800'
                  : 'bg-ink-900 text-ink-400 border-ink-800'
              }`}
            >
              <Radio className="w-3 h-3" />
              <span>{wsConnected ? 'Classroom Live' : 'WS Connecting...'}</span>
            </span>
            <StatusBadge isOnline={apiConnected} appName="Inclusia API" />
          </div>
        </div>

        <nav aria-label="Blind classroom navigation" className="inclusia-blind-nav grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([
            ['Subjects','lessons-section','Subjects. Press Listen for choices, or use Tab and Enter.'],
            ['Braille','braille-input','Braille input. Press and release S, D, F, J, K, L together for a letter. Space inserts a gap, Enter reads your text, and Tab leaves the input.'],
            ['Board','board-section','Board notes and session summary. Tab to use the controls.'],
            ['Classroom','announcements-section','Teacher announcements and classroom feed. Tab to use the controls.'],
          ]).map(([label,id,instruction])=>(
            <button key={id} id={id==='lessons-section'?'blind-menu-subjects':id==='braille-input'?'blind-menu-braille':undefined} type="button" onFocus={()=>tts.speak(label,{priority:'normal'})} onClick={()=>jumpTo(id,instruction)}
              className="min-h-[44px] px-4 py-3 rounded-xl bg-ink-900 border border-indigo-500/50 text-white font-bold hover:bg-indigo-900 focus-visible:ring-2 focus-visible:ring-white">{label}</button>
          ))}
        </nav>
        {/* Autoplay Recovery Banner (Displayed only if browser blocked autoplay on fresh visit) */}
        {audioStatus === 'blocked' && (
          <div
            role="alert"
            className="p-6 bg-amber-950/80 border-2 border-amber-500 rounded-2xl flex flex-wrap items-center justify-between gap-4 shadow-lg"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-amber-300 font-bold text-base">
                <Volume2 className="w-5 h-5 text-amber-400" />
                <span>Audio Guidance Blocked by Browser</span>
              </div>
              <p className="text-xs text-amber-200/90 max-w-xl">
                Click anywhere, press any key, or click the button to enable automatic voice guidance and Perkins Braille earcons.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                tts.unlockAudio();
                setAudioStatus('active');
                speakIntroduction(true);
              }}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-ink-950 font-bold rounded-xl text-sm shadow cursor-pointer focus:outline-none focus:ring-2 focus:ring-white"
            >
              🔊 Enable Classroom Audio
            </button>
          </div>
        )}

        {/* Audio Control & Mode Bar */}
        <div className="p-4 bg-ink-900 border border-indigo-500/50 rounded-xl flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span
              className={`w-3 h-3 rounded-full ${
                isSpeaking ? 'bg-indigo-400 animate-ping' : 'bg-emerald-500'
              }`}
            />
            <span className="text-sm font-semibold text-ink-200">
              {isSpeaking ? 'Narration playing...' : 'Audio Ready'}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Audio Feedback Mode Button (Alt + A) */}
            <button
              type="button"
              onClick={handleCycleAudioMode}
              className="px-3 py-1.5 bg-indigo-950 hover:bg-indigo-900 text-indigo-300 border border-indigo-700 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              aria-label="Toggle Audio Feedback Mode (Shortcut: Alt+A)"
            >
              {audioMode === 'both' ? (
                <>
                  <Headphones className="w-4 h-4 text-indigo-400" />
                  <span>Audio: Earcons + Voice</span>
                </>
              ) : audioMode === 'earcons' ? (
                <>
                  <Headphones className="w-4 h-4 text-teal-400" />
                  <span>Audio: Earcons Only</span>
                </>
              ) : audioMode === 'tts' ? (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <span>Audio: Voice Only</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-rose-400" />
                  <span>Audio: Muted / Off</span>
                </>
              )}
              <kbd className="text-[10px] bg-ink-900 px-1 py-0.5 rounded text-indigo-200">Alt+A</kbd>
            </button>

            {/* Replay */}
            <button
              type="button"
              onClick={handleRepeatSpeech}
              className="px-3 py-1.5 bg-ink-800 hover:bg-ink-700 text-ink-200 rounded-lg text-xs font-bold border border-ink-700 flex items-center gap-1.5 cursor-pointer"
              aria-label="Repeat last speech"
            >
              <RotateCcw className="w-4 h-4 text-indigo-400" />
              <span>Repeat</span>
            </button>

            {/* Stop */}
            <button
              type="button"
              onClick={handleStopSpeech}
              className="px-3 py-1.5 bg-ink-800 hover:bg-ink-700 text-ink-200 rounded-lg text-xs font-bold border border-ink-700 flex items-center gap-1.5 cursor-pointer"
              aria-label="Stop audio speech"
            >
              <VolumeX className="w-4 h-4 text-red-400" />
              <span>Stop</span>
            </button>
          </div>
        </div>

        {/* Section 1: Perkins Braille Keyboard Emulator */}
        <section id="braille-section" aria-labelledby="perkins-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="perkins-heading" className="text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              <span>Perkins Braille Writing Slate</span>
            </h2>
            <div className="text-xs text-ink-400">
              Chords held: <span className="font-mono text-indigo-300 font-bold">{Array.from(currentChords).join(' ').toUpperCase() || 'None'}</span>
            </div>
          </div>

          <div ref={brailleInputRef} id="braille-input" tabIndex={0} role="application" aria-keyshortcuts="Alt+B"
            aria-label="Braille keyboard input. Press and release S, D, F, J, K, L together; Space for a gap, Enter to read, Tab to leave."
            className="px-4 py-3 rounded-xl border border-indigo-500 text-indigo-200 focus-visible:ring-2 focus-visible:ring-white"
            onFocus={()=>tts.speak('Braille input. Release the chord to type a letter. Space makes a gap. Tab leaves input.',{priority:'normal'})}
            onBlur={()=>{heldKeysRef.current.clear();activeKeysRef.current.clear();setCurrentChords(new Set());}}>
            Braille keyboard input (Alt+B)
          </div>
          <BrailleKeyboard
            activeKeys={currentChords}
            onKeyToggle={handleVirtualKeyToggle}
            onCommit={commitChord}
          />

          {/* Braille Output Transcript */}
          <div className="p-5 bg-ink-900 border border-ink-800 rounded-2xl space-y-2">
            <div className="flex items-center justify-between text-xs text-ink-400">
              <span className="font-semibold uppercase tracking-wider text-indigo-400">
                Braille Output Transcript
              </span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => speakText(brailleBuffer.trim() || 'No text in buffer.')}
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-bold cursor-pointer"
                >
                  Read aloud
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBrailleBuffer('');
                    playDeleteEarcon(audioMode);
                    speakText('Braille transcript cleared.');
                  }}
                  className="text-xs text-ink-400 hover:text-white cursor-pointer"
                >
                  Clear Text
                </button>
              </div>
            </div>
            <p id="braille-output" className="font-mono text-2xl text-white tracking-widest min-h-[44px] break-words">
              {brailleBuffer || (
                <span className="text-ink-300 italic text-base">
                  (Press and release S, D, F & J, K, L together. Space for a word gap.)
                </span>
              )}
            </p>
          </div>
        </section>

        {/* Board OCR & Classroom Tools */}
        <section id="board-section" tabIndex={-1} aria-label="Board and session summary" className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Board OCR Photo Upload */}
          <div className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-4">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-indigo-400" />
              <h3 className="text-base font-bold text-white">Board OCR Narration</h3>
            </div>
            <p className="text-xs text-ink-400">
              Upload a blackboard or whiteboard image to extract and hear text read aloud using Groq Vision with Google Gemini fallback.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleBoardFileChange}
              className="hidden"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isOcrLoading}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{isOcrLoading ? 'Scanning Board...' : 'Upload Classroom Board Photo'}</span>
              </button>
            </div>
            {ocrText && (
              <div className="p-4 bg-ink-950 border border-ink-800 rounded-xl space-y-2">
                <span className="text-[10px] font-mono text-indigo-400 uppercase tracking-widest">
                  Extracted OCR Text
                </span>
                <p className="text-xs text-ink-200 leading-relaxed max-h-32 overflow-y-auto">{ocrText}</p>
                <button
                  type="button"
                  onClick={() => speakText(`Blackboard text: ${ocrText}`)}
                  className="text-xs font-bold text-indigo-400 hover:text-indigo-300"
                >
                  🔊 Hear Board Text Again
                </button>
              </div>
            )}
          </div>

          {/* AI Session Summarizer */}
          <div className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-400" />
              <h3 className="text-base font-bold text-white">Classroom Session Summary</h3>
            </div>
            <p className="text-xs text-ink-400">
              Generate a high-yield audio summary of your Braille notes and board text.
            </p>
            <button
              type="button"
              onClick={handleSummariseSession}
              disabled={isSummarising}
              className="w-full py-3 bg-ink-800 hover:bg-ink-700 text-indigo-300 border border-indigo-500/30 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isSummarising ? 'Summarising Session...' : 'Generate Spoken Summary'}</span>
            </button>
            {sessionSummary && (
              <div className="p-4 bg-ink-950 border border-ink-800 rounded-xl space-y-2">
                <span className="text-[10px] font-mono text-indigo-400 uppercase tracking-widest">
                  Key Session Takeaways
                </span>
                <p className="text-xs text-ink-200 leading-relaxed max-h-32 overflow-y-auto">{sessionSummary}</p>
                <button
                  type="button"
                  onClick={() => speakText(`Summary: ${sessionSummary}`)}
                  className="text-xs font-bold text-indigo-400 hover:text-indigo-300"
                >
                  🔊 Hear Summary Again
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Section 2: Classroom Announcements */}
        <section id="announcements-section" tabIndex={-1} aria-labelledby="announcements-heading" className="space-y-4">
          <div className="flex items-center gap-2 border-b border-ink-800 pb-3">
            <Bell className="w-5 h-5 text-indigo-400" />
            <h2 id="announcements-heading" className="text-lg font-bold text-white">
              Teacher Announcements
            </h2>
          </div>

          {isLoading && <p className="text-xs text-ink-400">Loading announcements...</p>}
          {apiError && <p className="text-xs text-red-400">{apiError}</p>}

          {!isLoading && announcements.length === 0 && (
            <p className="text-xs text-ink-500 italic">No active teacher announcements.</p>
          )}

          <div className="space-y-3">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="p-5 bg-ink-900 border border-ink-800 rounded-2xl flex flex-wrap items-center justify-between gap-4 hover:border-indigo-500/50 transition-colors"
              >
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-indigo-400">{ann.author_name}</span>
                    <span className="text-[10px] text-ink-500 font-mono">
                      {new Date(ann.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-white">{ann.title}</h3>
                  <p className="text-xs text-ink-300">{ann.spoken_text}</p>
                </div>
                <button
                  type="button"
                  onClick={() => speakText(`Announcement from ${ann.author_name}: ${ann.title}. ${ann.spoken_text}`)}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Hear Announcement</span>
                </button>
              </div>
            ))}
          </div>
        </section>

        <SubjectLessons mode="blind" lessons={lessons} onSpeak={speakText} onStop={handleStopSpeech} />

        {/* Classroom Feed (Announcements & Assignments) */}
        <ClassroomFeed mode="blind" />
      </main>

      {/* Footer */}
      <footer className="border-t border-ink-800 bg-ink-950 py-4 px-6 text-center text-xs text-ink-400">
        <p>Inclusia Audio & Braille Classroom</p>
      </footer>
    </div>
  );
};


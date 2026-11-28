import React, { useEffect, useState, useCallback, useRef } from 'react';
import { ModeSwitcher } from '@/components/ModeSwitcher';
import { SkipLink } from '@/components/SkipLink';
import { LiveAnnouncer } from '@/components/LiveAnnouncer';
import { StatusBadge } from '@/components/StatusBadge';
import { BrailleKeyboard } from '@/components/BrailleKeyboard';
import { ClassroomFeed } from '@/components/ClassroomFeed';
import { tts } from '@/utils/tts';
import { useWebSocket } from '@/hooks/useWebSocket';
import {
  getBlindAnnouncements,
  getLessons,
  getBlindLesson,
  getHealth,
  uploadBoardImage,
  summariseLesson,
  notifyParents,
} from '@/services/api';
import {
  BlindAnnouncementView,
  Lesson,
  BlindLessonView,
} from '@/types/api';
import { chordToChar, keysToBitmask, bitmaskToLabel } from '@/utils/braille';
import {
  Volume2,
  VolumeX,
  RotateCcw,
  BookOpen,
  Bell,
  Camera,
  FileText,
  Mail,
  Radio,
  Sparkles,
} from 'lucide-react';

export const BlindEntryPage: React.FC = () => {
  const [isActivated, setIsActivated] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [announcements, setAnnouncements] = useState<BlindAnnouncementView[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [selectedLesson, setSelectedLesson] = useState<BlindLessonView | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [ariaMessage, setAriaMessage] = useState<string>('');

  // Braille Input States
  const [brailleBuffer, setBrailleBuffer] = useState<string>('');
  const [currentChords, setCurrentChords] = useState<Set<string>>(new Set());
  const activeKeysRef = useRef<Set<string>>(new Set());

  // Board OCR state
  const [ocrText, setOcrText] = useState<string>('');
  const [isOcrLoading, setIsOcrLoading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lesson summary state
  const [sessionSummary, setSessionSummary] = useState<string>('');
  const [isSummarising, setIsSummarising] = useState<boolean>(false);

  // Parent notification state
  const [parentEmail, setParentEmail] = useState<string>('');
  const [notifyStatus, setNotifyStatus] = useState<string | null>(null);

  // WebSocket real-time broadcast listener
  const { isConnected: wsConnected, lastMessage } = useWebSocket('blind');

  const activateButtonRef = useRef<HTMLButtonElement>(null);

  // Helper to speak with state tracking
  const speakText = useCallback((text: string) => {
    tts.speak(text, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
    setAriaMessage(text);
  }, []);

  // Handle incoming WebSocket classroom broadcasts
  useEffect(() => {
    if (!lastMessage) return;

    if (lastMessage.type === 'board_note') {
      const msg = `New board note written by teacher: ${lastMessage.text}`;
      speakText(msg);
      setOcrText(lastMessage.text);
    } else if (lastMessage.type === 'speech_input' || lastMessage.type === 'broadcast') {
      const msg = `Classroom broadcast: ${lastMessage.text}`;
      speakText(msg);
    }
  }, [lastMessage, speakText]);

  // Focus activate button on mount
  useEffect(() => {
    activateButtonRef.current?.focus();
    setAriaMessage(
      'Inclusia Blind Mode loaded. Press Enter to activate speech narration and listen to classroom updates.'
    );
  }, []);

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
          getLessons({ limit: 5 }).catch(() => []),
        ]);

        setAnnouncements(announcementsData);
        setLessons(lessonsData);
      } catch (err) {
        setApiConnected(false);
        const errorMsg = (err as Error).message || 'Unable to connect to Inclusia backend.';
        setApiError(errorMsg);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  // Primary activation flow
  const handleActivate = () => {
    setIsActivated(true);
    let intro = 'Inclusia Blind Mode activated. Spoken narration is now active. ';
    intro += 'Perkins Braille emulator is listening on keys S, D, F, J, K, L. ';
    intro += 'Keyboard shortcuts: Press Space to stop or pause audio. Press R to repeat. Press 1 for Announcements, Press 2 for Lessons. ';

    if (announcements.length > 0) {
      const top = announcements[0];
      intro += `Top announcement from ${top.author_name}: ${top.title}. ${top.spoken_text}. `;
    } else {
      intro += 'No new announcements. ';
    }

    if (lessons.length > 0) {
      intro += `You have ${lessons.length} lessons available. First lesson: ${lessons[0].title}.`;
    }

    speakText(intro);
  };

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

  // Perkins Braille Chording Logic
  useEffect(() => {
    const validBrailleKeys = new Set(['s', 'd', 'f', 'j', 'k', 'l']);

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      // If user is in an input field (e.g. email input), don't intercept
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (validBrailleKeys.has(key)) {
        e.preventDefault();
        activeKeysRef.current.add(key);
        setCurrentChords(new Set(activeKeysRef.current));
      } else if (key === ' ' && isActivated && activeKeysRef.current.size === 0) {
        // Space bar for space char in Braille if no chord held
        e.preventDefault();
        setBrailleBuffer((prev) => prev + ' ');
        speakText('Space');
      } else if (key === 'backspace') {
        e.preventDefault();
        setBrailleBuffer((prev) => prev.slice(0, -1));
        speakText('Delete');
      } else if (key === 'enter' && brailleBuffer.trim().length > 0) {
        e.preventDefault();
        speakText(`Committed text: ${brailleBuffer}`);
      } else if (key === 'r') {
        handleRepeatSpeech();
      } else if (key === '1') {
        const annEl = document.getElementById('announcements-section');
        annEl?.focus();
        speakText('Navigated to Announcements section.');
      } else if (key === '2') {
        const lesEl = document.getElementById('lessons-section');
        lesEl?.focus();
        speakText('Navigated to Lessons section.');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (validBrailleKeys.has(key) && activeKeysRef.current.size > 0) {
        // Chord release event: commit the chord!
        const bitmask = keysToBitmask(activeKeysRef.current);
        const char = chordToChar(bitmask);

        if (char) {
          setBrailleBuffer((prev) => prev + char);
          speakText(char);
        } else {
          speakText(`Unknown chord ${bitmaskToLabel(bitmask)}`);
        }

        activeKeysRef.current.clear();
        setCurrentChords(new Set());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isActivated, brailleBuffer, speakText]);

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
    speakText('Generating 5-bullet session summary using Groq LLM...');

    try {
      const res = await summariseLesson(transcriptToSummarise);
      setSessionSummary(res.summary);
      speakText(`Session summary generated: ${res.summary}`);
    } catch {
      speakText('Failed to generate summary.');
    } finally {
      setIsSummarising(false);
    }
  };

  // Parent notification handler
  const handleNotifyParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentEmail) return;

    const message = `Student completed session. Notes: ${brailleBuffer || 'Attended audio classroom.'}`;
    try {
      const res = await notifyParents(parentEmail, message, 'Blind Student');
      if (res.status === 'sent') {
        setNotifyStatus('Notification sent to parent successfully.');
        speakText('Notification sent to parent successfully.');
      } else {
        setNotifyStatus('Notification skipped (check N8N_WEBHOOK_URL).');
        speakText('Notification service not connected to webhook.');
      }
    } catch {
      setNotifyStatus('Failed to deliver notification.');
      speakText('Failed to deliver notification.');
    }
  };

  const handleSelectLesson = async (lessonId: number) => {
    speakText('Loading audio lesson description...');
    try {
      const blindView = await getBlindLesson(lessonId);
      setSelectedLesson(blindView);

      let text = `Lesson: ${blindView.title}. Subject: ${blindView.subject}, ${blindView.grade_level}. `;
      if (blindView.audio_summary) {
        text += `Summary: ${blindView.audio_summary}. `;
      }
      if (blindView.screenreader_description) {
        text += `Diagram description: ${blindView.screenreader_description}. `;
      }
      if (blindView.braille_ascii) {
        text += `Braille notation is ready. `;
      }
      speakText(text);
    } catch {
      speakText('Failed to load lesson details.');
    }
  };

  return (
    <div className="min-h-screen bg-ink-950 text-ink-100 flex flex-col justify-between selection:bg-indigo-600 selection:text-white">
      <SkipLink targetId="main-content" label="Skip to Blind audio and Braille controls" />
      <LiveAnnouncer assertiveMessage={ariaMessage} />

      <ModeSwitcher currentMode="blind" />

      {/* Main Container */}
      <main id="main-content" className="flex-1 max-w-5xl mx-auto w-full px-6 py-8 space-y-8">
        {/* Header & Status Bar */}
        <div className="border-b border-ink-800 pb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="w-3.5 h-3.5 rounded-full bg-indigo-500 animate-pulse" aria-hidden="true" />
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Blind Student Experience — Audio & Braille
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-ink-400 max-w-2xl">
              Audio-first classroom with virtual Perkins Braille keyboard emulator, live WebSocket broadcasts, and board OCR narration.
            </p>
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

        {/* Primary Activation Banner */}
        {!isActivated ? (
          <div className="p-8 bg-indigo-900/60 border-2 border-indigo-500 rounded-2xl text-center space-y-4 shadow-inclusia">
            <Volume2 className="w-12 h-12 text-indigo-400 mx-auto" aria-hidden="true" />
            <h2 className="text-2xl font-bold text-white">Activate Spoken Narration</h2>
            <p className="text-sm text-indigo-200 max-w-lg mx-auto">
              Web browsers require user interaction before playing audio speech. Click the button below or press Enter.
            </p>
            <button
              ref={activateButtonRef}
              type="button"
              onClick={handleActivate}
              className="px-8 py-4 bg-indigo-500 hover:bg-indigo-400 text-ink-950 font-black rounded-xl text-lg shadow-lg focus:outline-none focus:ring-4 focus:ring-white transition-all"
            >
              Start Spoken Audio & Braille Track (Press Enter)
            </button>
          </div>
        ) : (
          <div className="p-4 bg-ink-900 border border-indigo-500/50 rounded-xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className={`w-3 h-3 rounded-full ${
                  isSpeaking ? 'bg-indigo-400 animate-ping' : 'bg-ink-600'
                }`}
              />
              <span className="text-sm font-semibold text-ink-200">
                {isSpeaking ? 'Spoken narration playing...' : 'Speech idle'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStopSpeech}
                className="px-3 py-1.5 bg-ink-800 hover:bg-ink-700 text-ink-200 rounded-lg text-xs font-bold border border-ink-700 flex items-center gap-1.5"
              >
                <VolumeX className="w-4 h-4 text-red-400" />
                <span>Pause (Space)</span>
              </button>
              <button
                type="button"
                onClick={handleRepeatSpeech}
                className="px-3 py-1.5 bg-ink-800 hover:bg-ink-700 text-ink-200 rounded-lg text-xs font-bold border border-ink-700 flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4 text-indigo-400" />
                <span>Repeat (R)</span>
              </button>
            </div>
          </div>
        )}

        {/* Virtual Perkins Braille Keyboard Emulator */}
        <section aria-labelledby="braille-section-heading" className="space-y-4">
          <BrailleKeyboard activeKeys={currentChords} />

          {/* Braille Buffer Display */}
          <div className="p-5 bg-ink-900 border border-ink-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                Braille Output Transcript:
              </span>
              <button
                type="button"
                onClick={() => {
                  setBrailleBuffer('');
                  speakText('Braille transcript cleared.');
                }}
                className="text-xs text-ink-400 hover:text-white"
              >
                Clear Text
              </button>
            </div>
            <p className="font-mono text-2xl text-white tracking-widest min-h-[44px] break-words">
              {brailleBuffer || (
                <span className="text-ink-600 italic text-base">
                  (Type chords with S D F & J K L to write...)
                </span>
              )}
            </p>
          </div>
        </section>

        {/* Board OCR & Classroom Tools */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Board OCR Photo Upload */}
          <div className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-4">
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-indigo-400" />
              <h3 className="text-base font-bold text-white">Board OCR Narration</h3>
            </div>
            <p className="text-xs text-ink-400">
              Snap a picture of the teacher’s chalkboard or whiteboard. Groq Vision / Gemini will extract the text and read it aloud.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleBoardFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isOcrLoading}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Camera className="w-4 h-4" />
              <span>{isOcrLoading ? 'Extracting Board Text...' : 'Upload Classroom Board Photo'}</span>
            </button>

            {ocrText && (
              <div className="p-3 bg-ink-950 border border-ink-800 rounded-lg text-xs text-ink-200">
                <span className="font-bold text-indigo-400 block mb-1">Extracted Board Text:</span>
                <p className="whitespace-pre-wrap">{ocrText}</p>
              </div>
            )}
          </div>

          {/* Session Summarisation & Notifications */}
          <div className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-400" />
              <h3 className="text-base font-bold text-white">Session AI Summariser</h3>
            </div>
            <p className="text-xs text-ink-400">
              Condense this classroom session into 5 revision bullet points using Groq LPU LLM.
            </p>

            <button
              type="button"
              onClick={handleSummariseSession}
              disabled={isSummarising}
              className="w-full py-3 bg-teal-600 hover:bg-teal-500 text-ink-950 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              <span>{isSummarising ? 'Generating 5-Point Summary...' : 'Summarise Session (5 Bullets)'}</span>
            </button>

            {sessionSummary && (
              <div className="p-3 bg-ink-950 border border-teal-800/40 rounded-lg text-xs text-teal-200">
                <span className="font-bold text-teal-300 block mb-1">Session Revision Bullets:</span>
                <p className="whitespace-pre-wrap">{sessionSummary}</p>
              </div>
            )}
          </div>
        </section>

        {/* Announcements Section */}
        <section
          id="announcements-section"
          tabIndex={-1}
          aria-labelledby="announcements-heading"
          className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-4 focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-ink-800 pb-3">
            <h2 id="announcements-heading" className="text-lg font-bold text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-indigo-400" />
              <span>Classroom Audio Announcements</span>
            </h2>
            <span className="text-xs text-ink-500 font-mono">Press 1 to jump</span>
          </div>

          {announcements.length === 0 ? (
            <p className="text-xs text-ink-400 italic">No audio announcements loaded.</p>
          ) : (
            <div className="space-y-3">
              {announcements.map((ann) => (
                <div key={ann.id} className="p-4 bg-ink-950 border border-ink-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-white text-sm">{ann.title}</h3>
                    <span className="text-xs text-indigo-400 font-mono">{ann.author_name}</span>
                  </div>
                  <p className="text-xs text-ink-300">{ann.spoken_text}</p>
                  <button
                    type="button"
                    onClick={() => speakText(ann.spoken_text)}
                    className="text-xs font-bold text-indigo-400 hover:text-indigo-300 flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Replay Announcement Audio</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Audio Lessons Section */}
        <section
          id="lessons-section"
          tabIndex={-1}
          aria-labelledby="lessons-heading"
          className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-4 focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-ink-800 pb-3">
            <h2 id="lessons-heading" className="text-lg font-bold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-indigo-400" />
              <span>Curriculum Audio Lessons</span>
            </h2>
            <span className="text-xs text-ink-500 font-mono">Press 2 to jump</span>
          </div>

          {isLoading && (
            <p className="text-xs text-indigo-400 italic">Loading curriculum lessons and audio adaptations...</p>
          )}

          {apiError && (
            <p className="text-xs text-rose-400 font-mono bg-rose-950/30 p-3 rounded-lg border border-rose-900/50">
              {apiError}
            </p>
          )}

          {selectedLesson && (
            <div className="p-4 bg-indigo-950/60 border border-indigo-500/50 rounded-xl space-y-2" aria-live="polite">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">Active Audio Lesson</span>
                <span className="text-xs text-ink-400 font-mono">{selectedLesson.subject}</span>
              </div>
              <h3 className="text-base font-bold text-white">{selectedLesson.title}</h3>
              {selectedLesson.audio_summary && (
                <p className="text-xs text-ink-300">{selectedLesson.audio_summary}</p>
              )}
              {selectedLesson.braille_ascii && (
                <div className="p-2 bg-ink-900 rounded border border-ink-800 text-xs font-mono text-teal-300">
                  Braille Notation: {selectedLesson.braille_ascii}
                </div>
              )}
            </div>
          )}

          {lessons.length === 0 ? (
            <p className="text-xs text-ink-400 italic">No lessons available in database.</p>
          ) : (
            <div className="space-y-3">
              {lessons.map((lesson) => (
                <div
                  key={lesson.id}
                  className="p-4 bg-ink-950 border border-ink-800 rounded-xl flex flex-wrap items-center justify-between gap-3 hover:border-indigo-500 transition-colors"
                >
                  <div>
                    <h3 className="font-bold text-white text-sm">{lesson.title}</h3>
                    <span className="text-xs text-ink-400 font-mono">
                      {lesson.subject} | {lesson.grade_level}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectLesson(lesson.id)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-2"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>Play Audio Description</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Classroom Feed */}
        <ClassroomFeed mode="blind" />

        {/* Parent Notification Bar */}
        <section className="p-6 bg-ink-900 border border-ink-800 rounded-2xl space-y-3">
          <div className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">Parent Progress Dispatch</h3>
          </div>
          <form onSubmit={handleNotifyParent} className="flex flex-wrap gap-2">
            <input
              type="email"
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
              placeholder="Enter parent email address..."
              className="flex-1 px-4 py-2 bg-ink-950 border border-ink-800 rounded-lg text-xs text-white focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold"
            >
              Send Classroom Progress Update
            </button>
          </form>
          {notifyStatus && <p className="text-xs text-indigo-300">{notifyStatus}</p>}
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-ink-800 bg-ink-950 py-4 px-6 text-center text-xs text-ink-400">
        <p>Inclusia Audio & Braille Classroom — Space to Pause, R to Repeat, S D F & J K L for Perkins chords.</p>
      </footer>
    </div>
  );
};

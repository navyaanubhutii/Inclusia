import React, { useEffect, useState, useRef, useCallback } from 'react';
import { ModeSwitcher } from '@/components/ModeSwitcher';
import { SkipLink } from '@/components/SkipLink';
import { StatusBadge } from '@/components/StatusBadge';
import { ClassroomFeed } from '@/components/ClassroomFeed';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { processSentenceToISL, ISLProcessedSentence } from '@/utils/islEngine';
import {
  getDeafAnnouncements,
  getLessons,
  getDeafLesson,
  getHealth,
  simplifySentence,
  summariseLesson,
  uploadBoardImage,
  tavilySearch,
  notifyParents,
} from '@/services/api';
import {
  DeafAnnouncementView,
  Lesson,
  DeafLessonView,
} from '@/types/api';
import {
  Mic,
  MicOff,
  Sparkles,
  Camera,
  Search,
  Mail,
  Radio,
  ChevronRight,
} from 'lucide-react';

export const DeafEntryPage: React.FC = () => {
  const [announcements, setAnnouncements] = useState<DeafAnnouncementView[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [selectedLesson, setSelectedLesson] = useState<DeafLessonView | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<'translate' | 'announcements' | 'lessons'>('translate');

  // ISL Translation Pipeline State
  const [inputText, setInputText] = useState<string>('The teacher reads a book in class');
  const [currentISL, setCurrentISL] = useState<ISLProcessedSentence>(() =>
    processSentenceToISL('The teacher reads a book in class')
  );
  const [isSimplifying, setIsSimplifying] = useState<boolean>(false);
  const [activeFrameIndex, setActiveFrameIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);

  // Board OCR state
  const [boardText, setBoardText] = useState<string>('');
  const [isOcrLoading, setIsOcrLoading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tavily Search State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<Array<{ title: string; url: string; content: string }>>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);

  // Session Summarisation
  const [sessionSummary, setSessionSummary] = useState<string>('');
  const [isSummarising, setIsSummarising] = useState<boolean>(false);

  // Parent Notification
  const [parentEmail, setParentEmail] = useState<string>('');
  const [notifyStatus, setNotifyStatus] = useState<string | null>(null);

  // WebSocket Real-time broadcast listener
  const { isConnected: wsConnected, lastMessage } = useWebSocket('deaf');

  // Handle live incoming messages from teacher
  useEffect(() => {
    if (!lastMessage) return;

    if (lastMessage.type === 'speech_input' || lastMessage.type === 'broadcast') {
      setInputText(lastMessage.text);
      const processed = processSentenceToISL(lastMessage.text);
      setCurrentISL(processed);
      setActiveFrameIndex(0);
    } else if (lastMessage.type === 'board_note') {
      setBoardText(lastMessage.text);
      const processed = processSentenceToISL(lastMessage.text);
      setCurrentISL(processed);
      setActiveFrameIndex(0);
    }
  }, [lastMessage]);

  // Speech Recognition (Teacher Voice Input)
  const handleSpeechFinal = useCallback((finalTranscript: string) => {
    if (!finalTranscript) return;
    setInputText(finalTranscript);
    const processed = processSentenceToISL(finalTranscript);
    setCurrentISL(processed);
    setActiveFrameIndex(0);
  }, []);

  const { isListening, isSupported: speechSupported, startListening, stopListening } =
    useSpeechRecognition(handleSpeechFinal);

  // Gesture cycler
  useEffect(() => {
    if (isPaused || currentISL.frames.length === 0) return;

    const timer = setInterval(() => {
      setActiveFrameIndex((prev) => (prev + 1) % currentISL.frames.length);
    }, 1800);

    return () => clearInterval(timer);
  }, [currentISL, isPaused]);

  // Fetch announcements & lessons
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setApiError(null);
      try {
        await getHealth();
        setApiConnected(true);

        const [announcementsData, lessonsData] = await Promise.all([
          getDeafAnnouncements().catch(() => []),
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

  // Translate handler
  const handleTranslate = (text: string) => {
    const processed = processSentenceToISL(text);
    setCurrentISL(processed);
    setActiveFrameIndex(0);
  };

  // AI Simplification (Groq Llama 3.3)
  const handleAiSimplify = async () => {
    if (!inputText.trim()) return;
    setIsSimplifying(true);
    try {
      const res = await simplifySentence(inputText);
      if (res.simplified) {
        setInputText(res.simplified);
        handleTranslate(res.simplified);
      }
    } catch {
      // Degrade gracefully
      handleTranslate(inputText);
    } finally {
      setIsSimplifying(false);
    }
  };

  // Board OCR file handler
  const handleBoardFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsOcrLoading(true);
    try {
      const res = await uploadBoardImage(file);
      setBoardText(res.text);
      setInputText(res.text);
      handleTranslate(res.text);
    } catch {
      // ignore
    } finally {
      setIsOcrLoading(false);
    }
  };

  // Web Search handler (Tavily)
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      const res = await tavilySearch(searchQuery);
      setSearchResults(res.results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // Summarise Session handler
  const handleSummarise = async () => {
    setIsSummarising(true);
    try {
      const fullText = `${inputText} ${boardText} ${lessons.map((l) => l.title).join(' ')}`;
      const res = await summariseLesson(fullText);
      setSessionSummary(res.summary);
    } catch {
      // ignore
    } finally {
      setIsSummarising(false);
    }
  };

  // Parent Notification
  const handleNotifyParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentEmail) return;

    try {
      const res = await notifyParents(parentEmail, `ISL Session completed: ${currentISL.gloss}`, 'Deaf Student');
      if (res.status === 'sent') {
        setNotifyStatus('Progress dispatch sent to parent successfully.');
      } else {
        setNotifyStatus('Notification service skipped (no webhook URL).');
      }
    } catch {
      setNotifyStatus('Failed to send notification.');
    }
  };

  const handleSelectLesson = async (lessonId: number) => {
    try {
      const deafView = await getDeafLesson(lessonId);
      setSelectedLesson(deafView);
      if (deafView.isl_gloss) {
        setInputText(deafView.isl_gloss);
        handleTranslate(deafView.isl_gloss);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-inclusia-bg text-ink-900 flex flex-col justify-between selection:bg-teal-200">
      <SkipLink targetId="main-content" label="Skip to Deaf Visual Controls" />

      <ModeSwitcher currentMode="deaf" />

      {/* Main Content Area */}
      <main id="main-content" className="flex-1 max-w-6xl mx-auto w-full px-6 py-8 space-y-8">
        {/* Header Bar */}
        <div className="border-b border-teal-100 pb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="w-3.5 h-3.5 rounded-full bg-teal-500" aria-hidden="true" />
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-ink-900">
                Deaf Student Experience — ISL Visual Track
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-ink-600 max-w-2xl">
              Visual-first classroom. Indian Sign Language (ISL) Subject-Object-Verb glosses, real sign gestures, live captions, and zero audio dependencies.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-xs px-2.5 py-1 rounded-full font-mono flex items-center gap-1.5 border ${
                wsConnected
                  ? 'bg-teal-50 text-teal-700 border-teal-200'
                  : 'bg-ink-100 text-ink-600 border-ink-200'
              }`}
            >
              <Radio className="w-3 h-3 text-teal-600" />
              <span>{wsConnected ? 'Broadcast Connected' : 'WS Connecting...'}</span>
            </span>
            <StatusBadge isOnline={apiConnected} appName="Inclusia API" />
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-2 border-b border-indigo-100 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('translate')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === 'translate'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-white text-ink-700 hover:bg-teal-50'
            }`}
          >
            Live ISL Translation & Camera
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('announcements')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === 'announcements'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-white text-ink-700 hover:bg-teal-50'
            }`}
          >
            Classroom Visual Announcements ({announcements.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lessons')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === 'lessons'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-white text-ink-700 hover:bg-teal-50'
            }`}
          >
            Curriculum Lessons ({lessons.length})
          </button>
        </div>

        {activeTab === 'translate' && (
          <div className="space-y-8">
            {/* Input Bar & Controls */}
            <div className="p-6 bg-white border border-teal-100 rounded-3xl shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
                  Input Stream (Speech, Typing, or Pasted Meet Captions)
                </span>
                {speechSupported && (
                  <button
                    type="button"
                    onClick={isListening ? stopListening : startListening}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      isListening
                        ? 'bg-red-500 text-white animate-pulse'
                        : 'bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100'
                    }`}
                  >
                    {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>{isListening ? 'Stop Mic' : 'Listen Teacher Mic'}</span>
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    handleTranslate(e.target.value);
                  }}
                  placeholder="Enter or dictate teacher speech (e.g. 'The teacher reads a book today')..."
                  className="flex-1 px-4 py-3 bg-inclusia-bg border border-teal-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                <button
                  type="button"
                  onClick={handleAiSimplify}
                  disabled={isSimplifying}
                  className="px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  title="Simplify complex sentence using Groq LLM"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isSimplifying ? 'Simplifying...' : 'Groq AI Simplify'}</span>
                </button>
              </div>

              {/* Quick sample sentences */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-ink-500">
                <span>Samples:</span>
                {[
                  'Teacher reads book',
                  'Students write exam tomorrow',
                  'Water is very important for life',
                ].map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setInputText(s);
                      handleTranslate(s);
                    }}
                    className="px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 hover:bg-teal-100 font-medium border border-teal-200"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Split Screen: Active Sign Gesture Display & Syntactic Gloss */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left 2 Cols: ISL SOV Structure & Token Cards */}
              <div className="lg:col-span-2 space-y-6">
                {/* ISL SOV Gloss */}
                <div className="p-6 bg-teal-900 text-white rounded-3xl shadow-inclusia space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
                      Indian Sign Language (SOV) Syntax Gloss:
                    </span>
                    <span className="text-[11px] font-mono bg-teal-950 px-2 py-0.5 rounded text-teal-300">
                      Subject - Object - Verb
                    </span>
                  </div>
                  <p className="font-mono text-2xl font-black tracking-wide text-teal-100 break-words">
                    {currentISL.gloss || '(No text entered)'}
                  </p>
                </div>

                {/* Sign Token Cards Sequence */}
                <div className="p-6 bg-white border border-teal-100 rounded-3xl space-y-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-600 block">
                    Recognised Word Gestures Sequence:
                  </span>
                  <div className="flex flex-wrap gap-2.5">
                    {currentISL.tokens.map((token, i) => {
                      const isCurrentActive =
                        currentISL.frames[activeFrameIndex]?.word === token;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            const idx = currentISL.frames.findIndex((f) => f.word === token);
                            if (idx !== -1) setActiveFrameIndex(idx);
                          }}
                          className={`px-3.5 py-2 rounded-xl font-mono text-xs font-extrabold border-2 transition-all ${
                            isCurrentActive
                              ? 'bg-teal-600 text-white border-teal-700 shadow-md scale-105'
                              : 'bg-teal-50 text-teal-950 border-teal-200 hover:border-teal-400'
                          }`}
                        >
                          {token}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Board OCR Photo Input */}
                <div className="p-6 bg-white border border-teal-100 rounded-3xl flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-ink-900 flex items-center gap-2">
                      <Camera className="w-4 h-4 text-teal-600" />
                      <span>Classroom Board OCR</span>
                    </h3>
                    <p className="text-xs text-ink-600 mt-0.5">
                      Extract whiteboard text and translate straight into sign tokens.
                    </p>
                  </div>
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
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {isOcrLoading ? 'Extracting...' : 'Upload Board Image'}
                  </button>
                </div>
              </div>

              {/* Right Col: Active Animated Sign Gesture Display */}
              <div className="p-6 bg-white border-2 border-teal-300 rounded-3xl shadow-inclusia flex flex-col items-center justify-between text-center min-h-[360px]">
                <div className="w-full flex items-center justify-between pb-3 border-b border-teal-100">
                  <span className="text-xs font-bold text-teal-700 uppercase tracking-wider">
                    Sign Gesture Camera
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPaused((prev) => !prev)}
                    className="text-xs text-teal-600 hover:text-teal-800 font-semibold"
                  >
                    {isPaused ? 'Resume' : 'Pause'}
                  </button>
                </div>

                {/* Gesture Image Container */}
                <div className="my-auto py-4 flex flex-col items-center">
                  {currentISL.frames.length > 0 ? (
                    <>
                      <div className="w-44 h-44 rounded-2xl bg-teal-50 border-2 border-teal-500 overflow-hidden shadow-inner flex items-center justify-center mb-3">
                        <img
                          src={currentISL.frames[activeFrameIndex]?.url}
                          alt={`ISL sign for ${currentISL.frames[activeFrameIndex]?.label}`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                      <span className="font-mono text-xl font-black text-teal-950 uppercase">
                        {currentISL.frames[activeFrameIndex]?.word}
                      </span>
                      <span className="text-xs text-teal-600 font-medium mt-1">
                        Frame {activeFrameIndex + 1} of {currentISL.frames.length} ({currentISL.frames[activeFrameIndex]?.type})
                      </span>
                    </>
                  ) : (
                    <div className="text-ink-400 text-xs">No sign tokens available</div>
                  )}
                </div>

                <div className="w-full pt-3 border-t border-teal-100 text-[11px] text-ink-500">
                  Landmark Vivit sign frames & fingerspelling
                </div>
              </div>
            </div>

            {/* Extra Classroom Tools: Search & Summarise */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Ask the Web (Tavily) */}
              <div className="p-6 bg-white border border-teal-100 rounded-3xl space-y-4">
                <div className="flex items-center gap-2">
                  <Search className="w-5 h-5 text-teal-600" />
                  <h3 className="text-sm font-bold text-ink-900">Ask the Web (Visual Search)</h3>
                </div>
                <form onSubmit={handleSearch} className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search curriculum concept (e.g. 'Photosynthesis steps')..."
                    className="flex-1 px-3 py-2 bg-inclusia-bg border border-teal-200 rounded-xl text-xs"
                  />
                  <button
                    type="submit"
                    disabled={isSearching}
                    className="px-4 py-2 bg-teal-600 text-white rounded-xl text-xs font-bold"
                  >
                    {isSearching ? 'Searching...' : 'Search'}
                  </button>
                </form>

                {searchResults.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {searchResults.map((res, idx) => (
                      <div key={idx} className="p-2.5 bg-teal-50/50 rounded-xl text-xs space-y-1">
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-teal-800 hover:underline block"
                        >
                          {res.title}
                        </a>
                        <p className="text-ink-600 text-[11px] line-clamp-2">{res.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Session Summarisation */}
              <div className="p-6 bg-white border border-teal-100 rounded-3xl space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-sm font-bold text-ink-900">Session AI Revision Bullets</h3>
                </div>
                <button
                  type="button"
                  onClick={handleSummarise}
                  disabled={isSummarising}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {isSummarising ? 'Summarising...' : 'Generate 5-Point Session Summary'}
                </button>

                {sessionSummary && (
                  <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-xl text-xs text-indigo-950 whitespace-pre-wrap">
                    {sessionSummary}
                  </div>
                )}
              </div>
            </div>

            {/* Parent Notification */}
            <div className="p-6 bg-white border border-teal-100 rounded-3xl space-y-3">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-teal-600" />
                <h3 className="text-sm font-bold text-ink-900">Send Progress to Parent</h3>
              </div>
              <form onSubmit={handleNotifyParent} className="flex gap-2">
                <input
                  type="email"
                  value={parentEmail}
                  onChange={(e) => setParentEmail(e.target.value)}
                  placeholder="Enter parent email address..."
                  className="flex-1 px-4 py-2 bg-inclusia-bg border border-teal-200 rounded-xl text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold"
                >
                  Send Update
                </button>
              </form>
              {notifyStatus && <p className="text-xs text-teal-700 font-medium">{notifyStatus}</p>}
            </div>
          </div>
        )}

        {/* Announcements Tab */}
        {activeTab === 'announcements' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-ink-900">Classroom High-Contrast Announcements</h2>
            {announcements.length === 0 ? (
              <p className="text-xs text-ink-500">No announcements found.</p>
            ) : (
              announcements.map((ann) => (
                <div key={ann.id} className="p-5 bg-white border border-teal-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-ink-900 text-base">{ann.title}</h3>
                    <span className="text-xs font-mono text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                      {ann.author_name}
                    </span>
                  </div>
                  <p className="text-sm text-ink-700">{ann.message}</p>
                  {ann.isl_gloss && (
                    <div className="p-3 bg-teal-50 rounded-xl text-xs font-mono text-teal-900 border border-teal-200">
                      ISL Gloss: {ann.isl_gloss}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Lessons Tab */}
        {activeTab === 'lessons' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-ink-900">Curriculum Visual Lessons</h2>
            {isLoading && <p className="text-xs text-teal-700 italic">Loading curriculum lessons and adaptations...</p>}
            {apiError && (
              <p className="text-xs text-rose-600 font-mono bg-rose-50 p-3 rounded-lg border border-rose-200">
                {apiError}
              </p>
            )}
            {selectedLesson && (
              <div className="p-4 bg-teal-50 border border-teal-300 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-800">Active Visual Lesson</span>
                  <span className="text-xs text-teal-700 font-mono">{selectedLesson.subject}</span>
                </div>
                <h3 className="text-base font-bold text-ink-900">{selectedLesson.title}</h3>
                {selectedLesson.isl_gloss && (
                  <p className="text-xs font-mono bg-white p-2 rounded border border-teal-200 text-teal-900">
                    ISL Gloss: {selectedLesson.isl_gloss}
                  </p>
                )}
              </div>
            )}
            {lessons.length === 0 ? (
              <p className="text-xs text-ink-500">No lessons loaded.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {lessons.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="p-5 bg-white border border-teal-100 rounded-2xl space-y-3 hover:border-teal-400 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-ink-900 text-sm">{lesson.title}</h3>
                      <span className="text-xs font-mono text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                        {lesson.subject}
                      </span>
                    </div>
                    <p className="text-xs text-ink-600 line-clamp-2">{lesson.content}</p>
                    <button
                      type="button"
                      onClick={() => handleSelectLesson(lesson.id)}
                      className="text-xs font-bold text-teal-700 hover:text-teal-900 flex items-center gap-1"
                    >
                      <span>Load into ISL Sign Player</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Classroom Feed */}
      <div className="max-w-4xl mx-auto px-6 pb-8">
        <ClassroomFeed mode="deaf" />
      </div>

      {/* Footer */}
      <footer className="border-t border-teal-100 bg-white py-4 px-6 text-center text-xs text-ink-500">
        <p>Inclusia Deaf Visual Classroom — 100% Visual ISL representation, zero audio dependency.</p>
      </footer>
    </div>
  );
};

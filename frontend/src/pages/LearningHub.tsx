import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, CheckCircle, ChevronRight, Headphones, House, Search, Sparkles, Volume2, X } from 'lucide-react';
import { SUBJECTS, TOPICS, subjectFor, type SubjectId, type Topic } from '@/data/curriculum';
import { getLessons } from '@/services/api';
import type { Lesson } from '@/types/api';
import { tts } from '@/utils/tts';
import { processSentenceToISL } from '@/utils/islEngine';
import { SkipLink } from '@/components/SkipLink';
import './LearningHub.css';

type Mode = 'blind' | 'deaf' | 'universal';
type Saved = Record<string, { score: number; total: number; completedAt: string }>;
const PROGRESS_KEY = 'inclusia_learning_progress_v1';
function readProgress(): Saved {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Saved : {};
  } catch { return {}; }
}
function saveProgress(progress: Saved) {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* still works in memory */ }
}
function teacherTopic(l: Lesson): Topic {
  return { id: 'teacher-' + l.id, title: l.title, subject: subjectFor(l.subject)?.id || 'computing', level: l.grade_level,
    minutes: Math.max(1, Math.ceil(l.content.split(/\s+/).length / 130)),
    description: l.summary || 'A lesson published by your teacher.',
    sections: [{ heading: 'Lesson content', text: l.content }], vocabulary: [], questions: [] };
}

export function LearningHub() {
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('mode') === 'blind' ? 'blind' : params.get('mode') === 'deaf' ? 'deaf' : 'universal';
  const [subject, setSubject] = useState<SubjectId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [progress, setProgress] = useState<Saved>(readProgress);
  const [published, setPublished] = useState<Lesson[]>([]);
  const [serverState, setServerState] = useState<'loading' | 'ready' | 'offline'>('loading');
  const [selected, setSelected] = useState<Topic | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [large, setLarge] = useState(mode === 'blind');
  const [contrast, setContrast] = useState(mode === 'blind');
  const [rate, setRate] = useState(0.95);
  const [speechStatus, setSpeechStatus] = useState('');
  const [showISL, setShowISL] = useState(false);
  const [frameIndex, setFrameIndex] = useState(0);
  const [brokenImage,setBrokenImage] = useState(false);
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLHeadingElement>(null);
  const loadPublished = () => {
    setServerState('loading');
    getLessons({ limit: 100 }).then(data => {setPublished(data.filter(l => l.is_published)); setServerState('ready');}).catch(() => setServerState('offline'));
  };
  useEffect(loadPublished, []);
  useEffect(() => () => tts.stop(), []);
  useEffect(() => { if (selected) headingRef.current?.focus(); }, [selected]);
  const filtered = TOPICS.filter(t => (subject === 'all' || t.subject === subject) && (!onlyIncomplete || !progress[t.id]) &&
    (`${t.title} ${t.description} ${SUBJECTS.find(s=>s.id===t.subject)?.name}`).toLowerCase().includes(query.trim().toLowerCase()));
  const filteredPublished = published.filter(l => (subject === 'all' || subjectFor(l.subject)?.id === subject) &&
    (!onlyIncomplete || !progress['teacher-' + l.id]) && (`${l.title} ${l.subject} ${l.summary || ''}`).toLowerCase().includes(query.trim().toLowerCase()));
  const finished = TOPICS.filter(t => !!progress[t.id]).length;
  const points = TOPICS.reduce((n,t) => n + (progress[t.id]?.score || 0),0);
  const activeSubject = SUBJECTS.find(s => s.id === selected?.subject);
  const score = selected?.questions.reduce((n,q,i) => n + Number(answers[i] === q.answer),0) || 0;
  const signPreview = useMemo(() => selected && showISL ? processSentenceToISL((selected.vocabulary[0] || selected.title).slice(0,100)) : null, [selected,showISL]);
  const signFrame = signPreview?.frames[frameIndex];
  useEffect(()=>{setFrameIndex(0);setBrokenImage(false);},[signPreview]);
  function open(t: Topic) {
    tts.stop();
    setSelected(t); setAnswers({}); setSubmitted(false); setShowISL(false); setSpeechStatus('');
  }
  function close() {
    tts.stop(); setSelected(null); setSpeechStatus('');
    requestAnimationFrame(() => listRef.current?.focus());
  }
  function speak(text: string) {
    tts.unlockAudio();
    if (!tts.speak(text, { rate, onEnd: () => setSpeechStatus('Narration finished.'), onError: () => setSpeechStatus('Narration unavailable. Try your device screen reader.') }))
      setSpeechStatus('Narration unavailable or voice guidance is disabled. Use your screen reader.');
    else setSpeechStatus('Narration playing.');
  }
  function finish() {
    if (!selected || selected.questions.some((_,i) => answers[i] === undefined)) return;
    const previous = progress[selected.id];
    const next = { ...progress, [selected.id]: {score: Math.max(previous?.score || 0,score), total: selected.questions.length, completedAt: new Date().toISOString()} };
    setProgress(next); saveProgress(next); setSubmitted(true);
    if (mode === 'blind') speak(selected.questions.length ? `Quiz complete. You got ${score} out of ${selected.questions.length}. Review the explanations below.` : 'Lesson marked complete.');
  }
  function chooseSubject(value: SubjectId | 'all') {
    setSubject(value);
    requestAnimationFrame(()=>listRef.current?.focus());
  }
  function setMode(value: Mode) {
    tts.stop(); setParams({mode:value}); setContrast(value === 'blind'); setLarge(value === 'blind'); setSpeechStatus('');
  }
  return <div className={`learn-shell ${contrast ? 'learn-dark' : ''} ${large ? 'learn-large' : ''}`}>
    <SkipLink targetId="learning-main" />
    <header className="learn-topbar">
      <Link className="learn-brand" to="/"><span className="learn-logo">IN</span><span>Inclusia <small>Learning hub</small></span></Link>
      <div className="learn-toplinks">
        <Link aria-label="Classroom home" to={mode === 'universal' ? '/' : '/' + mode}><House size={18} aria-hidden="true" /> <span>Classroom home</span></Link>
        <Link to="/teacher">Teacher portal</Link>
      </div>
    </header>
    <main id="learning-main" className="learn-main">
      <div className="learn-toolbar">
        <label>Learning mode <select value={mode} onChange={e=>setMode(e.target.value as Mode)}><option value="universal">All learners</option><option value="blind">Audio & screen reader</option><option value="deaf">Visual & captioned</option></select></label>
        <label className="learn-check"><input type="checkbox" checked={contrast} onChange={e=>setContrast(e.target.checked)} /> High contrast</label>
        <label className="learn-check"><input type="checkbox" checked={large} onChange={e=>setLarge(e.target.checked)} /> Large text</label>
        <label>Narration speed <select value={rate} onChange={e=>setRate(Number(e.target.value))}><option value={0.75}>Slower</option><option value={0.95}>Normal</option><option value={1.2}>Faster</option></select></label>
      </div>
      {selected ? <article className="learn-reader">
        <button className="learn-secondary" onClick={close}>← All lessons</button>
        <p className="learn-kicker">{selected.id.startsWith('teacher-') ? 'Teacher lesson' : activeSubject?.name} · {selected.level} · {selected.minutes} min</p>
        <h1 tabIndex={-1} ref={headingRef}>{selected.title}</h1><p className="learn-lede">{selected.description}</p>
        <div className="learn-actions"><button className="learn-primary" onClick={()=>speak([selected.title,...selected.sections.map(s=>s.heading+'. '+s.text)].join('. '))}><Volume2 size={18}/> Listen to lesson</button><button className="learn-secondary" onClick={()=>{tts.stop();setSpeechStatus('Narration stopped.');}}>Stop narration</button>
          {mode !== 'blind' && <button className="learn-secondary" aria-expanded={showISL} onClick={()=>setShowISL(v=>!v)}>{showISL?'Hide':'Show'} ISL vocabulary preview</button>}
        </div><p role="status" className="learn-muted">{speechStatus}</p>
        {showISL && <section className="learn-note"><strong>Vocabulary gloss preview</strong><p>{signPreview?.gloss || 'No vocabulary preview available.'}</p>
          {signFrame && <div className="learn-sign-preview">
            {!brokenImage ? <img src={signFrame.url} alt={`${signFrame.type==='letter'?'Fingerspelling letter':'Dictionary sign'} ${signFrame.label}`} onError={()=>setBrokenImage(true)} /> : <p>Gesture image unavailable; use the gloss above.</p>}
            <div><strong>{signFrame.label}</strong><p className="learn-muted">Frame {frameIndex+1} of {signPreview!.frames.length}</p><div className="learn-actions"><button className="learn-secondary" disabled={frameIndex===0} onClick={()=>{setBrokenImage(false);setFrameIndex(i=>i-1);}}>Previous</button><button className="learn-secondary" disabled={frameIndex===signPreview!.frames.length-1} onClick={()=>{setBrokenImage(false);setFrameIndex(i=>i+1);}}>Next</button></div></div>
          </div>}<small>Automatically generated vocabulary gloss; not a complete or verified sign-language translation. Use the written lesson for meaning.</small></section>}
        {selected.sections.map((s,i)=><section className="learn-section" key={i}><span className="learn-section-num" aria-hidden="true">{i+1}</span><div><h2>{s.heading}</h2><p style={{whiteSpace:'pre-wrap'}}>{s.text}</p><button className="learn-textbutton" onClick={()=>speak(s.heading+'. '+s.text)}>Listen to section</button></div></section>)}
        {!!selected.vocabulary.length && <section className="learn-note"><h2>Key vocabulary</h2><div className="learn-chips">{selected.vocabulary.map(word=><span key={word}>{word}</span>)}</div></section>}
        <section className="learn-quiz"><h2>{selected.questions.length ? 'Check your understanding' : 'Lesson complete?'}</h2>
          {selected.questions.length ? <p className="learn-muted">Choose one answer for each question, then check your results. You can retry as often as you like.</p> : <p>Mark this lesson complete to record it on this device.</p>}
          {selected.questions.map((q,i)=><fieldset key={i} disabled={submitted}><legend>{i+1}. {q.prompt}</legend>
            <div className="learn-options">{q.options.map((option,j)=><label key={j} className={`learn-option ${answers[i]===j?'chosen':''}`}><input type="radio" name={`question-${i}`} checked={answers[i]===j} onChange={()=>setAnswers(a=>({...a,[i]:j}))}/>{option}</label>)}</div>
            {submitted && <p className="learn-feedback"><strong>{answers[i]===q.answer?'Correct!':'Correct answer: '+q.options[q.answer]+'.'}</strong> {q.explanation}</p>}
          </fieldset>)}
          {!submitted ? <button className="learn-primary" disabled={selected.questions.some((_,i)=>answers[i]===undefined)} onClick={finish}>{selected.questions.length?'Check answers':'Mark complete'}</button> :
            <div className="learn-result" role="status"><CheckCircle size={28}/><div><strong>{selected.questions.length ? `${score} / ${selected.questions.length} correct` : 'Lesson completed'}</strong><p>Progress saved on this device. {selected.questions.length && score < selected.questions.length ? 'Keep practising!' : 'Great work!'}</p></div><button className="learn-secondary" onClick={()=>{setAnswers({});setSubmitted(false);}}>{selected.questions.length?'Try again':'Review'}</button><button className="learn-primary" onClick={close}>Explore more</button></div>}
        </section>
      </article> : <>
        <section className="learn-hero">
          <div><p className="learn-kicker">Your learning journey</p><h1>Learn without limits.</h1><p>Explore six subjects at your own pace. Read, listen, practise, and celebrate every step.</p><button className="learn-primary" onClick={()=>{const next=TOPICS.find(t=>!progress[t.id]); if(next)open(next);else open(TOPICS[0]);}}><BookOpen size={20}/>{finished?'Continue learning':'Start learning'}<ChevronRight size={18}/></button></div>
          <div className="learn-hero-progress"><span className="learn-hero-icon"><Sparkles size={26}/></span><strong>{finished} of {TOPICS.length} lessons</strong><span>Curriculum completed</span><progress max={TOPICS.length} value={finished} aria-label="Curriculum completed"/><span>{points} practice points earned</span><small>Progress is stored on this device.</small></div>
        </section>
        <section aria-labelledby="subjects-heading"><div className="learn-section-head"><div><h2 id="subjects-heading">Choose a subject</h2><p className="learn-muted">Two guided topics in each subject, with no sign-in required.</p></div><button className="learn-textbutton" onClick={()=>chooseSubject('all')} aria-pressed={subject==='all'}>All subjects</button></div>
          <div className="learn-subject-grid">{SUBJECTS.map(s=>{const topics=TOPICS.filter(t=>t.subject===s.id);const done=topics.filter(t=>progress[t.id]).length;return <button key={s.id} className={`learn-subject ${subject===s.id?'active':''}`} aria-pressed={subject===s.id} onClick={()=>chooseSubject(s.id)}><span className="learn-subject-icon" style={{background:s.color}} aria-hidden="true">{s.symbol}</span><strong>{s.name}</strong><span>{s.description}</span><span className="learn-subject-meta">{done}/{topics.length} complete <ChevronRight size={17}/></span><progress max={topics.length} value={done} aria-label={s.name+' progress'}/></button>})}</div>
        </section>
        <section aria-labelledby="lesson-list-heading"><div className="learn-section-head"><div><h2 id="lesson-list-heading" tabIndex={-1} ref={listRef}>{subject==='all'?'All curriculum lessons':SUBJECTS.find(s=>s.id===subject)?.name+' lessons'}</h2><p className="learn-muted">{filtered.length} lesson{filtered.length===1?'':'s'} available</p></div><label className="learn-check"><input type="checkbox" checked={onlyIncomplete} onChange={e=>setOnlyIncomplete(e.target.checked)}/> Incomplete only</label></div>
          <label className="learn-search"><Search size={20} aria-hidden="true"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search topics or subjects" aria-label="Search topics or subjects"/>{query&&<button onClick={()=>setQuery('')} aria-label="Clear search"><X size={19}/></button>}</label>
          <div className="learn-lessons">{filtered.map(t=><button className="learn-lesson" key={t.id} onClick={()=>open(t)}><span className="learn-lesson-icon">{progress[t.id]?<CheckCircle size={24}/>:<BookOpen size={24}/>}</span><span className="learn-lesson-content"><strong>{t.title}</strong><span>{t.description}</span><small>{SUBJECTS.find(s=>s.id===t.subject)?.name} · {t.minutes} min · {t.level}</small></span><span className="learn-lesson-end">{progress[t.id]?'Review':'Start'} <ChevronRight size={18}/></span></button>)}</div>
          {!filtered.length && <p className="learn-note">No matching lessons. Try another subject or search term.</p>}
        </section>
        <section aria-labelledby="published-heading" className="learn-published"><div className="learn-section-head"><div><h2 id="published-heading">Teacher-published lessons</h2><p className="learn-muted">Additional curriculum shared by teachers.</p></div><button className="learn-secondary" onClick={loadPublished} disabled={serverState==='loading'}>Refresh</button></div><p role="status" className="learn-muted">{serverState==='loading'?'Checking classroom server…':serverState==='offline'?'Classroom server unavailable. The built-in curriculum above still works.':filteredPublished.length?'':'No published lessons match your selection.'}</p>
          <div className="learn-lessons">{filteredPublished.map(l=><button className="learn-lesson" key={l.id} onClick={()=>open(teacherTopic(l))}><span className="learn-lesson-icon"><BookOpen size={22}/></span><span className="learn-lesson-content"><strong>{l.title}</strong><span>{l.summary || l.subject}</span><small>{l.subject} · {l.grade_level}</small></span><ChevronRight size={20}/></button>)}</div>
        </section>
      </>}
      <footer className="learn-footer"><Headphones size={18} aria-hidden="true"/> Keyboard and screen-reader friendly · No audio required for quizzes · Built-in curriculum works without a classroom server</footer>
    </main>
  </div>;
}

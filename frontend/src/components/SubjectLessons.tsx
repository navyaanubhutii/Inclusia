import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Eye, Volume2, VolumeX } from 'lucide-react';
import { SUBJECTS, TOPICS, subjectFor, type Question } from '@/data/curriculum';
import type { Lesson } from '@/types/api';
import { tts } from '@/utils/tts';
import { AUTH_SESSION_EVENT, CLASSROOM_EVENT } from '@/services/apiConfig';
import { currentProgressScope, sameScope, readProgress, saveCompletion, enqueueProgress, refreshProgress, flushProgress, hasPending, PROGRESS_EVENT } from '@/services/learningProgress';

type StudyLesson = { id: string; subject: string; title: string; sections: {heading:string;text:string}[]; questions: Question[] };
type Props = {
  mode: 'blind' | 'deaf';
  lessons: Lesson[];
  onSpeak?: (text:string,priority?:'normal'|'high'|'queue')=>void;
  onStop?: ()=>void;
  onSignPreview?: (text:string)=>void;
  onStudyText?: (text:string)=>void;
};
export function SubjectLessons({mode, lessons, onSpeak, onStop, onSignPreview, onStudyText}: Props) {
  const blind = mode==='blind';
  const [subject,setSubject] = useState<string|null>(null);
  const [active,setActive] = useState<StudyLesson|null>(null);
  const [section,setSection] = useState(0);
  const [transcript,setTranscript] = useState(false);
  const [stage,setStage] = useState<'read'|'quiz'|'done'>('read');
  const [question,setQuestion] = useState(0);
  const [answer,setAnswer] = useState<number|null>(null);
  const [score,setScore] = useState(0);
  const [scope,setScope] = useState(currentProgressScope);
  const [progress,setProgress] = useState(()=>readProgress(currentProgressScope()));
  const [pending,setPending] = useState(()=>{const s=currentProgressScope();return !!s&&hasPending(s);});
  const scopeRef=useRef(scope);
  const answersRef=useRef<number[]>([]);
  const seenRef=useRef(1);
  const [feedback,setFeedback] = useState('');
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const focusHeading = () => requestAnimationFrame(()=>stageHeading.current?.focus());

  const library = useMemo<StudyLesson[]>(()=>[
    ...TOPICS.map(t=>({id:t.id,subject:t.subject,title:t.title,sections:t.sections,questions:t.questions})),
    ...lessons.filter(l=>l.is_published).map(l=>{
      const summary = blind ? l.blind_adaptation?.audio_summary || l.summary : l.deaf_adaptation?.visual_transcript || l.summary;
      const text = l.content.trim();
      const chunks = text.split(/\n\s*\n/).filter(Boolean);
      const sections = [
        ...(summary?.trim() && summary.trim()!==text ? [{heading:'Summary',text:summary.trim()}]:[]),
        ...chunks.map((chunk,i)=>({heading:chunks.length>1?'Part '+(i+1):'Lesson',text:chunk})),
        ...(blind&&l.blind_adaptation?.screenreader_description?.trim()?[{heading:'Diagram description',text:l.blind_adaptation.screenreader_description}]:[]),
      ];
      return {id:'teacher-'+l.id,subject:subjectFor(l.subject)?.id || l.subject.trim().toLowerCase(),title:l.title,sections:sections.length?sections:[{heading:'Lesson',text:l.summary||'No lesson text available.'}],questions:[]};
    })
  ],[lessons,blind]);
  const subjects = useMemo(()=>{
    const common: {id:string;name:string}[]=SUBJECTS.map(s=>({id:s.id,name:s.name}));
    const extra = lessons.filter(l=>l.is_published && !subjectFor(l.subject)).map(l=>({id:l.subject.trim().toLowerCase(),name:l.subject.trim()})).filter(s=>s.id);
    extra.forEach(s=>{if(!common.some(c=>c.id===s.id))common.push(s);});
    return common;
  },[lessons]);
  const topics=library.filter(t=>t.subject===subject);
  const subjectName=subjects.find(s=>s.id===subject)?.name || 'Subjects';
  const part=active?.sections[section];
  const quiz=active?.questions[question];
  const speak=(text:string)=>{if(blind){tts.unlockAudio();onSpeak?.(text,'high');}};
  const stop=()=>{if(blind)onStop?.();};
  const btn = blind
    ? 'px-4 py-3 rounded-lg bg-ink-800 border border-ink-600 text-white hover:bg-indigo-800 font-bold text-sm min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50'
    : 'px-4 py-3 rounded-lg bg-white border border-teal-200 text-teal-900 hover:bg-teal-50 font-bold text-sm min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50';
  const primary=blind
    ? 'px-4 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm min-h-[44px] flex items-center justify-center gap-2'
    : 'px-4 py-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm min-h-[44px] flex items-center justify-center gap-2';
  const muted=blind?'text-ink-300':'text-ink-600';

  useEffect(()=>()=>{if(blind)tts.stop();},[blind]);
  useEffect(()=>{
    const sync=()=>{
      const next=currentProgressScope();
      if(!sameScope(next,scopeRef.current)){
        scopeRef.current=next;setScope(next);setActive(null);setSubject(null);setStage('read');setFeedback('');
        answersRef.current=[];seenRef.current=1;
      }
      setProgress(readProgress(next));setPending(!!next&&hasPending(next));
    };
    const retry=()=>{sync();const s=currentProgressScope();if(s){void flushProgress(s);void refreshProgress(s);}};
    for(const event of [AUTH_SESSION_EVENT,CLASSROOM_EVENT,'storage','online','focus'])window.addEventListener(event,retry);
    window.addEventListener(PROGRESS_EVENT,sync);
    retry();const timer=window.setInterval(()=>{const s=currentProgressScope();if(s)void flushProgress(s);},20000);
    return ()=>{for(const event of [AUTH_SESSION_EVENT,CLASSROOM_EVENT,'storage','online','focus'])window.removeEventListener(event,retry);window.removeEventListener(PROGRESS_EVENT,sync);window.clearInterval(timer);};
  },[]);
  function track(lesson:StudyLesson,seen:number,answers:number[]=[]){
    if(!sameScope(scopeRef.current,currentProgressScope()))return;
    enqueueProgress(scopeRef.current,{lesson_key:lesson.id,accessibility_mode:mode,sections_seen:seen,answers:[...answers]});
  }
  function chooseSubject(id:string) {
    const name=subjects.find(s=>s.id===id)?.name||id;
    const items=library.filter(t=>t.subject===id);
    setSubject(id);setActive(null);setStage('read');setFeedback('');
    focusHeading();
    speak(name+'. Choose a lesson. '+items.map((t,i)=>`${i+1}. ${t.title}`).join('. '));
  }
  function backToSubjects(){
    stop();setSubject(null);setActive(null);setFeedback('');setStage('read');focusHeading();
    speak('Choose a subject. '+subjects.map((s,i)=>`${i+1}. ${s.name}`).join('. '));
  }
  function openLesson(lesson:StudyLesson){
    answersRef.current=[];seenRef.current=1;track(lesson,1);
    setActive(lesson);setSection(0);setTranscript(!blind);setStage('read');setFeedback('');setQuestion(0);setAnswer(null);setScore(0);focusHeading();
    onStudyText?.(lesson.sections[0].text);
    speak(lesson.title+'. '+lesson.sections[0].heading+'. '+lesson.sections[0].text);
  }
  function backToTopics(){
    stop(); setActive(null);setStage('read');setFeedback('');focusHeading();
    speak(subjectName+'. Choose a lesson.');
  }
  function movePart(delta:number){
    if(!active)return;
    const next=section+delta;
    if(next<0||next>=active.sections.length)return;
    setSection(next);seenRef.current=Math.max(seenRef.current,next+1);track(active,seenRef.current);
    onStudyText?.(active.sections[next].text);
    speak(`Part ${next+1} of ${active.sections.length}. ${active.sections[next].heading}. ${active.sections[next].text}`);
  }
  function readQuestion(q:Question,index:number){
    speak(`Question ${index+1}. ${q.prompt}. ${q.options.map((option,i)=>`Option ${i+1}: ${option}`).join('. ')}. Choose your answer.`);
  }
  function startQuiz(){
    if(!active)return;
    answersRef.current=[];
    setStage('quiz');setQuestion(0);setScore(0);setAnswer(null);setFeedback('');focusHeading();
    readQuestion(active.questions[0],0);
  }
  function chooseAnswer(index:number){
    if(!quiz||!active||answer!==null||answersRef.current.length>question)return;
    answersRef.current.push(index);track(active,active.sections.length,answersRef.current);
    const correct=index===quiz.answer;
    setAnswer(index);setScore(s=>s+Number(correct));
    const result=(correct?'Correct. ':'Correct answer: '+quiz.options[quiz.answer]+'. ')+quiz.explanation;
    setFeedback(result);speak(result);
    // Answer remains focused; the next action follows the options in tab order.
    requestAnimationFrame(()=>sectionRef.current?.querySelector<HTMLButtonElement>('[data-next-question]')?.focus());
  }
  function complete(finalScore:number){
    if(!active)return;
    if(!sameScope(scopeRef.current,currentProgressScope()))return;
    setProgress(saveCompletion(scopeRef.current,active.id,finalScore,active.questions.length));
    track(active,active.sections.length,answersRef.current);
    setStage('done');setFeedback('');focusHeading();
    speak((active.questions.length?`Quiz complete. ${finalScore} out of ${active.questions.length}.`:'Lesson complete.')+(scopeRef.current?' Progress saved. Sharing with your teacher.':' Progress saved on this device. Sign in before studying to share progress.'));
  }
  function nextQuestion(){
    if(!active||answer===null)return;
    if(question===active.questions.length-1){complete(score);return;}
    const next=question+1;
    setQuestion(next);setAnswer(null);setFeedback('');focusHeading();readQuestion(active.questions[next],next);
  }
  function onKeyDown(e:React.KeyboardEvent){
    if(!blind || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat)return;
    const number=Number(e.key);
    if(!Number.isInteger(number)||number<1)return;
    if(!subject && number<=subjects.length){e.preventDefault();chooseSubject(subjects[number-1].id);}
    else if(subject && !active && number<=topics.length){e.preventDefault();openLesson(topics[number-1]);}
    else if(stage==='quiz' && quiz && number<=quiz.options.length && answer===null){e.preventDefault();chooseAnswer(number-1);}
  }
  function onFocus(e:React.FocusEvent<HTMLElement>){
    // Speak focused controls for audio-only navigation. Actions give their own announcements.
    if(blind && e.target===sectionRef.current){
      if(!subject) hearMenu();
      else if(!active) speak(subjectName+'. Choose a lesson. '+topics.map((t,i)=>`${i+1}. ${t.title}`).join('. '));
      else if(stage==='quiz'&&quiz) readQuestion(quiz,question);
      else if(stage==='read'&&part) speak(part.heading+'. '+part.text);
      else speak('Lesson complete.');
    }
    if(blind && e.target instanceof HTMLButtonElement && !e.target.hasAttribute('data-next-question')){
      const label=e.target.getAttribute('aria-label') || e.target.textContent?.trim();
      if(label) tts.speak(label,{priority:'normal'});
    }
  }
  const hearMenu = ()=>speak('Choose a subject. '+subjects.map((s,i)=>i<9?`Press ${i+1} for ${s.name}`:s.name).join('. ')+'. Or use Tab and Enter.');
  return <section ref={sectionRef} id="lessons-section" aria-labelledby="lessons-heading" tabIndex={-1}
      className={`rounded-2xl border p-5 space-y-4 ${blind?'bg-ink-900 border-ink-700 text-white':'bg-white border-teal-200 text-ink-900'}`}
      onKeyDown={onKeyDown} onFocusCapture={onFocus}>
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <h2 id="lessons-heading" className="text-lg font-bold flex items-center gap-2"><BookOpen aria-hidden="true" className={`w-5 h-5 ${blind?'text-indigo-400':'text-teal-700'}`}/> Subjects</h2>
      {blind && <div className="flex gap-2 flex-wrap">
        <button type="button" className={btn} onClick={()=>{stop();document.getElementById('blind-menu-subjects')?.focus();}}><ArrowLeft aria-hidden="true" className="w-4 h-4"/> Main menu</button>
        <button type="button" className={btn} onClick={()=>!subject?hearMenu():!active?speak(subjectName+'. '+topics.map(t=>t.title).join('. ')):stage==='quiz'&&quiz?readQuestion(quiz,question):stage==='read'&&part?speak(part.heading+'. '+part.text):speak('Lesson complete.')} aria-label="Listen to current menu or lesson"><Volume2 aria-hidden="true" className="w-4 h-4"/> Listen</button>
        <button type="button" className={btn} onClick={stop} aria-label="Stop lesson narration"><VolumeX aria-hidden="true" className="w-4 h-4"/> Stop</button>
      </div>}
    </div>
    {!subject ? <>
      <h3 ref={stageHeading} tabIndex={-1} className="text-base font-bold">Choose a subject</h3>
      {!scope && <button type="button" className={btn} onClick={()=>document.getElementById('classroom-feed')?.focus()}>Sign in to share progress</button>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {subjects.map((s,i)=><button type="button" key={s.id} className={btn} aria-label={blind&&i<9?`${s.name}, shortcut ${i+1}`:s.name} onClick={()=>chooseSubject(s.id)}>{blind&&i<9&&<span aria-hidden="true">{i+1}.</span>}{s.name}</button>)}
      </div>
      {blind && <p className="sr-only">Tab and Enter or keys 1 to {Math.min(9,subjects.length)} select a subject. The menu is read aloud when you press Listen.</p>}
    </> : !active ? <>
      <button type="button" className={btn} onClick={backToSubjects}><ArrowLeft aria-hidden="true" className="w-4 h-4"/> Subjects</button>
      <h3 ref={stageHeading} tabIndex={-1} className="text-base font-bold">{subjectName}</h3>
      <div className="grid gap-2">
        {topics.map((t,i)=><button type="button" key={t.id} className={btn+' justify-between'} onClick={()=>openLesson(t)} aria-label={`${t.title}${progress[t.id]?', completed':''}${blind&&i<9?', shortcut '+(i+1):''}`}>
          <span>{blind&&i<9&&<span aria-hidden="true">{i+1}. </span>}{t.title}{progress[t.id]?' ✓':''}</span><ChevronRight aria-hidden="true" className="w-4 h-4 shrink-0"/>
        </button>)}
        {!topics.length&&<p className={muted}>No lessons yet.</p>}
      </div>
    </> : <>
      <button type="button" className={btn} onClick={backToTopics}><ArrowLeft aria-hidden="true" className="w-4 h-4"/> {subjectName}</button>
      <h3 ref={stageHeading} tabIndex={-1} className="text-base font-bold">{stage==='quiz'&&quiz?`Question ${question+1} of ${active.questions.length}`:stage==='done'?'Lesson complete':active.title}</h3>
      {stage==='read' && part && <>
        <div className={`flex items-center justify-between gap-2 text-sm ${muted}`}><span>{part.heading}</span><span>{section+1}/{active.sections.length}</span></div>
        <p className={blind&&!transcript?'sr-only':`text-sm leading-relaxed whitespace-pre-wrap ${blind?'text-ink-200':'text-ink-800'}`}>{part.text}</p>
        {blind && <button type="button" className={btn} aria-expanded={transcript} onClick={()=>setTranscript(v=>!v)}>{transcript?'Hide':'Show'} transcript</button>}
        {!blind && onSignPreview && <button type="button" className={btn} onClick={()=>onSignPreview(part.text.split(/[.!?]\s/)[0].slice(0,180))}><Eye aria-hidden="true" className="w-4 h-4"/> Open vocabulary in ISL player</button>}
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className={btn} disabled={section===0} onClick={()=>movePart(-1)}><ChevronLeft aria-hidden="true" className="w-4 h-4"/> Previous</button>
          {section<active.sections.length-1
            ? <button type="button" className={primary} onClick={()=>movePart(1)}>Next <ChevronRight aria-hidden="true" className="w-4 h-4"/></button>
            : <button type="button" className={primary} onClick={()=>active.questions.length?startQuiz():complete(0)}>{active.questions.length?'Start quiz':'Mark complete'}</button>}
        </div>
      </>}
      {stage==='quiz' && quiz && <>
        <p className="text-base font-semibold">{quiz.prompt}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {quiz.options.map((option,i)=><button key={i} type="button" className={btn+(answer!==null&&i===quiz.answer?' ring-2 ring-emerald-500':'')} aria-pressed={answer===i} aria-disabled={answer!==null} onClick={()=>chooseAnswer(i)} aria-label={`Option ${i+1}: ${option}`}>{i+1}. {option}</button>)}
        </div>
        {feedback&&<><p role="status" className={`text-sm ${muted}`}>{feedback}</p><button data-next-question type="button" className={primary} onClick={nextQuestion}>{question===active.questions.length-1?'Finish quiz':'Next question'}</button></>}
      </>}
      {stage==='done' && <>
        {active.questions.length>0 && <p className="text-lg font-bold" role="status">{score}/{active.questions.length} correct</p>}
        <p className={`text-sm ${muted}`}>{scope?(pending?'Progress saved on this device. Waiting to sync.':'Progress shared with your teacher.'):'Progress saved on this device. Sign in before studying to share progress.'}</p>
        <div className="flex flex-wrap gap-2"><button type="button" className={primary} onClick={backToTopics}>Next lesson</button><button type="button" className={btn} onClick={()=>openLesson(active)}>Replay lesson</button></div>
      </>}
    </>}
  </section>;
}


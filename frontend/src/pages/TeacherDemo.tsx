import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SUBJECTS, TOPICS } from '@/data/curriculum';
import { processSentenceToISL } from '@/utils/islEngine';
import { tts } from '@/utils/tts';
import { SkipLink } from '@/components/SkipLink';
import './TeacherDashboard.css';
import './LearningHub.css';

type DemoLesson = { id: string; title: string; subject: string; grade: string; content: string; published: boolean };
const starter: DemoLesson[] = TOPICS.slice(0,4).map(t=>({id:t.id,title:t.title,subject:SUBJECTS.find(s=>s.id===t.subject)!.name,grade:t.level,content:t.sections.map(s=>s.text).join('\n\n'),published:true}));
const KEY = 'inclusia_teacher_practice_v1';
function initial(): DemoLesson[] {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return Array.isArray(s) ? s : starter; }
  catch { return starter; }
}
const empty = {title:'',subject:'Mathematics',grade:'Class 6',content:''};

export function TeacherDemo() {
  const [lessons,setLessons] = useState<DemoLesson[]>(initial);
  const [form,setForm] = useState(empty);
  const [filter,setFilter] = useState('all');
  const [preview,setPreview] = useState<DemoLesson|null>(null);
  const [message,setMessage] = useState('');
  const [broadcast,setBroadcast] = useState('');
  const [caption,setCaption] = useState('');
  function update(next: DemoLesson[]) {
    setLessons(next);
    try { localStorage.setItem(KEY,JSON.stringify(next)); } catch { /* session-only */ }
  }
  function create(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim()) return;
    update([{...form,title:form.title.trim(),content:form.content.trim(),id:crypto.randomUUID(),published:false},...lessons]);
    setForm(empty);setFilter('all');setMessage('Draft saved in this practice workspace.');
  }
  return <div className="teacher-shell learn-shell">
    <SkipLink targetId="demo-main"/>
    <header className="teacher-top"><Link to="/" className="teacher-brand"><span>IN</span> Inclusia</Link><Link to="/teacher">Real teacher sign-in ↗</Link><Link to="/learn">Learning hub ↗</Link></header>
    <main id="demo-main" className="teacher-main" style={{maxWidth:1120}}>
      <div className="teacher-heading"><div><p className="teacher-kicker">Teacher practice workspace</p><h1>Design an inclusive classroom.</h1><p>Explore how to create, adapt and publish lessons in a private local sandbox.</p></div></div>
      <p className="learn-note"><strong>Practice mode — no live classroom connection.</strong> All records here are sample or locally authored content, stored only in this browser. Publishing and broadcasting here do not send anything to students or to the server.</p>
      <div className="teacher-hero" style={{marginTop:20}}><div><h2>Every student, every subject.</h2><p>Build lessons once, preview both the audio narration and visual vocabulary, then practise publishing them.</p></div><div className="teacher-hero-mark" aria-hidden="true">IN<br/>Aa ∑</div></div>
      <div className="teacher-subject-grid" style={{marginBottom:24}}>{[{label:'Local lessons',value:lessons.length},{label:'Practice published',value:lessons.filter(l=>l.published).length},{label:'Drafts',value:lessons.filter(l=>!l.published).length}].map(s=><div key={s.label} className="teacher-subject-card"><small>{s.label}</small><strong style={{fontSize:30}}>{s.value}</strong></div>)}</div>
      <div className="demo-columns">
        <section className="demo-panel"><h2>Create a lesson</h2><form onSubmit={create} className="demo-form">
          <label>Title<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} maxLength={120}/></label>
          <label>Subject<select value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}>{SUBJECTS.map(s=><option key={s.id}>{s.name}</option>)}</select></label>
          <label>Class / level<input required value={form.grade} onChange={e=>setForm({...form,grade:e.target.value})}/></label>
          <label>Lesson text<textarea required rows={6} value={form.content} onChange={e=>setForm({...form,content:e.target.value})}/></label>
          <button className="learn-primary" type="submit">Save practice draft</button>
        </form></section>
        <section className="demo-panel"><div className="learn-section-head"><h2>Lesson library</h2><label>Subject <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option>{SUBJECTS.map(s=><option key={s.id}>{s.name}</option>)}</select></label></div>
          <p role="status" className="learn-muted">{message}</p>
          {lessons.filter(l=>filter==='all'||l.subject===filter).map(l=><div key={l.id} className="demo-row"><div><strong>{l.title}</strong><small>{l.subject} · {l.grade} · {l.published?'Practice published':'Draft'}</small></div><div className="learn-actions"><button className="learn-secondary" onClick={()=>{setPreview(l);setMessage('Preview opened below.');}}>Preview</button><button className="learn-secondary" onClick={()=>{update(lessons.map(x=>x.id===l.id?{...x,published:!x.published}:x));setMessage(l.published?'Moved to draft.':'Published in practice only.');}}>{l.published?'Unpublish':'Publish'}</button></div></div>)}
          {!lessons.some(l=>filter==='all'||l.subject===filter)&&<p>No lessons for this subject.</p>}
        </section>
      </div>
      {preview && <section className="demo-panel" style={{marginTop:16}}><div className="learn-section-head"><h2>Student preview: {preview.title}</h2><button className="learn-secondary" onClick={()=>{setPreview(null);tts.stop();}}>Close preview</button></div><p style={{whiteSpace:'pre-wrap',lineHeight:1.8}}>{preview.content}</p><div className="learn-actions" style={{margin:'14px 0'}}><button className="learn-primary" onClick={()=>{tts.unlockAudio();tts.speak(preview.content);}}>Listen to audio adaptation</button><button className="learn-secondary" onClick={()=>tts.stop()}>Stop audio</button></div><div className="learn-note"><strong>Automatic ISL gloss preview</strong><p>{processSentenceToISL(preview.title).gloss}</p><small>Heuristic vocabulary aid, not a verified sign-language translation.</small></div></section>}
      <section className="demo-panel" style={{marginTop:16}}><h2>Simulate a live classroom message</h2><p className="learn-muted">Preview the caption and narration that a student could receive. This does not contact a live classroom.</p><form className="demo-form" onSubmit={e=>{e.preventDefault();setCaption(broadcast.trim());setBroadcast('');}}><label>Message<textarea rows={3} required value={broadcast} onChange={e=>setBroadcast(e.target.value)}/></label><button className="learn-primary" disabled={!broadcast.trim()}>Simulate broadcast</button></form>
        {caption&&<div className="learn-note" role="status" style={{marginTop:16}}><strong>Student caption</strong><p>{caption}</p><strong>Gloss preview</strong><p>{processSentenceToISL(caption).gloss}</p><button className="learn-secondary" onClick={()=>{tts.unlockAudio();tts.speak(caption);}}>Listen to simulated message</button></div>}
      </section>
    </main>
  </div>;
}

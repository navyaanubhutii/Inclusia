import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE, AUTH_SESSION_EVENT, getSelectedClassroom, setSelectedClassroom, HttpError } from '@/services/apiConfig';
import { SUBJECTS, SUBJECT_NAMES, TOPICS, subjectFor } from '@/data/curriculum';
import { useWebSocket } from '@/hooks/useWebSocket';
import { processSentenceToISL } from '@/utils/islEngine';
import { SkipLink } from '@/components/SkipLink';
import './TeacherDashboard.css';
import {
  teacherApi,
  DashboardStats,
  LessonSummary,
  LessonCreate,
  Material,
  MaterialCreate,
  Assignment,
  AssignmentCreate,
  StudentProgress,
} from '@/services/teacherApi';
import { authApi, getCurrentUser, User } from '@/services/authApi';

type Tab = 'dashboard' | 'lessons' | 'upload' | 'materials' | 'assignments' | 'progress' | 'announce' | 'parents' | 'classrooms' | 'live';

const CLASSROOM_TABS: Tab[] = ['upload','materials','assignments','announce','live'];

export const TeacherDashboard: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => getCurrentUser());
  const [classroomId, setClassroomId] = useState(() => getSelectedClassroom(getCurrentUser()?.classrooms || []));
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [roomName, setRoomName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [roomBusy, setRoomBusy] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(!!getCurrentUser());
  const [broadcastText, setBroadcastText] = useState('');
  const { isConnected, sendMessage } = useWebSocket('teacher', classroomId);
  const requestId = useRef(0);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>();
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>('dashboard');
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [progress, setProgress] = useState<StudentProgress[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Lesson creation form
  const [lessonForm, setLessonForm] = useState<LessonCreate>({ title: '', subject: '', grade_level: '', content: '', summary: '' });

  // Material text form
  const [matForm, setMatForm] = useState<MaterialCreate>({ title: '', material_type: 'notes', classroom_id: classroomId });

  // File upload form
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadSubject, setUploadSubject] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Assignment form
  const [assignForm, setAssignForm] = useState<AssignmentCreate>({ title: '', instructions: '', subject: '', grade_level: '', classroom_id: classroomId });

  // Announcement form
  const [announceForm, setAnnounceForm] = useState({ title: '', content: '', classroom_id: classroomId, audio_priority: 'normal', visual_alert_type: 'banner', isl_gloss: '' });

  // Feedback form
  const [feedbackForm, setFeedbackForm] = useState<Record<number, { grade: string; feedback: string }>>({});
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);

  // Parent notify form
  const [parentForm, setParentForm] = useState({ student_id: '', message: '' });
  const [parentStatus, setParentStatus] = useState<string | null>(null);

  const flash = (msg: string, isError = false) => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    if (isError) { setError(msg); setSuccess(null); }
    else { setSuccess(msg); setError(null); flashTimer.current = setTimeout(() => setSuccess(null), 6000); }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const resp = await authApi.login(loginEmail.trim(), loginPassword);
      if (resp.user.role !== 'teacher' && resp.user.role !== 'admin') {
        authApi.logout();
        setAuthError('This account does not have teacher access privileges.');
        return;
      }
      setCurrentUser(resp.user);
      const room = getSelectedClassroom(resp.user.classrooms);
      setClassroomId(room);
      setSelectedClassroom(room);
      setLoginPassword('');
      setTab('dashboard');
      flash(`Welcome back, ${resp.user.name}`);
    } catch (e: unknown) {
      setAuthError(e instanceof Error ? e.message : 'Login failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    authApi.logout();
    setCurrentUser(null);
    setClassroomId('');
    setSelectedAssignment(null);
    setLessons([]); setMaterials([]); setAssignments([]); setProgress([]); setStats(null);
    setTab('dashboard');
  };

  useEffect(() => {
    let active = true;
    const sync = () => {
      const user = getCurrentUser();
      setCurrentUser(user);
      setClassroomId(getSelectedClassroom(user?.classrooms || []));
      if (!user) { setSessionChecking(false); setStats(null); setLessons([]); setMaterials([]); setAssignments([]); setProgress([]); setSelectedAssignment(null); setAuthError('Session ended. Sign in again to continue.'); }
    };
    window.addEventListener(AUTH_SESSION_EVENT, sync);
    window.addEventListener('storage', sync);
    if (getCurrentUser()) {
      authApi.getMe().then(user => {
        if (!active) return;
        setCurrentUser(user);
        setClassroomId(getSelectedClassroom(user.classrooms));
      }).catch(e => {
        if (!active) return;
        if (e instanceof HttpError && e.status === 401) setCurrentUser(null);
        else setError(e instanceof Error ? e.message : 'Could not verify session.');
      }).finally(() => { if (active) setSessionChecking(false); });
    }
    return () => { active = false; window.removeEventListener(AUTH_SESSION_EVENT, sync); window.removeEventListener('storage', sync); if (flashTimer.current) clearTimeout(flashTimer.current); };
  }, []);

  const changeRoom = (room: string) => {
    setClassroomId(room); setSelectedClassroom(room);
    setMaterials([]); setAssignments([]); setSelectedAssignment(null);
  };
  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault(); if (roomBusy) return; setRoomBusy(true);
    try {
      const room = await authApi.createClassroom(roomCode.trim().toLowerCase(), roomName.trim());
      const user = await authApi.getMe(); setCurrentUser(user);
      changeRoom(room.id); setRoomName(''); setRoomCode('');
      flash('Classroom created. You can now add materials or enroll students.');
    } catch(e) { flash(e instanceof Error ? e.message : 'Could not create classroom', true); }
    finally { setRoomBusy(false); }
  };
  const enroll = async (e: React.FormEvent) => {
    e.preventDefault(); if (!classroomId || roomBusy) return; setRoomBusy(true);
    try { await authApi.enrollStudent(classroomId,studentEmail.trim()); setStudentEmail(''); flash('Student enrolled in the selected classroom.'); }
    catch(e) { flash(e instanceof Error ? e.message : 'Could not enroll student', true); }
    finally { setRoomBusy(false); }
  };
  const load = useCallback(async (t: Tab) => {
    if (!currentUser || !['teacher','admin'].includes(currentUser.role) || sessionChecking) return;
    const id = ++requestId.current;
    if (CLASSROOM_TABS.includes(t) && !classroomId) { setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      if (t === 'dashboard') { const data = await teacherApi.getDashboard(); if (id === requestId.current) setStats(data); }
      else if (t === 'lessons') { const data = await teacherApi.getLessons(); if (id === requestId.current) setLessons(data); }
      else if (t === 'materials') { const data = await teacherApi.getMaterials(classroomId); if (id === requestId.current) setMaterials(data); }
      else if (t === 'assignments') { const data = await teacherApi.getAssignments(classroomId); if (id === requestId.current) setAssignments(data); }
      else if (t === 'progress') { const data = await teacherApi.getProgress(); if (id === requestId.current) setProgress(data); }
    } catch (e: unknown) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : 'Request failed');
    } finally { if (id === requestId.current) setLoading(false); }
  }, [currentUser, classroomId, sessionChecking]);

  useEffect(() => {
    if (currentUser) void load(tab);
    return () => { requestId.current++; };
  }, [tab, load, currentUser]);

  const subjectMatches = (value?: string | null) => subjectFilter === 'all' || (value && subjectFor(value)?.id === subjectFilter);

  // --- Lesson create ---
  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await teacherApi.createLesson(lessonForm);
      await load('lessons');
      setLessonForm({ title: '', subject: '', grade_level: '', content: '', summary: '' });
      flash('Lesson created. Use Publish when it is ready for students.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Lesson publish/unpublish ---
  const handlePublishLesson = async (id: number, publish: boolean) => {
    try {
      const r = publish ? await teacherApi.publishLesson(id) : await teacherApi.unpublishLesson(id);
      setLessons(prev => prev.map(l => l.id === id ? { ...l, is_published: r.is_published } : l));
      flash(publish ? 'Lesson published.' : 'Lesson unpublished.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- File upload ---
  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classroomId) { flash('Choose a classroom first.', true); return; }
    if (!uploadFile) { flash('Please select a file.', true); return; }
    if (!uploadTitle.trim()) { flash('Please enter a title.', true); return; }
    if (uploadFile.size > 50 * 1024 * 1024) { flash('Choose a file smaller than 50 MB.', true); return; }
    setUploadProgress('Uploading…');
    try {
      const result = await teacherApi.uploadMaterialFile(uploadFile, uploadTitle.trim(), classroomId, uploadDescription || undefined, uploadSubject || undefined);
      flash(result.storage_ok ? `File '${result.title}' uploaded successfully.` : 'Material saved, but file storage was not confirmed. Check the storage configuration.');
      setUploadTitle('');
      setUploadSubject('');
      setUploadDescription('');
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (e: unknown) {
      flash(e instanceof Error ? e.message : 'Upload failed', true);
    } finally {
      setUploadProgress(null);
    }
  };

  // --- Material text submit ---
  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const m = await teacherApi.createMaterial({ ...matForm, classroom_id: classroomId });
      setMaterials(prev => [m, ...prev]);
      setMatForm({ title: '', material_type: 'notes', classroom_id: classroomId });
      flash('Material added.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Material publish/unpublish/delete ---
  const handlePublishMaterial = async (id: number, publish: boolean) => {
    try {
      const r = publish ? await teacherApi.publishMaterial(id) : await teacherApi.unpublishMaterial(id);
      setMaterials(prev => prev.map(m => m.id === id ? { ...m, is_published: r.is_published } : m));
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  const handleDeleteMaterial = async (id: number) => {
    if (!confirm('Delete this material?')) return;
    try {
      await teacherApi.deleteMaterial(id);
      setMaterials(prev => prev.filter(m => m.id !== id));
      flash('Material deleted.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Assignment submit ---
  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const a = await teacherApi.createAssignment({ ...assignForm, classroom_id: classroomId });
      setAssignments(prev => [a, ...prev]);
      setAssignForm({ title: '', instructions: '', subject: '', grade_level: '', classroom_id: classroomId });
      flash('Assignment created.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Feedback submit ---
  const handleFeedback = async (assignmentId: number, submissionId: number) => {
    const fb = feedbackForm[submissionId] || { grade: '', feedback: '' };
    try {
      await teacherApi.submitFeedback(assignmentId, submissionId, { grade: fb.grade, feedback: fb.feedback, status: 'reviewed' });
      flash('Feedback saved.');
      if (selectedAssignment) {
        const updated = await teacherApi.getAssignment(assignmentId);
        setSelectedAssignment(updated);
      }
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Announcement submit ---
  const handleAnnounce = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await teacherApi.createAnnouncement({ ...announceForm, classroom_id: classroomId });
      setAnnounceForm({ title: '', content: '', classroom_id: classroomId, audio_priority: 'normal', visual_alert_type: 'banner', isl_gloss: '' });
      flash('Announcement posted to Blind and Deaf students. 📢');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Parent notify ---
  const handleNotifyParent = async (e: React.FormEvent) => {
    e.preventDefault();
    setParentStatus('Sending…');
    try {
      const studentId = parseInt(parentForm.student_id);
      const payload = isNaN(studentId)
        ? { student_email: parentForm.student_id, message: parentForm.message }
        : { student_id: studentId, message: parentForm.message };
      const result = await teacherApi.notifyParent(payload);
      if (result.status === 'sent') {
        setParentStatus(`✅ Report sent to ${result.parent_email}`);
        setParentForm({ student_id: '', message: '' });
      } else {
        setParentStatus(`⚠️ ${result.reason || result.error || 'Could not send'}`);
      }
    } catch (e: unknown) {
      setParentStatus(`❌ ${e instanceof Error ? e.message : 'Failed'}`);
    }
  };

  if (sessionChecking) return <main className="teacher-login"><p role="status">Verifying your teacher session…</p></main>;
  if (!currentUser || (currentUser.role !== 'teacher' && currentUser.role !== 'admin')) {
    return (
      <main className="teacher-login">
        <Link to="/" className="teacher-back">← Back to Inclusia</Link>
        <div className="teacher-login-brand"><span>IN</span><div><strong>Inclusia</strong><small>Teacher workspace</small></div></div>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8, color: '#111827' }}>🎓 Teacher Portal Login</h1>
        <p style={{ color: '#6b7280', fontSize: 14, marginBottom: 20 }}>Sign in with your authorized teacher account to manage real classrooms. The server may need a moment to wake up.</p>
        {authError && <div role="alert" style={{ background: '#fee2e2', border: '1px solid #f87171', borderRadius: 8, padding: 12, marginBottom: 16, color: '#991b1b', fontSize: 13 }}>{authError}</div>}
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={labelStyle}>Teacher Email
            <input type="email" autoComplete="username" required value={loginEmail} onChange={e => setLoginEmail(e.target.value)} style={inputStyle} />
          </label>
          <label style={labelStyle}>Password
            <input type="password" autoComplete="current-password" required value={loginPassword} onChange={e => setLoginPassword(e.target.value)} style={inputStyle} />
          </label>
          <button type="submit" disabled={authLoading} style={{ ...btnStyle, marginTop: 8 }}>
            {authLoading ? 'Authenticating…' : 'Sign In as Teacher'}
          </button>
        </form>
        <div className="teacher-login-note"><strong>Want to explore first?</strong><p>Try the teacher practice workspace with local sample content. No account or real student data required.</p><Link to="/teacher/demo" className="teacher-preview">Open practice workspace →</Link></div>
        <p className="teacher-login-help">If sign-in fails, check your credentials and retry. <a href={API_BASE + '/health'} target="_blank" rel="noreferrer">Check server status</a>.</p>
      </main>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'dashboard', label: 'Overview' },
    { id: 'classrooms', label: 'Classrooms' },
    { id: 'live', label: 'Live teaching' },
    { id: 'lessons', label: '📚 Lessons' },
    { id: 'upload', label: '📤 Upload File' },
    { id: 'materials', label: '📄 Materials' },
    { id: 'assignments', label: '📝 Assignments' },
    { id: 'progress', label: '📈 Progress' },
    { id: 'announce', label: '📢 Announce' },
    { id: 'parents', label: '👨‍👩‍👧 Parents' },
  ];

  return (
    <div className="teacher-shell">
      <SkipLink targetId="teacher-main" />
      <header className="teacher-top"><Link to="/" className="teacher-brand"><span>IN</span> Inclusia</Link><Link to="/learn">Learning hub ↗</Link><button className="teacher-signout" onClick={handleLogout}>Sign out</button></header>
      <main id="teacher-main" className="teacher-main">
      <div className="teacher-heading">
        <div><p className="teacher-kicker">Teacher workspace</p><h1>Welcome, {currentUser.name}</h1><p>Manage lessons, classrooms and accessible learning from one place.</p></div>
        <label className="teacher-room-label">Active classroom<select style={inputStyle} value={classroomId} onChange={e=>changeRoom(e.target.value)}>
          {!currentUser.classrooms.length && <option value="">No classroom assigned</option>}
          {currentUser.classrooms.map(room=><option key={room} value={room}>{room.replace(/_/g,' ')}</option>)}
        </select></label>
      </div>
      <div className="teacher-workspace">
      <nav aria-label="Teacher dashboard sections" className="teacher-sidebar">
        {tabs.map(t => <button key={t.id} type="button" aria-current={tab===t.id?'page':undefined} onClick={() => {setTab(t.id);setSelectedAssignment(null);}} className={tab===t.id?'active':''}>{t.label}</button>)}
      </nav>
      <section className="teacher-content" aria-label="Selected teacher dashboard section">
      {['lessons','materials','assignments'].includes(tab) && <div className="teacher-controls"><label>Filter by subject <select value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option value="all">All subjects</option>{SUBJECTS.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><button onClick={()=>void load(tab)} disabled={loading}>Refresh</button></div>}
      <datalist id="teacher-subjects">{SUBJECT_NAMES.map(name=><option value={name} key={name}/>)}</datalist>
      {/* Notifications */}
      {error && <div role="alert" style={{ background: '#fee2e2', border: '1px solid #f87171', borderRadius: 8, padding: 12, marginBottom: 16, color: '#991b1b' }}>{error} <button className="teacher-retry" onClick={()=>void load(tab)}>Retry</button></div>}
      {success && <div role="status" style={{ background: '#d1fae5', border: '1px solid #34d399', borderRadius: 8, padding: 12, marginBottom: 16, color: '#065f46' }}>{success}</div>}
      {loading && <p aria-live="polite">Loading…</p>}

      {!classroomId && CLASSROOM_TABS.includes(tab) ? <div className="teacher-empty"><h2>Choose or create a classroom</h2><p>Classroom-specific actions are only available for classrooms assigned to you.</p><button style={btnStyle} onClick={()=>setTab('classrooms')}>Manage classrooms</button></div> : <>
      {/* ---- Dashboard ---- */}
      {tab === 'dashboard' && <div className="teacher-overview">
        <section className="teacher-hero"><div><h2>Make every lesson accessible.</h2><p>Create curriculum, share materials and reach everyone using audio and visual learning tools.</p><div className="teacher-quick"><button onClick={()=>setTab('lessons')}>Create a lesson</button><button onClick={()=>setTab('live')}>Open live teaching</button></div></div><div className="teacher-hero-mark" aria-hidden="true">Aa<br/>∑ ◎</div></section>
        <h2 className="teacher-section-title">Workspace activity <small>Across authorized classrooms</small></h2>
        {!stats && !loading && <p role="status">Statistics unavailable. Refresh to try again.</p>}
      </div>}
      {tab === 'dashboard' && stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 16 }}>
          {[
            { label: 'Lessons', value: stats.lesson_count, icon: '📚' },
            { label: 'Announcements', value: stats.announcement_count, icon: '📢' },
            { label: 'Assignments', value: stats.assignment_count, icon: '📝' },
            { label: 'Submissions', value: stats.submission_count, icon: '📬' },
            { label: 'Pending Review', value: stats.pending_review_count, icon: '⏳' },
          ].map(s => (
            <div key={s.label} style={{ background: '#fff', border: '1px solid #dfe5f0', borderRadius: 14, padding: 20, textAlign: 'left' }}>
              <div style={{ fontSize: 32 }}>{s.icon}</div>
              <div style={{ fontSize: 36, fontWeight: 700 }}>{s.value}</div>
              <div style={{ color: '#6b7280', fontSize: 14 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'dashboard' && <section className="teacher-subject-section"><h2 className="teacher-section-title">Teach by subject</h2><div className="teacher-subject-grid">{SUBJECTS.map(s=><button className="teacher-subject-card" key={s.id} onClick={()=>{setTab('lessons');setSubjectFilter(s.id);setLessonForm(f=>({...f,subject:s.name}));}}><span style={{background:s.color}} aria-hidden="true">{s.symbol}</span><strong>{s.name}</strong><small>{TOPICS.filter(t=>t.subject===s.id).length} built-in student topics</small></button>)}</div></section>}
      {tab === 'classrooms' && <div>
        <section style={formStyle}><h2 style={formH}>Your classrooms</h2>{currentUser.classrooms.length ? <ul className="teacher-room-list">{currentUser.classrooms.map(room=><li key={room}><strong>{room.replace(/_/g,' ')}</strong><button style={btnStyle} onClick={()=>changeRoom(room)} disabled={room===classroomId}>{room===classroomId?'Selected':'Select classroom'}</button></li>)}</ul> : <p>No classroom has been assigned to your account yet. Create one below.</p>}</section>
        <form style={formStyle} onSubmit={createRoom}><h2 style={formH}>Create classroom</h2><label style={labelStyle}>Classroom name<input style={inputStyle} required maxLength={100} value={roomName} onChange={e=>setRoomName(e.target.value)}/></label><label style={labelStyle}>Unique classroom code (letters, numbers, hyphen or underscore)<input style={inputStyle} required pattern="[A-Za-z0-9_-]+" maxLength={70} value={roomCode} onChange={e=>setRoomCode(e.target.value)}/></label><button disabled={roomBusy} style={btnStyle}>Create classroom</button></form>
        {classroomId && <form style={formStyle} onSubmit={enroll}><h2 style={formH}>Enroll an existing student</h2><p>Enrollment applies to {classroomId}.</p><label style={labelStyle}>Student email<input style={inputStyle} type="email" required value={studentEmail} onChange={e=>setStudentEmail(e.target.value)}/></label><button disabled={roomBusy} style={btnStyle}>Enroll student</button></form>}
      </div>}
      {tab === 'live' && <section style={formStyle}><h2 style={formH}>Live classroom broadcast</h2><p className="teacher-connection" role="status">{isConnected?'● Connected to '+classroomId:'○ Not connected yet. Check your backend and classroom membership.'}</p><form onSubmit={e=>{e.preventDefault(); if(sendMessage({type:'teacher_message',text:broadcastText.trim(),source:'teacher_dashboard'})){flash('Broadcast sent.');setBroadcastText('');}else flash('Broadcast unavailable. Reconnect and retry.',true);}}>
        <label style={labelStyle}>Message or lesson excerpt<textarea style={{...inputStyle,height:140}} required value={broadcastText} onChange={e=>setBroadcastText(e.target.value)}/></label>
        {broadcastText.trim() && <div className="teacher-preview-panel"><strong>Student caption</strong><p>{broadcastText}</p><strong>Automated ISL gloss preview (not a verified translation)</strong><p>{processSentenceToISL(broadcastText).gloss}</p></div>}
        <button style={btnStyle} disabled={!isConnected || !broadcastText.trim()}>Broadcast to classroom</button></form></section>}
      {/* ---- Lessons ---- */}
      {tab === 'lessons' && (
        <div>
          <form onSubmit={handleCreateLesson} style={formStyle} aria-label="Create lesson">
            <h2 style={formH}>Create New Lesson</h2>
            <p style={{ color: '#526078', fontSize: 14, marginBottom: 12 }}>Create a draft with audio-ready text and automatic vocabulary gloss. Review it before sharing with students.</p>
            <label style={labelStyle}>Start from a curriculum template (optional)
              <select style={inputStyle} value="" onChange={e=>{const t=TOPICS.find(t=>t.id===e.target.value); if(t)setLessonForm({title:t.title,subject:SUBJECTS.find(s=>s.id===t.subject)!.name,grade_level:'',summary:t.description,content:t.sections.map(s=>s.heading+'\n'+s.text).join('\n\n')});}}>
                <option value="">Choose a starter topic</option>{TOPICS.filter(t=>subjectFilter==='all'||t.subject===subjectFilter).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
              </select></label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10, marginBottom: 10 }}>
              <label style={labelStyle}>Title *<input style={inputStyle} value={lessonForm.title} required onChange={e => setLessonForm(f => ({ ...f, title: e.target.value }))} /></label>
              <label style={labelStyle}>Subject *<input style={inputStyle} value={lessonForm.subject} list="teacher-subjects" required onChange={e => setLessonForm(f => ({ ...f, subject: e.target.value }))} /></label>
              <label style={labelStyle}>Grade/Class *<input style={inputStyle} value={lessonForm.grade_level} required onChange={e => setLessonForm(f => ({ ...f, grade_level: e.target.value }))} /></label>
            </div>
            <label style={labelStyle}>Summary / Introduction
              <input style={inputStyle} value={lessonForm.summary || ''} onChange={e => setLessonForm(f => ({ ...f, summary: e.target.value }))} />
            </label>
            <label style={labelStyle}>Lesson Content * (full text, used to generate accessible adaptations)
              <textarea style={{ ...inputStyle, height: 120 }} value={lessonForm.content} required onChange={e => setLessonForm(f => ({ ...f, content: e.target.value }))} />
            </label>
            <button type="submit" style={btnStyle}>+ Create Lesson</button>
          </form>

          <div className="teacher-table-scroll"><table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5e7eb', textAlign: 'left' }}>
                <th style={th}>ID</th><th style={th}>Title</th><th style={th}>Subject</th><th style={th}>Grade</th>
                <th style={th}>Materials</th><th style={th}>Blind</th><th style={th}>Deaf</th><th style={th}>Published</th><th style={th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {lessons.filter(l=>subjectMatches(l.subject)).map(l => (
                <tr key={l.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={td}>{l.id}</td>
                  <td style={td}><strong>{l.title}</strong>{l.summary && <div style={{ color: '#6b7280', fontSize: 12 }}>{l.summary.slice(0, 60)}</div>}</td>
                  <td style={td}>{l.subject}</td>
                  <td style={td}>{l.grade_level}</td>
                  <td style={td}>{l.material_count}</td>
                  <td style={td}>{l.has_blind_adaptation ? '✅' : '—'}</td>
                  <td style={td}>{l.has_deaf_adaptation ? '✅' : '—'}</td>
                  <td style={td}>
                    <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 12, background: l.is_published ? '#d1fae5' : '#f3f4f6', color: l.is_published ? '#065f46' : '#6b7280' }}>
                      {l.is_published ? 'Published' : 'Draft'}
                    </span>
                  </td>
                  <td style={td}>
                    <button onClick={() => handlePublishLesson(l.id, !l.is_published)}
                      style={{ padding: '3px 10px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer', background: l.is_published ? '#fef3c7' : '#d1fae5' }}>
                      {l.is_published ? 'Unpublish' : 'Publish'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}

      {/* ---- Upload File ---- */}
      {tab === 'upload' && (
        <div>
          <form onSubmit={handleFileUpload} style={formStyle} aria-label="Upload file">
            <h2 style={formH}>📤 Upload Teaching Material</h2>
            <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 12 }}>
              Upload PDF, PPT/PPTX, DOC/DOCX, images, audio, or video (max 50 MB).
              File is stored server-side — no API keys exposed to browser.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
              <label style={labelStyle}>Title *<input style={inputStyle} value={uploadTitle} required onChange={e => setUploadTitle(e.target.value)} /></label>
              <label style={labelStyle}>Subject<input style={inputStyle} value={uploadSubject} list="teacher-subjects" onChange={e => setUploadSubject(e.target.value)} /></label>
            </div>
            <label style={labelStyle}>Description
              <input style={inputStyle} value={uploadDescription} onChange={e => setUploadDescription(e.target.value)} />
            </label>
            <label style={labelStyle}>File *
              <input ref={fileInputRef} type="file" accept=".pdf,.ppt,.pptx,.doc,.docx,.jpg,.jpeg,.png,.webp,.mp3,.wav,.ogg,.mp4,.webm"
                style={{ ...inputStyle, padding: '6px' }} required
                onChange={e => setUploadFile(e.target.files?.[0] || null)} />
            </label>
            {uploadFile && (
              <div style={{ fontSize: 13, color: '#374151', margin: '4px 0 8px 0' }}>
                Selected: <strong>{uploadFile.name}</strong> ({(uploadFile.size / 1024 / 1024).toFixed(2)} MB)
              </div>
            )}
            {uploadProgress && <p style={{ color: '#4f46e5', fontWeight: 600 }}>{uploadProgress}</p>}
            <button type="submit" style={btnStyle} disabled={!!uploadProgress}>
              {uploadProgress ? 'Uploading…' : '📤 Upload File'}
            </button>
          </form>
        </div>
      )}

      {/* ---- Materials ---- */}
      {tab === 'materials' && (
        <div>
          <form onSubmit={handleCreateMaterial} style={formStyle} aria-label="Add text material">
            <h2 style={formH}>Add Text Material</h2>
            <label style={labelStyle}>Title *
              <input style={inputStyle} value={matForm.title} required onChange={e => setMatForm(f => ({ ...f, title: e.target.value }))} />
            </label>
            <label style={labelStyle}>Subject <input style={inputStyle} list="teacher-subjects" value={matForm.subject || ''} onChange={e=>setMatForm(f=>({...f,subject:e.target.value}))}/></label>
            <label style={labelStyle}>Type
              <select style={inputStyle} value={matForm.material_type} onChange={e => setMatForm(f => ({ ...f, material_type: e.target.value }))}>
                {['notes', 'transcript', 'diagram', 'assignment'].map(t => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label style={labelStyle}>Content
              <textarea style={{ ...inputStyle, height: 80 }} value={matForm.content || ''} onChange={e => setMatForm(f => ({ ...f, content: e.target.value }))} />
            </label>
            <label style={labelStyle}>File URL (optional)
              <input style={inputStyle} value={matForm.file_url || ''} placeholder="https://…" onChange={e => setMatForm(f => ({ ...f, file_url: e.target.value }))} />
            </label>
            <label style={labelStyle}>Accessibility Notes
              <input style={inputStyle} value={matForm.accessibility_notes || ''} onChange={e => setMatForm(f => ({ ...f, accessibility_notes: e.target.value }))} />
            </label>
            <button type="submit" style={btnStyle}>+ Add Material</button>
          </form>

          <ul style={{ listStyle: 'none', padding: 0, marginTop: 16 }}>
            {materials.filter(m=>subjectMatches(m.subject)).map(m => (
              <li key={m.id} style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong>{m.title}</strong>
                    <span style={{ color: '#6b7280', fontSize: 12, marginLeft: 8 }}>[{m.material_type}]</span>
                    {m.subject && <span style={{ color: '#4f46e5', fontSize: 12, marginLeft: 8 }}>{m.subject}</span>}
                    <span style={{ marginLeft: 8, padding: '1px 6px', borderRadius: 4, fontSize: 11, background: m.is_published ? '#d1fae5' : '#f3f4f6', color: m.is_published ? '#065f46' : '#6b7280' }}>
                      {m.is_published ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => handlePublishMaterial(m.id, !m.is_published)}
                      style={{ padding: '3px 10px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer', background: m.is_published ? '#fef3c7' : '#d1fae5' }}>
                      {m.is_published ? 'Unpublish' : 'Publish'}
                    </button>
                    <button onClick={() => handleDeleteMaterial(m.id)}
                      style={{ padding: '3px 10px', fontSize: 12, border: '1px solid #fca5a5', borderRadius: 6, cursor: 'pointer', background: '#fee2e2', color: '#991b1b' }}>
                      Delete
                    </button>
                  </div>
                </div>
                {m.description && <p style={{ margin: '4px 0', color: '#6b7280', fontSize: 13 }}>{m.description}</p>}
                {m.content && <p style={{ margin: '4px 0', color: '#374151', fontSize: 13 }}>{m.content.slice(0, 120)}{m.content.length > 120 ? '…' : ''}</p>}
                {m.file_url && <a href={m.file_url} target="_blank" rel="noopener noreferrer" style={{ color: '#4f46e5', fontSize: 13 }}>📎 Open File</a>}
                {m.file_size_bytes && <span style={{ color: '#9ca3af', fontSize: 12, marginLeft: 8 }}>{(m.file_size_bytes / 1024 / 1024).toFixed(2)} MB</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ---- Assignments ---- */}
      {tab === 'assignments' && !selectedAssignment && (
        <div>
          <form onSubmit={handleCreateAssignment} style={formStyle} aria-label="Create assignment">
            <h2 style={formH}>Create Assignment</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
              <label style={labelStyle}>Title *<input style={inputStyle} value={assignForm.title} required onChange={e => setAssignForm(f => ({ ...f, title: e.target.value }))} /></label>
              <label style={labelStyle}>Subject *<input style={inputStyle} value={assignForm.subject} list="teacher-subjects" required onChange={e => setAssignForm(f => ({ ...f, subject: e.target.value }))} /></label>
              <label style={labelStyle}>Grade Level *<input style={inputStyle} value={assignForm.grade_level} required onChange={e => setAssignForm(f => ({ ...f, grade_level: e.target.value }))} /></label>
            </div>
            <label style={labelStyle}>Deadline<input style={inputStyle} type="datetime-local" value={assignForm.deadline || ''} onChange={e => setAssignForm(f => ({ ...f, deadline: e.target.value }))} /></label>
            <label style={labelStyle}>Instructions *
              <textarea style={{ ...inputStyle, height: 100 }} value={assignForm.instructions} required onChange={e => setAssignForm(f => ({ ...f, instructions: e.target.value }))} />
            </label>
            <label style={labelStyle}>Resource URL<input style={inputStyle} value={assignForm.attached_resource_url || ''} onChange={e => setAssignForm(f => ({ ...f, attached_resource_url: e.target.value }))} /></label>
            <button type="submit" style={btnStyle}>+ Create Assignment</button>
          </form>
          <ul style={{ listStyle: 'none', padding: 0, marginTop: 16 }}>
            {assignments.filter(a=>subjectMatches(a.subject)).map(a => (
              <li key={a.id} style={cardStyle}><button className="teacher-assignment-link" onClick={async () => { try { setSelectedAssignment(await teacherApi.getAssignment(a.id)); } catch(e) { flash(e instanceof Error ? e.message : 'Could not load assignment.', true); } }}>
                <strong>{a.title}</strong> <span style={{ color: '#6b7280', fontSize: 13 }}>{a.subject} · {a.grade_level}</span>
                {a.deadline && <span style={{ marginLeft: 8, color: '#dc2626', fontSize: 13 }}>Due: {new Date(a.deadline).toLocaleDateString()}</span>}
                <span style={{ marginLeft: 8, background: '#e0e7ff', borderRadius: 4, padding: '2px 8px', fontSize: 12 }}>{(a.submissions || []).length} submissions</span></button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ---- Assignment detail + feedback ---- */}
      {tab === 'assignments' && selectedAssignment && (
        <div>
          <button onClick={() => setSelectedAssignment(null)} style={{ ...btnStyle, background: '#6b7280', marginBottom: 16 }}>← Back to Assignments</button>
          <h2>{selectedAssignment.title}</h2>
          <p style={{ color: '#374151' }}>{selectedAssignment.instructions}</p>
          {(selectedAssignment.submissions || []).length === 0 && <p style={{ color: '#9ca3af' }}>No submissions yet.</p>}
          {(selectedAssignment.submissions || []).map(sub => (
            <div key={sub.id} style={{ ...cardStyle, marginBottom: 12 }}>
              <strong>{sub.student_name}</strong> <span style={{ color: '#6b7280', fontSize: 12 }}>({sub.student_id}) · {sub.accessibility_mode}</span>
              <span style={{ marginLeft: 8, padding: '2px 6px', borderRadius: 4, fontSize: 12, background: sub.status === 'reviewed' ? '#d1fae5' : '#fef3c7' }}>{sub.status}</span>
              {sub.content && <p style={{ marginTop: 8 }}>{sub.content}</p>}
              {sub.grade && <p style={{ color: '#059669' }}>Grade: {sub.grade}</p>}
              {sub.feedback && <p style={{ color: '#6b7280' }}>Feedback: {sub.feedback}</p>}
              <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input aria-label={'Grade for ' + sub.student_name} placeholder="Grade" style={{ ...inputStyle, flex: '0 0 80px' }}
                  value={feedbackForm[sub.id]?.grade ?? sub.grade ?? ''}
                  onChange={e => setFeedbackForm(f => ({ ...f, [sub.id]: { grade: e.target.value, feedback: f[sub.id]?.feedback ?? sub.feedback ?? '' } }))} />
                <input aria-label={'Feedback for ' + sub.student_name} placeholder="Feedback" style={{ ...inputStyle, flex: 1 }}
                  value={feedbackForm[sub.id]?.feedback ?? sub.feedback ?? ''}
                  onChange={e => setFeedbackForm(f => ({ ...f, [sub.id]: { grade: f[sub.id]?.grade ?? sub.grade ?? '', feedback: e.target.value } }))} />
                <button style={btnStyle} onClick={() => handleFeedback(selectedAssignment.id, sub.id)}>Save</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---- Progress ---- */}
      {tab === 'progress' && !loading && progress.length===0 && <div className="teacher-empty"><h2>No classroom progress yet</h2><p>Server-recorded learning progress appears here when enrolled students have progress records. Built-in practice quiz scores are saved to each learner's device.</p></div>}
      {tab === 'progress' && progress.length>0 && (
        <div className="teacher-table-scroll"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e5e7eb', textAlign: 'left' }}>
              <th style={th}>Student</th><th style={th}>Lesson</th><th style={th}>Mode</th><th style={th}>Status</th><th style={th}>%</th><th style={th}>Quiz</th>
            </tr>
          </thead>
          <tbody>
            {progress.map(p => (
              <tr key={p.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={td}>{p.student_id}</td>
                <td style={td}>{p.lesson_id}</td>
                <td style={td}>{p.accessibility_mode}</td>
                <td style={td}>{p.status}</td>
                <td style={td}>{p.completion_percentage}%</td>
                <td style={td}>{p.quiz_score ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      {/* ---- Announce ---- */}
      {tab === 'announce' && (
        <form onSubmit={handleAnnounce} style={formStyle} aria-label="Post announcement">
          <h2 style={formH}>Post Announcement</h2>
          <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 12 }}>Announcements are delivered to both Blind (audio) and Deaf (visual/ISL) students.</p>
          <label style={labelStyle}>Title *<input style={inputStyle} value={announceForm.title} required onChange={e => setAnnounceForm(f => ({ ...f, title: e.target.value }))} /></label>
          <label style={labelStyle}>Content *<textarea style={{ ...inputStyle, height: 100 }} value={announceForm.content} required onChange={e => setAnnounceForm(f => ({ ...f, content: e.target.value }))} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
            <label style={labelStyle}>Audio Priority (Blind)
              <select style={inputStyle} value={announceForm.audio_priority} onChange={e => setAnnounceForm(f => ({ ...f, audio_priority: e.target.value }))}>
                {['critical', 'high', 'normal', 'low'].map(v => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label style={labelStyle}>Visual Alert Type (Deaf)
              <select style={inputStyle} value={announceForm.visual_alert_type} onChange={e => setAnnounceForm(f => ({ ...f, visual_alert_type: e.target.value }))}>
                {['banner', 'subtitle', 'isl_popup'].map(v => <option key={v}>{v}</option>)}
              </select>
            </label>
          </div>
          <label style={labelStyle}>ISL Gloss (auto-generated if blank)
            <input style={inputStyle} value={announceForm.isl_gloss} onChange={e => setAnnounceForm(f => ({ ...f, isl_gloss: e.target.value }))} />
          </label>
          <button type="submit" style={btnStyle}>📢 Post Announcement</button>
        </form>
      )}

      {/* ---- Parents ---- */}
      {tab === 'parents' && (
        <div>
          <form onSubmit={handleNotifyParent} style={formStyle} aria-label="Send parent progress report">
            <h2 style={formH}>👨‍👩‍👧 Send Parent Progress Report</h2>
            <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 12 }}>
              Enter the student's DB ID or email. The parent's email is fetched securely from the database — it is never sent by the browser.
              Students must have a parent email registered (via the registration form) for this to work.
            </p>
            <label style={labelStyle}>Student ID or Email *
              <input style={inputStyle} value={parentForm.student_id} required onChange={e => setParentForm(f => ({ ...f, student_id: e.target.value }))} placeholder="2 or student@inclusia.edu" />
            </label>
            <label style={labelStyle}>Custom Message / Note (optional)
              <textarea style={{ ...inputStyle, height: 80 }} value={parentForm.message} onChange={e => setParentForm(f => ({ ...f, message: e.target.value }))} placeholder="Any additional note for the parent…" />
            </label>
            <button type="submit" style={btnStyle}>📧 Send Progress Report</button>
            {parentStatus && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: parentStatus.startsWith('✅') ? '#d1fae5' : '#fef3c7', color: '#374151', fontSize: 13 }}>
                {parentStatus}
              </div>
            )}
          </form>
          <div style={{ ...cardStyle, marginTop: 8, background: '#eff6ff', border: '1px solid #bfdbfe' }}>
            <strong>ℹ️ How parent emails work</strong>
            <p style={{ fontSize: 13, color: '#374151', margin: '8px 0 0 0' }}>
              Students must register with a <code>parent_email</code> field. The teacher never manually enters the parent's email — the backend fetches it from the student record securely.
              Reports are sent via the configured N8N webhook. Set <code>N8N_WEBHOOK_URL</code> on Render.
            </p>
          </div>
        </div>
      )}
      </>}
      </section></div></main>
    </div>
  );
};

// --- Shared micro styles ---
const th: React.CSSProperties = { padding: '8px 12px', fontWeight: 600, color: '#374151' };
const td: React.CSSProperties = { padding: '8px 12px', color: '#374151', fontSize: 14 };
const cardStyle: React.CSSProperties = { background: '#fff', border: '1px solid #dce2ee', borderRadius: 12, padding: '12px 16px', marginBottom: 8 };
const formStyle: React.CSSProperties = { background: '#ffffff', border: '1px solid #dce2ee', borderRadius: 16, padding: 24, marginBottom: 24 };
const formH: React.CSSProperties = { fontSize: 18, fontWeight: 700, marginBottom: 12 };
const labelStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12, fontSize: 14, color: '#374151' };
const inputStyle: React.CSSProperties = { padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14, width: '100%', boxSizing: 'border-box' };
const btnStyle: React.CSSProperties = { padding: '10px 20px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 };

export default TeacherDashboard;

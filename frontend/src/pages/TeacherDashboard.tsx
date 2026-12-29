import React, { useEffect, useState, useCallback, useRef } from 'react';
import { LayoutDashboard, BookOpen, Upload, FileText, ClipboardList, ChartNoAxesCombined, Megaphone, Users, Inbox, Clock } from 'lucide-react';
import { AUTH_SESSION_EVENT, getSelectedClassroom, setSelectedClassroom, HttpError } from '@/services/apiConfig';
import { SUBJECTS, SUBJECT_NAMES, subjectFor } from '@/data/curriculum';
import { useWebSocket } from '@/hooks/useWebSocket';
import { BrandMark } from '@/components/BrandMark';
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
import { downloadMaterialFile, externalMaterialUrl, privateMaterialPath } from '@/services/materialFiles';

type Tab = 'dashboard' | 'lessons' | 'upload' | 'materials' | 'assignments' | 'progress' | 'announce' | 'parents';

const CLASSROOM_TABS: Tab[] = ['upload','materials','assignments','progress','announce'];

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
      setProgress([]);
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
    setMaterials([]); setAssignments([]); setProgress([]); setSelectedAssignment(null);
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
  const load = useCallback(async (t: Tab, quiet = false) => {
    if (!currentUser || !['teacher','admin'].includes(currentUser.role) || sessionChecking) return;
    const id = ++requestId.current;
    if (CLASSROOM_TABS.includes(t) && !classroomId) { setLoading(false); return; }
    if (!quiet) { setLoading(true); setError(null); }
    try {
      if (t === 'dashboard') { const data = await teacherApi.getDashboard(); if (id === requestId.current) setStats(data); }
      else if (t === 'lessons') { const data = await teacherApi.getLessons(); if (id === requestId.current) setLessons(data); }
      else if (t === 'materials') { const data = await teacherApi.getMaterials(classroomId); if (id === requestId.current) setMaterials(data); }
      else if (t === 'assignments') { const data = await teacherApi.getAssignments(classroomId); if (id === requestId.current) setAssignments(data); }
      else if (t === 'progress') { const data = await teacherApi.getProgress(classroomId); if (id === requestId.current) setProgress(data); }
    } catch (e: unknown) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : 'Request failed');
    } finally { if (id === requestId.current) setLoading(false); }
  }, [currentUser, classroomId, sessionChecking]);

  useEffect(() => {
    if (currentUser) void load(tab);
    return () => { requestId.current++; };
  }, [tab, load, currentUser]);

  useEffect(() => {
    if (tab!=='progress' || !classroomId || !currentUser || sessionChecking) return;
    const timer=window.setInterval(()=>void load('progress',true),60000);
    return ()=>window.clearInterval(timer);
  }, [tab,classroomId,currentUser,sessionChecking,load]);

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
    if (!uploadFile.size) { flash('Choose a non-empty file.', true); return; }
    if (uploadFile.size > 50 * 1024 * 1024) { flash('Choose a file smaller than 50 MB.', true); return; }
    setUploadProgress('Uploading…');
    try {
      const result = await teacherApi.uploadMaterialFile(uploadFile, uploadTitle.trim(), classroomId, uploadDescription || undefined, uploadSubject || undefined);
      if (!result.storage_ok || !result.file_url) { flash('File storage not confirmed. Please try again.', true); return; }
      flash(`File '${result.title}' uploaded successfully. View it in Materials.`);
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

  if (sessionChecking) return <main style={{maxWidth:440,margin:"60px auto",padding:24}}><p role="status">Verifying your teacher session…</p></main>;
  if (!currentUser || (currentUser.role !== 'teacher' && currentUser.role !== 'admin')) {
    return (
      <div data-inclusia-mode="teacher" className="inclusia-teacher-login" style={{ maxWidth: 440, margin: '60px auto', padding: '32px 24px', background: '#ffffff', border: '1px solid #d9d9e4', borderRadius: 16 }}>
        <div style={{ marginBottom: 14 }}><BrandMark className="w-12 h-12" /></div>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8, color: '#111827' }}>Teacher Portal Login</h1>
        <p style={{ color: '#6b7280', fontSize: 14, marginBottom: 20 }}>Sign in with your verified teacher credentials.</p>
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
        <p className="inclusia-credit" style={{ marginTop: 22, textAlign: 'center', fontSize: 13 }}>Built with love by Navya &lt;3</p>
      </div>
    );
  }

  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'lessons', label: 'Lessons', icon: BookOpen },
    { id: 'upload', label: 'Upload File', icon: Upload },
    { id: 'materials', label: 'Materials', icon: FileText },
    { id: 'assignments', label: 'Assignments', icon: ClipboardList },
    { id: 'progress', label: 'Progress', icon: ChartNoAxesCombined },
    { id: 'announce', label: 'Announce', icon: Megaphone },
    { id: 'parents', label: 'Parents', icon: Users },
  ] as const;

  return (
    <div data-inclusia-mode="teacher" className="inclusia-teacher" style={{ maxWidth: 1140, margin: '0 auto', padding: '28px 16px' }}>
      <div className="inclusia-teacher-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 12 }}>
        <div style={{display:'flex',gap:12,alignItems:'center',minWidth:0}}>
          <BrandMark className="w-12 h-12" />
          <div style={{minWidth:0}}>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Teacher Dashboard</h1>
          <p style={{ color: '#666', margin: '4px 0 0 0', fontSize: 14 }}>
            Inclusia — Teacher: <strong>{currentUser.name}</strong> ({currentUser.email})
          </p>
          </div>
        </div>
        <button onClick={handleLogout} style={{ padding: '6px 14px', background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
          Sign Out
        </button>
      </div>

      <div className="inclusia-classroom-bar" style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',marginTop:12}}>
        <label style={{fontSize:14}}>Classroom <select aria-label="Select classroom" value={classroomId} onChange={e=>changeRoom(e.target.value)} style={{...inputStyle,width:'auto',maxWidth:'100%'}}>
          {!currentUser.classrooms.length&&<option value="">No classroom assigned</option>}
          {currentUser.classrooms.map(room=><option key={room} value={room}>{room}</option>)}
        </select></label>
        <details style={{fontSize:14,flex:'1 1 220px'}}>
          <summary style={{cursor:'pointer',color:'#4f46e5',fontWeight:600}}>Manage classrooms</summary>
          <form onSubmit={createRoom} style={{...formStyle,marginTop:8,marginBottom:8}}>
            <label style={labelStyle}>Classroom name<input value={roomName} required style={inputStyle} onChange={e=>setRoomName(e.target.value)}/></label>
            <label style={labelStyle}>Classroom code<input value={roomCode} required style={inputStyle} onChange={e=>setRoomCode(e.target.value)} pattern="[a-zA-Z0-9_-]+" /></label>
            <button type="submit" disabled={roomBusy} style={btnStyle}>Create classroom</button>
          </form>
          {classroomId&&<form onSubmit={enroll} style={{...formStyle,marginBottom:8}}>
            <label style={labelStyle}>Student email<input type="email" value={studentEmail} required style={inputStyle} onChange={e=>setStudentEmail(e.target.value)}/></label>
            <button type="submit" disabled={roomBusy} style={btnStyle}>Enroll student</button>
          </form>}
        </details>
      </div>
      <datalist id="subject-options">{SUBJECT_NAMES.map(name=><option key={name} value={name}/>)}</datalist>
      {/* Tab nav */}
      <nav className="inclusia-teacher-tabs" role="tablist" aria-label="Teacher dashboard sections">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            <t.icon size={16} aria-hidden="true" />{t.label}
          </button>
        ))}
      </nav>

      {/* Notifications */}
      {error && <div role="alert" style={{ background: '#fee2e2', border: '1px solid #f87171', borderRadius: 8, padding: 12, marginBottom: 16, color: '#991b1b' }}>{error}</div>}
      {success && <div role="status" style={{ background: '#d1fae5', border: '1px solid #34d399', borderRadius: 8, padding: 12, marginBottom: 16, color: '#065f46' }}>{success}</div>}
      {loading && <p aria-live="polite">Loading…</p>}

      {['lessons','materials','assignments'].includes(tab)&&<label style={{...labelStyle,maxWidth:240}}>Filter by subject<select style={inputStyle} value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option value="all">All subjects</option>{SUBJECTS.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {!classroomId && CLASSROOM_TABS.includes(tab) ? <p role="status">Choose or create a classroom first.</p> : <>
      {/* ---- Dashboard ---- */}
      {tab === 'dashboard' && stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 16 }}>
          {[
            { label: 'Lessons', value: stats.lesson_count, icon: BookOpen },
            { label: 'Announcements', value: stats.announcement_count, icon: Megaphone },
            { label: 'Assignments', value: stats.assignment_count, icon: ClipboardList },
            { label: 'Submissions', value: stats.submission_count, icon: Inbox },
            { label: 'Pending Review', value: stats.pending_review_count, icon: Clock },
          ].map(s => (
            <div key={s.label} className="inclusia-stat-card">
              <s.icon size={21} aria-hidden="true" className="inclusia-stat-icon" />
              <div style={{ fontSize: 36, fontWeight: 700, fontVariantNumeric:'tabular-nums' }}>{s.value}</div>
              <div style={{ color: '#475569', fontSize: 15, fontWeight:500 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* ---- Lessons ---- */}
      {tab === 'lessons' && (
        <div>
          <form onSubmit={handleCreateLesson} style={formStyle} aria-label="Create lesson">
            <h2 style={formH}>Create New Lesson</h2>
            <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 12 }}>Lesson will auto-generate Blind (audio narration) and Deaf (ISL gloss) adaptations.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 10 }}>
              <label style={labelStyle}>Title *<input style={inputStyle} value={lessonForm.title} required onChange={e => setLessonForm(f => ({ ...f, title: e.target.value }))} /></label>
              <label style={labelStyle}>Subject *<input style={inputStyle} list="subject-options" value={lessonForm.subject} required onChange={e => setLessonForm(f => ({ ...f, subject: e.target.value }))} /></label>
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

          <div style={{overflowX:"auto"}}><table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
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
              Files are saved in your selected classroom.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
              <label style={labelStyle}>Title *<input style={inputStyle} value={uploadTitle} maxLength={255} required onChange={e => setUploadTitle(e.target.value)} /></label>
              <label style={labelStyle}>Subject<input style={inputStyle} list="subject-options" value={uploadSubject} maxLength={100} onChange={e => setUploadSubject(e.target.value)} /></label>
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
            {uploadProgress && <p role="status" style={{ color: '#4f46e5', fontWeight: 600 }}>{uploadProgress}</p>}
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
            <label style={labelStyle}>Subject<input list="subject-options" value={matForm.subject||''} onChange={e=>setMatForm(f=>({...f,subject:e.target.value}))} style={inputStyle}/></label>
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
                {privateMaterialPath(m.file_url) ? <button type="button" style={{color:'#4f46e5', fontSize:13, textDecoration:'underline'}} onClick={async () => {
                  try { await downloadMaterialFile(m.id, m.title); flash('File downloaded.'); }
                  catch(e) { flash(e instanceof Error ? e.message : 'File download failed.', true); }
                }}>📎 Download {m.title}</button> : externalMaterialUrl(m.file_url) && <a href={externalMaterialUrl(m.file_url)} target="_blank" rel="noopener noreferrer" style={{ color: '#4f46e5', fontSize: 13 }}>📎 Open File</a>}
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
              <label style={labelStyle}>Title *<input style={inputStyle} value={assignForm.title} required onChange={e => setAssignForm(f => ({ ...f, title: e.target.value }))} /></label>
              <label style={labelStyle}>Subject *<input style={inputStyle} list="subject-options" value={assignForm.subject} required onChange={e => setAssignForm(f => ({ ...f, subject: e.target.value }))} /></label>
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
              <li key={a.id} style={{ ...cardStyle, cursor: 'pointer' }} onClick={() => { setSelectedAssignment(a); teacherApi.getAssignment(a.id).then(setSelectedAssignment); }}>
                <strong>{a.title}</strong> <span style={{ color: '#6b7280', fontSize: 13 }}>{a.subject} · {a.grade_level}</span>
                {a.deadline && <span style={{ marginLeft: 8, color: '#dc2626', fontSize: 13 }}>Due: {new Date(a.deadline).toLocaleDateString()}</span>}
                <span style={{ marginLeft: 8, background: '#e0e7ff', borderRadius: 4, padding: '2px 8px', fontSize: 12 }}>{a.submissions.length} submissions</span>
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
          {selectedAssignment.submissions.length === 0 && <p style={{ color: '#9ca3af' }}>No submissions yet.</p>}
          {selectedAssignment.submissions.map(sub => (
            <div key={sub.id} style={{ ...cardStyle, marginBottom: 12 }}>
              <strong>{sub.student_name}</strong> <span style={{ color: '#6b7280', fontSize: 12 }}>({sub.student_id}) · {sub.accessibility_mode}</span>
              <span style={{ marginLeft: 8, padding: '2px 6px', borderRadius: 4, fontSize: 12, background: sub.status === 'reviewed' ? '#d1fae5' : '#fef3c7' }}>{sub.status}</span>
              {sub.content && <p style={{ marginTop: 8 }}>{sub.content}</p>}
              {sub.grade && <p style={{ color: '#059669' }}>Grade: {sub.grade}</p>}
              {sub.feedback && <p style={{ color: '#6b7280' }}>Feedback: {sub.feedback}</p>}
              <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input placeholder="Grade" style={{ ...inputStyle, flex: '0 0 80px' }}
                  value={feedbackForm[sub.id]?.grade || sub.grade || ''}
                  onChange={e => setFeedbackForm(f => ({ ...f, [sub.id]: { ...f[sub.id], grade: e.target.value } }))} />
                <input placeholder="Feedback" style={{ ...inputStyle, flex: 1 }}
                  value={feedbackForm[sub.id]?.feedback || sub.feedback || ''}
                  onChange={e => setFeedbackForm(f => ({ ...f, [sub.id]: { ...f[sub.id], feedback: e.target.value } }))} />
                <button style={btnStyle} onClick={() => handleFeedback(selectedAssignment.id, sub.id)}>Save</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---- Progress ---- */}
      {tab === 'progress' && (
        <div className="inclusia-progress-panel">
          <div className="inclusia-progress-header" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:12}}>
            <h2 style={formH}>Student progress</h2>
            <button type="button" style={btnStyle} onClick={()=>void load('progress')} disabled={loading}>Refresh</button>
          </div>
          {!loading && !error && !progress.some(p=>p.classroom_id===classroomId) && <p role="status">No students enrolled in this classroom yet.</p>}
          <div className="inclusia-table-scroll" tabIndex={0} role="region" aria-label="Student progress table">
          <table className="inclusia-progress-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #e5e7eb', textAlign: 'left' }}>
              <th style={th} scope="col">Student</th><th style={th}>Lesson</th><th style={th}>Subject</th><th style={th}>Mode</th><th style={th}>Status</th><th style={th}>Lesson viewed</th><th style={th}>Quiz</th>
            </tr>
          </thead>
          <tbody>
            {progress.filter(p=>p.classroom_id===classroomId).map(p => (
              <tr key={p.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={{...td,fontWeight:600,color:'#172033'}}>{p.student_name}</td>
                <td style={td}>{p.lesson_title ?? "—"}</td>
                <td style={td}>{p.subject ?? "—"}</td>
                <td style={td}>{p.accessibility_mode}</td>
                <td style={td}><span className="inclusia-progress-state" data-status={p.status}>{p.status==="completed"?"Completed":p.status==="in_progress"?"In progress":"No activity yet"}</span></td>
                <td style={td}><div className="inclusia-meter"><span>{Math.round(p.completion_percentage * 100) / 100}%</span><progress aria-hidden="true" max={100} value={p.completion_percentage} /></div></td>
                <td style={td}>{p.quiz_score!==null?`${p.quiz_score}% (best)`:p.quiz_answered>0?`${p.quiz_answered}/${p.quiz_total} answered`:p.quiz_total>0?"Not attempted":"—"}</td>
              </tr>
            ))}
          </tbody>
        </table></div></div>
      )}

      {/* ---- Announce ---- */}
      {tab === 'announce' && (
        <>
        <form onSubmit={handleAnnounce} style={formStyle} aria-label="Post announcement">
          <h2 style={formH}>Post Announcement</h2>
          <p style={{ color: '#6b7280', fontSize: 13, marginBottom: 12 }}>Announcements are delivered to both Blind (audio) and Deaf (visual/ISL) students.</p>
          <label style={labelStyle}>Title *<input style={inputStyle} value={announceForm.title} required onChange={e => setAnnounceForm(f => ({ ...f, title: e.target.value }))} /></label>
          <label style={labelStyle}>Content *<textarea style={{ ...inputStyle, height: 100 }} value={announceForm.content} required onChange={e => setAnnounceForm(f => ({ ...f, content: e.target.value }))} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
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
        <form style={formStyle} onSubmit={e=>{e.preventDefault();if(sendMessage({type:'teacher_message',text:broadcastText.trim(),source:'teacher_dashboard'})){flash('Broadcast sent.');setBroadcastText('');}else flash('Live connection unavailable.',true);}}>
          <h2 style={formH}>Live message</h2>
          <p role="status" style={{fontSize:13,color:'#666'}}>{isConnected?'Connected':'Not connected'}</p>
          <label style={labelStyle}>Message<textarea value={broadcastText} onChange={e=>setBroadcastText(e.target.value)} style={inputStyle} required/></label>
          <button style={btnStyle} disabled={!isConnected||!broadcastText.trim()}>Send live message</button>
        </form>
        </>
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
      <footer className="inclusia-credit" style={{ marginTop: 24, textAlign: 'center', fontSize: 13 }}>Built with love by Navya &lt;3</footer>
    </div>
  );
};

// --- Shared micro styles ---
const th: React.CSSProperties = { padding: '11px 12px', fontWeight: 700, color: '#334155', fontSize: 13 };
const td: React.CSSProperties = { padding: '12px', color: '#334155', fontSize: 14, verticalAlign:'middle' };
const cardStyle: React.CSSProperties = { background: '#ffffff', border: '1px solid #dfe2eb', borderRadius: 12, padding: '16px 18px', marginBottom: 10 };
const formStyle: React.CSSProperties = { background: '#ffffff', border: '1px solid #dfe2eb', borderRadius: 14, padding: 'clamp(16px, 3vw, 24px)', marginBottom: 24, boxShadow:'0 2px 6px #19204008' };
const formH: React.CSSProperties = { fontSize: 20, fontWeight: 700, marginBottom: 12, color:'#172033' };
const labelStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14, fontSize: 14, color: '#334155',fontWeight:500 };
const inputStyle: React.CSSProperties = { padding: '10px 12px', border: '1px solid #aab3c3', borderRadius: 8, fontSize: 15, minHeight:44, width: '100%', boxSizing: 'border-box', color:'#172033',background:'#fff' };
const btnStyle: React.CSSProperties = { padding: '10px 16px', background: '#4338ca', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600, minHeight:44 };

export default TeacherDashboard;


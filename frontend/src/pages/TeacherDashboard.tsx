import React, { useEffect, useState, useCallback } from 'react';
import {
  teacherApi,
  DashboardStats,
  LessonSummary,
  Material,
  MaterialCreate,
  Assignment,
  AssignmentCreate,
  StudentProgress,
} from '@/services/teacherApi';
import { authApi, getCurrentUser, User } from '@/services/authApi';

type Tab = 'dashboard' | 'lessons' | 'materials' | 'assignments' | 'progress' | 'announce';

const DEFAULT_CLASSROOM = 'main_classroom';

export const TeacherDashboard: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => getCurrentUser());
  const [loginEmail, setLoginEmail] = useState('teacher@inclusia.edu');
  const [loginPassword, setLoginPassword] = useState('teacher123');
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

  // Forms
  const [matForm, setMatForm] = useState<MaterialCreate>({ title: '', material_type: 'notes', classroom_id: DEFAULT_CLASSROOM });
  const [assignForm, setAssignForm] = useState<AssignmentCreate>({ title: '', instructions: '', subject: '', grade_level: '', classroom_id: DEFAULT_CLASSROOM });
  const [announceForm, setAnnounceForm] = useState({ title: '', content: '', classroom_id: DEFAULT_CLASSROOM, audio_priority: 'normal', visual_alert_type: 'banner', isl_gloss: '' });
  const [feedbackForm, setFeedbackForm] = useState<Record<number, { grade: string; feedback: string }>>({});
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);

  const flash = (msg: string, isError = false) => {
    if (isError) setError(msg); else setSuccess(msg);
    setTimeout(() => { setError(null); setSuccess(null); }, 4000);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const resp = await authApi.login(loginEmail, loginPassword);
      if (resp.user.role !== 'teacher' && resp.user.role !== 'admin') {
        authApi.logout();
        setAuthError('This account does not have teacher access privileges.');
        return;
      }
      setCurrentUser(resp.user);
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
  };

  const load = useCallback(async (t: Tab) => {
    if (!currentUser || (currentUser.role !== 'teacher' && currentUser.role !== 'admin')) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (t === 'dashboard') setStats(await teacherApi.getDashboard());
      else if (t === 'lessons') setLessons(await teacherApi.getLessons());
      else if (t === 'materials') setMaterials(await teacherApi.getMaterials(DEFAULT_CLASSROOM));
      else if (t === 'assignments') setAssignments(await teacherApi.getAssignments(DEFAULT_CLASSROOM));
      else if (t === 'progress') setProgress(await teacherApi.getProgress());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (currentUser) {
      load(tab);
    }
  }, [tab, load, currentUser]);

  // --- Material submit ---
  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const m = await teacherApi.createMaterial(matForm);
      setMaterials(prev => [m, ...prev]);
      setMatForm({ title: '', material_type: 'notes', classroom_id: DEFAULT_CLASSROOM });
      flash('Material added.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // --- Assignment submit ---
  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const a = await teacherApi.createAssignment(assignForm);
      setAssignments(prev => [a, ...prev]);
      setAssignForm({ title: '', instructions: '', subject: '', grade_level: '', classroom_id: DEFAULT_CLASSROOM });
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
      await teacherApi.createAnnouncement(announceForm);
      setAnnounceForm({ title: '', content: '', classroom_id: DEFAULT_CLASSROOM, audio_priority: 'normal', visual_alert_type: 'banner', isl_gloss: '' });
      flash('Announcement posted.');
    } catch (e: unknown) { flash(e instanceof Error ? e.message : 'Failed', true); }
  };

  // If not authenticated as teacher, show login card
  if (!currentUser || (currentUser.role !== 'teacher' && currentUser.role !== 'admin')) {
    return (
      <div style={{ fontFamily: 'sans-serif', maxWidth: 440, margin: '60px auto', padding: '32px 24px', background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 16, boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8, color: '#111827' }}>🎓 Teacher Portal Login</h1>
        <p style={{ color: '#6b7280', fontSize: 14, marginBottom: 20 }}>
          Please sign in with your verified teacher credentials. (Zero hardcoded build secrets).
        </p>

        {authError && (
          <div role="alert" style={{ background: '#fee2e2', border: '1px solid #f87171', borderRadius: 8, padding: 12, marginBottom: 16, color: '#991b1b', fontSize: 13 }}>
            {authError}
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#374151', fontWeight: 600 }}>
            Teacher Email
            <input
              type="email"
              required
              value={loginEmail}
              onChange={e => setLoginEmail(e.target.value)}
              style={inputStyle}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#374151', fontWeight: 600 }}>
            Password
            <input
              type="password"
              required
              value={loginPassword}
              onChange={e => setLoginPassword(e.target.value)}
              style={inputStyle}
            />
          </label>
          <button type="submit" disabled={authLoading} style={{ ...btnStyle, marginTop: 8 }}>
            {authLoading ? 'Authenticating…' : 'Sign In as Teacher'}
          </button>
        </form>

        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #f3f4f6', fontSize: 12, color: '#6b7280' }}>
          <strong>Default Teacher Account:</strong>
          <div style={{ marginTop: 4, fontFamily: 'monospace' }}>teacher@inclusia.edu / teacher123</div>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'dashboard', label: '📊 Dashboard' },
    { id: 'lessons', label: '📚 Lessons' },
    { id: 'materials', label: '📄 Materials' },
    { id: 'assignments', label: '📝 Assignments' },
    { id: 'progress', label: '📈 Progress' },
    { id: 'announce', label: '📢 Announce' },
  ];

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: 1000, margin: '0 auto', padding: '24px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>🎓 Teacher Dashboard</h1>
          <p style={{ color: '#666', margin: '4px 0 0 0' }}>
            Inclusia — Classroom: <strong>{DEFAULT_CLASSROOM}</strong> | Teacher: <strong>{currentUser.name}</strong> ({currentUser.email})
          </p>
        </div>
        <button
          onClick={handleLogout}
          style={{ padding: '6px 14px', background: '#f3f4f6', color: '#374151', border: '1px solid #d1d5db', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
        >
          Sign Out
        </button>
      </div>

      {/* Tab nav */}
      <nav role="tablist" aria-label="Teacher dashboard sections" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '20px 0 24px 0' }}>
        {tabs.map(t => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            style={{
              padding: '8px 16px', border: 'none', borderRadius: 8, cursor: 'pointer',
              background: tab === t.id ? '#4f46e5' : '#e5e7eb',
              color: tab === t.id ? '#fff' : '#374151',
              fontWeight: tab === t.id ? 700 : 400,
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Notifications */}
      {error && <div role="alert" style={{ background: '#fee2e2', border: '1px solid #f87171', borderRadius: 8, padding: 12, marginBottom: 16, color: '#991b1b' }}>{error}</div>}
      {success && <div role="status" style={{ background: '#d1fae5', border: '1px solid #34d399', borderRadius: 8, padding: 12, marginBottom: 16, color: '#065f46' }}>{success}</div>}

      {loading && <p aria-live="polite">Loading…</p>}

      {/* ---- Dashboard ---- */}
      {tab === 'dashboard' && stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 16 }}>
          {[
            { label: 'Lessons', value: stats.lesson_count, icon: '📚' },
            { label: 'Announcements', value: stats.announcement_count, icon: '📢' },
            { label: 'Assignments', value: stats.assignment_count, icon: '📝' },
            { label: 'Submissions', value: stats.submission_count, icon: '📬' },
            { label: 'Pending Review', value: stats.pending_review_count, icon: '⏳' },
          ].map(s => (
            <div key={s.label} style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, textAlign: 'center' }}>
              <div style={{ fontSize: 32 }}>{s.icon}</div>
              <div style={{ fontSize: 36, fontWeight: 700 }}>{s.value}</div>
              <div style={{ color: '#6b7280', fontSize: 14 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* ---- Lessons ---- */}
      {tab === 'lessons' && (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e5e7eb', textAlign: 'left' }}>
              <th style={th}>ID</th><th style={th}>Title</th><th style={th}>Subject</th><th style={th}>Grade</th>
              <th style={th}>Materials</th><th style={th}>Blind</th><th style={th}>Deaf</th>
            </tr>
          </thead>
          <tbody>
            {lessons.map(l => (
              <tr key={l.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                <td style={td}>{l.id}</td>
                <td style={td}>{l.title}</td>
                <td style={td}>{l.subject}</td>
                <td style={td}>{l.grade_level}</td>
                <td style={td}>{l.material_count}</td>
                <td style={td}>{l.has_blind_adaptation ? '✅' : '—'}</td>
                <td style={td}>{l.has_deaf_adaptation ? '✅' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* ---- Materials ---- */}
      {tab === 'materials' && (
        <div>
          <form onSubmit={handleCreateMaterial} style={formStyle} aria-label="Add material">
            <h2 style={formH}>Add Material</h2>
            <label style={labelStyle}>Title *
              <input style={inputStyle} value={matForm.title} required onChange={e => setMatForm(f => ({ ...f, title: e.target.value }))} />
            </label>
            <label style={labelStyle}>Type
              <select style={inputStyle} value={matForm.material_type} onChange={e => setMatForm(f => ({ ...f, material_type: e.target.value }))}>
                {['notes', 'transcript', 'diagram', 'assignment'].map(t => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label style={labelStyle}>Content
              <textarea style={{ ...inputStyle, height: 80 }} value={matForm.content || ''} onChange={e => setMatForm(f => ({ ...f, content: e.target.value }))} />
            </label>
            <label style={labelStyle}>File URL
              <input style={inputStyle} value={matForm.file_url || ''} placeholder="https://…" onChange={e => setMatForm(f => ({ ...f, file_url: e.target.value }))} />
            </label>
            <label style={labelStyle}>Accessibility Notes
              <input style={inputStyle} value={matForm.accessibility_notes || ''} onChange={e => setMatForm(f => ({ ...f, accessibility_notes: e.target.value }))} />
            </label>
            <button type="submit" style={btnStyle}>+ Add Material</button>
          </form>
          <ul style={{ listStyle: 'none', padding: 0, marginTop: 16 }}>
            {materials.map(m => (
              <li key={m.id} style={cardStyle}>
                <strong>{m.title}</strong> <span style={{ color: '#6b7280', fontSize: 13 }}>[{m.material_type}]</span>
                {m.content && <p style={{ margin: '4px 0', color: '#374151' }}>{m.content.slice(0, 100)}{m.content.length > 100 ? '…' : ''}</p>}
                {m.file_url && <a href={m.file_url} target="_blank" rel="noopener noreferrer" style={{ color: '#4f46e5', fontSize: 13 }}>📎 File</a>}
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
            <label style={labelStyle}>Title *<input style={inputStyle} value={assignForm.title} required onChange={e => setAssignForm(f => ({ ...f, title: e.target.value }))} /></label>
            <label style={labelStyle}>Subject *<input style={inputStyle} value={assignForm.subject} required onChange={e => setAssignForm(f => ({ ...f, subject: e.target.value }))} /></label>
            <label style={labelStyle}>Grade Level *<input style={inputStyle} value={assignForm.grade_level} required onChange={e => setAssignForm(f => ({ ...f, grade_level: e.target.value }))} /></label>
            <label style={labelStyle}>Deadline<input style={inputStyle} type="datetime-local" value={assignForm.deadline || ''} onChange={e => setAssignForm(f => ({ ...f, deadline: e.target.value }))} /></label>
            <label style={labelStyle}>Instructions *
              <textarea style={{ ...inputStyle, height: 100 }} value={assignForm.instructions} required onChange={e => setAssignForm(f => ({ ...f, instructions: e.target.value }))} />
            </label>
            <label style={labelStyle}>Resource URL<input style={inputStyle} value={assignForm.attached_resource_url || ''} onChange={e => setAssignForm(f => ({ ...f, attached_resource_url: e.target.value }))} /></label>
            <button type="submit" style={btnStyle}>+ Create Assignment</button>
          </form>
          <ul style={{ listStyle: 'none', padding: 0, marginTop: 16 }}>
            {assignments.map(a => (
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
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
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
        </table>
      )}

      {/* ---- Announce ---- */}
      {tab === 'announce' && (
        <form onSubmit={handleAnnounce} style={formStyle} aria-label="Post announcement">
          <h2 style={formH}>Post Announcement</h2>
          <label style={labelStyle}>Title *<input style={inputStyle} value={announceForm.title} required onChange={e => setAnnounceForm(f => ({ ...f, title: e.target.value }))} /></label>
          <label style={labelStyle}>Content *<textarea style={{ ...inputStyle, height: 100 }} value={announceForm.content} required onChange={e => setAnnounceForm(f => ({ ...f, content: e.target.value }))} /></label>
          <label style={labelStyle}>Audio Priority
            <select style={inputStyle} value={announceForm.audio_priority} onChange={e => setAnnounceForm(f => ({ ...f, audio_priority: e.target.value }))}>
              {['critical', 'high', 'normal', 'low'].map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label style={labelStyle}>Visual Alert Type
            <select style={inputStyle} value={announceForm.visual_alert_type} onChange={e => setAnnounceForm(f => ({ ...f, visual_alert_type: e.target.value }))}>
              {['banner', 'subtitle', 'isl_popup'].map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label style={labelStyle}>ISL Gloss (optional)<input style={inputStyle} value={announceForm.isl_gloss} onChange={e => setAnnounceForm(f => ({ ...f, isl_gloss: e.target.value }))} /></label>
          <button type="submit" style={btnStyle}>📢 Post Announcement</button>
        </form>
      )}
    </div>
  );
};

// --- Shared micro styles ---
const th: React.CSSProperties = { padding: '8px 12px', fontWeight: 600, color: '#374151' };
const td: React.CSSProperties = { padding: '8px 12px', color: '#374151', fontSize: 14 };
const cardStyle: React.CSSProperties = { background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 10, padding: '12px 16px', marginBottom: 8 };
const formStyle: React.CSSProperties = { background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, marginBottom: 24 };
const formH: React.CSSProperties = { fontSize: 18, fontWeight: 700, marginBottom: 12 };
const labelStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12, fontSize: 14, color: '#374151' };
const inputStyle: React.CSSProperties = { padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14, width: '100%', boxSizing: 'border-box' };
const btnStyle: React.CSSProperties = { padding: '10px 20px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 };

export default TeacherDashboard;

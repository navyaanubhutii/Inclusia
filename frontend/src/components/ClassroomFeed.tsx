/**
 * ClassroomFeed — shared component for Blind and Deaf student pages.
 * Renders announcements and assignments from the classroom API with JWT authentication.
 * Server derives and validates student identity to prevent identity spoofing.
 */
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  classroomApi,
  ClassroomFeed as FeedData,
  ClassroomAssignment,
  ClassroomMaterial,
} from '@/services/classroomApi';
import { authApi, getCurrentUser, User } from '@/services/authApi';
import { downloadMaterialFile, externalMaterialUrl, privateMaterialPath } from '@/services/materialFiles';

interface Props {
  classroomId?: string;
  mode: 'blind' | 'deaf';
}

import { AUTH_SESSION_EVENT, getSelectedClassroom, setSelectedClassroom } from '@/services/apiConfig';

function speak(text: string) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.95;
  window.speechSynthesis.speak(utter);
}

export const ClassroomFeed: React.FC<Props> = ({
  classroomId: initialClassroom,
  mode,
}) => {
  const [currentUser, setCurrentUser] = useState<User | null>(() => getCurrentUser());
  const [classroomId, setClassroomId] = useState(() => initialClassroom || getSelectedClassroom(getCurrentUser()?.classrooms || []));
  useEffect(() => {
    const sync = () => {
      const next = getCurrentUser();
      setCurrentUser(next && ['student','admin'].includes(next.role) ? next : null);
      setClassroomId(getSelectedClassroom(next?.classrooms || []));
    };
    window.addEventListener(AUTH_SESSION_EVENT,sync);
    sync();
    return () => window.removeEventListener(AUTH_SESSION_EVENT,sync);
  }, []);
  const [loginEmail, setLoginEmail] = useState(
    mode === 'blind' ? 'blind_student@inclusia.edu' : 'deaf_student@inclusia.edu'
  );
  const [loginPassword, setLoginPassword] = useState('student123');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [feed, setFeed] = useState<FeedData | null>(null);
  const [materials, setMaterials] = useState<ClassroomMaterial[]>([]);
  const [fileMessage, setFileMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<Record<number, { text: string; status: 'idle' | 'submitting' | 'done' | 'error'; msg?: string }>>({});
  const [selectedAssignment, setSelectedAssignment] = useState<ClassroomAssignment | null>(null);
  const announcedRef = useRef<Set<number>>(new Set());
  const feedRequest = useRef(0);

  const handleStudentLogin = async (emailToUse?: string, passwordToUse?: string) => {
    const e = emailToUse || loginEmail;
    const p = passwordToUse || loginPassword;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const resp = await authApi.login(e, p);
      if (!['student','admin'].includes(resp.user.role)) { authApi.logout(); setAuthError('Please sign in with a student account.'); return; }
      setCurrentUser(resp.user);
      const room = getSelectedClassroom(resp.user.classrooms);
      setClassroomId(room); setSelectedClassroom(room);
      if (mode === 'blind') {
        speak(`Welcome ${resp.user.name}. You are now signed in${room ? ' to classroom ' + room : ''}.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setAuthError(msg);
      if (mode === 'blind') {
        speak(`Sign in failed. ${msg}`);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = () => {
    authApi.logout();
    setCurrentUser(null);
    setFeed(null);
    setMaterials([]);
    setFileMessage('');
    if (mode === 'blind') {
      speak('Signed out of classroom.');
    }
  };

  const loadFeed = useCallback(async () => {
    if (!currentUser || !classroomId) return;
    const request = ++feedRequest.current;
    setLoading(true);
    setError(null);
    try {
      const [data, attachments] = await Promise.all([classroomApi.getFeed(classroomId), classroomApi.getMaterials(classroomId).catch(() => [])]);
      if (request !== feedRequest.current) return;
      setFeed(data);
      setMaterials(attachments.filter(m => m.file_url && m.is_published !== false));
      // Auto-speak new announcements for blind mode
      if (mode === 'blind') {
        for (const ann of data.announcements) {
          if (!announcedRef.current.has(ann.id)) {
            announcedRef.current.add(ann.id);
            speak(`Announcement: ${ann.title}. ${ann.content}`);
          }
        }
      }
    } catch (e: unknown) {
      if (request === feedRequest.current) setError(e instanceof Error ? e.message : 'Failed to load classroom feed');
    } finally {
      if (request === feedRequest.current) setLoading(false);
    }
  }, [classroomId, mode, currentUser]);

  useEffect(() => {
    setFeed(null); setMaterials([]); setFileMessage('');
    if (currentUser && classroomId) {
      loadFeed();
      const interval = setInterval(loadFeed, 60_000);
      return () => { ++feedRequest.current; clearInterval(interval); };
    }
  }, [loadFeed, currentUser, classroomId]);

  const handleSubmit = async (assignment: ClassroomAssignment) => {
    const state = submitState[assignment.id] || { text: '', status: 'idle' };
    if (!state.text.trim()) return;
    setSubmitState(s => ({ ...s, [assignment.id]: { ...state, status: 'submitting' } }));
    try {
      await classroomApi.submitAssignment(classroomId, assignment.id, {
        content: state.text.trim(),
        accessibility_mode: mode,
      });
      setSubmitState(s => ({ ...s, [assignment.id]: { text: '', status: 'done', msg: 'Submitted successfully!' } }));
      if (mode === 'blind') speak('Your assignment has been submitted successfully.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Submission failed';
      setSubmitState(s => ({ ...s, [assignment.id]: { ...state, status: 'error', msg } }));
      if (mode === 'blind') speak('Submission failed. Please try again.');
    }
  };

  const isBlind = mode === 'blind';
  const textColor = isBlind ? '#e5e7eb' : '#1f2937';
  const bgCard = isBlind ? '#1e1b4b' : '#f9fafb';
  const borderCard = isBlind ? '#4f46e5' : '#e5e7eb';

  if (currentUser && !classroomId) return <section id="classroom-feed" tabIndex={-1} aria-label="Classroom access" style={{padding:20,background:bgCard,color:textColor,borderRadius:14}}><h2>No classroom assigned</h2><p>Ask your teacher to enroll your account. The subject learning hub is available without enrollment.</p><button type="button" onClick={handleSignOut}>Sign out</button></section>;
  // If student is not signed in, show an accessible sign-in panel
  if (!currentUser) {
    return (
      <section
        id="classroom-feed" tabIndex={-1}
        aria-label="Student Classroom Sign-In"
        style={{
          marginTop: 24,
          padding: 24,
          background: bgCard,
          border: `1px solid ${borderCard}`,
          borderRadius: 16,
          color: textColor,
        }}
      >
        <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8, color: textColor }}>
          🔒 Classroom Authentication
        </h2>
        <p style={{ fontSize: 14, color: isBlind ? '#a5b4fc' : '#4b5563', marginBottom: 16 }}>
          Sign in to access your classroom assignments and private submissions securely.
        </p>

        {authError && (
          <div role="alert" style={{ background: '#fee2e2', border: '1px solid #f87171', borderRadius: 8, padding: 10, marginBottom: 16, color: '#991b1b', fontSize: 13 }}>
            {authError}
          </div>
        )}

        <form
          onSubmit={(e) => { e.preventDefault(); handleStudentLogin(); }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 360 }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
            Student Email
            <input
              type="email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              required
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: `1px solid ${borderCard}`,
                background: isBlind ? '#0f0a2e' : '#fff',
                color: textColor,
                fontSize: 14,
              }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
            Password
            <input
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              required
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: `1px solid ${borderCard}`,
                background: isBlind ? '#0f0a2e' : '#fff',
                color: textColor,
                fontSize: 14,
              }}
            />
          </label>
          <button
            type="submit"
            disabled={authLoading}
            style={{
              padding: '10px 16px',
              background: '#4f46e5',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            {authLoading ? 'Verifying Identity…' : 'Sign In as Student'}
          </button>
        </form>

        <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handleStudentLogin(
              isBlind ? 'blind_student@inclusia.edu' : 'deaf_student@inclusia.edu',
              'student123'
            )}
            style={{
              padding: '6px 12px',
              background: isBlind ? '#312e81' : '#e0e7ff',
              color: isBlind ? '#c7d2fe' : '#3730a3',
              border: 'none',
              borderRadius: 6,
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            ⚡ Quick Sign-In ({isBlind ? 'Aarav - Blind Track' : 'Priya - Deaf Track'})
          </button>
        </div>
      </section>
    );
  }

  return (
    <section id="classroom-feed" tabIndex={-1} aria-label="Classroom Feed" style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ color: textColor, fontSize: 22, fontWeight: 700, margin: 0 }}>📡 Classroom Feed</h2>
          <p style={{ margin: '4px 0 0 0', fontSize: 13, color: isBlind ? '#a5b4fc' : '#6b7280' }}>
            Signed in as <strong>{currentUser.name}</strong> ({currentUser.email})
          </p>
        </div>
        <label style={{color:textColor,fontSize:14}}>Classroom <select aria-label="Select classroom" value={classroomId} onChange={e=>{setFeed(null);setSelectedAssignment(null);setSubmitState({});announcedRef.current.clear();setClassroomId(e.target.value);setSelectedClassroom(e.target.value);}} style={{color:textColor,background:bgCard,border:'1px solid '+borderCard,padding:7,borderRadius:6}}>{currentUser.classrooms.map(room=><option key={room} value={room}>{room.replace(/_/g,' ')}</option>)}</select></label>
        <button
          onClick={handleSignOut}
          style={{
            padding: '6px 12px',
            background: isBlind ? '#312e81' : '#f3f4f6',
            color: isBlind ? '#c7d2fe' : '#374151',
            border: `1px solid ${borderCard}`,
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          Sign Out
        </button>
      </div>

      {loading && <p aria-live="polite" style={{ color: textColor }}>Loading classroom feed…</p>}
      {error && <p role="alert" style={{ color: '#dc2626' }}>Error: {error}</p>}
      {!feed && !loading && !error && <p style={{ color: textColor }}>No classroom updates available.</p>}

      {feed && (
        <>
          {/* Announcements */}
          {feed.announcements.length > 0 && (
            <div>
              <h3 style={{ color: isBlind ? '#a5b4fc' : '#4f46e5', fontSize: 16, marginBottom: 10 }}>Announcements</h3>
              {feed.announcements.map(ann => (
                <div key={ann.id} role="article" aria-label={ann.title}
                  style={{ background: bgCard, border: `1px solid ${borderCard}`, borderRadius: 10, padding: '12px 16px', marginBottom: 10 }}>
                  <strong style={{ color: textColor }}>{ann.title}</strong>
                  <p style={{ color: isBlind ? '#c7d2fe' : '#374151', marginTop: 4 }}>{ann.content}</p>
                  {isBlind && (
                    <button
                      aria-label={`Replay announcement: ${ann.title}`}
                      onClick={() => speak(`${ann.title}. ${ann.content}`)}
                      style={{ marginTop: 8, padding: '6px 14px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}
                    >
                      🔊 Replay
                    </button>
                  )}
                  {!isBlind && ann.isl_gloss && (
                    <p style={{ marginTop: 6, color: '#6b7280', fontSize: 13, fontStyle: 'italic' }}>ISL: {ann.isl_gloss}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {materials.length > 0 && <div style={{ marginTop: 20 }}>
            <h3 style={{ color: isBlind ? '#a5b4fc' : '#4f46e5', fontSize: 16 }}>Teaching files</h3>
            {materials.map(m => <div key={m.id} style={{background:bgCard, border:`1px solid ${borderCard}`, borderRadius:10, padding:12, marginBottom:8}}>
              <strong>{m.title}</strong>
              {m.description && <p>{m.description}</p>}
              {m.accessibility_notes && <p>{m.accessibility_notes}</p>}
              {isBlind && <button type="button" onClick={() => speak([m.title, m.description, m.accessibility_notes].filter(Boolean).join('. '))}>Listen to details</button>}
              {privateMaterialPath(m.file_url) ? <button type="button" style={{padding:8, color:isBlind?'#c7d2fe':'#4f46e5', textDecoration:'underline'}} onClick={async () => {
                try { await downloadMaterialFile(m.id,m.title); setFileMessage('File downloaded.'); if (isBlind) speak('File downloaded.'); }
                catch { setFileMessage('File download failed. Please try again.'); if (isBlind) speak('File download failed. Please try again.'); }
              }}>Download {m.title}</button> : externalMaterialUrl(m.file_url) && <a href={externalMaterialUrl(m.file_url)} target="_blank" rel="noopener noreferrer" style={{color:isBlind?'#c7d2fe':'#4f46e5',textDecoration:'underline'}}>Open {m.title}</a>}
            </div>)}
            <p role="status">{fileMessage}</p>
          </div>}

          {/* Assignments */}
          {feed.assignments.length > 0 && (
            <div style={{ marginTop: 20 }}>
              <h3 style={{ color: isBlind ? '#a5b4fc' : '#4f46e5', fontSize: 16, marginBottom: 10 }}>Assignments</h3>
              {feed.assignments.map(asgn => {
                const sub = submitState[asgn.id] || { text: '', status: 'idle' };
                const expanded = selectedAssignment?.id === asgn.id;
                return (
                  <div key={asgn.id} role="article" aria-label={`Assignment: ${asgn.title}`}
                    style={{ background: bgCard, border: `1px solid ${borderCard}`, borderRadius: 10, padding: '12px 16px', marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong style={{ color: textColor, fontSize: 15 }}>{asgn.title}</strong>
                        <span style={{ marginLeft: 8, color: isBlind ? '#818cf8' : '#6b7280', fontSize: 13 }}>{asgn.subject} · {asgn.grade_level}</span>
                        {asgn.deadline && (
                          <span style={{ marginLeft: 8, color: '#dc2626', fontSize: 13, fontWeight: 600 }}>
                            Due: {new Date(asgn.deadline).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {isBlind && (
                          <button
                            aria-label={`Read assignment: ${asgn.title}`}
                            onClick={() => speak(`Assignment: ${asgn.title}. Instructions: ${asgn.instructions}. ${asgn.deadline ? `Deadline: ${new Date(asgn.deadline).toLocaleDateString()}.` : ''}`)}
                            style={{ padding: '6px 12px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}
                          >
                            🔊 Read
                          </button>
                        )}
                        <button
                          aria-expanded={expanded}
                          aria-controls={`submit-form-${asgn.id}`}
                          onClick={() => setSelectedAssignment(expanded ? null : asgn)}
                          style={{ padding: '6px 12px', background: expanded ? '#6b7280' : '#059669', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}
                        >
                          {expanded ? 'Hide' : '✏️ Submit'}
                        </button>
                      </div>
                    </div>
                    <p style={{ color: isBlind ? '#c7d2fe' : '#374151', marginTop: 8, fontSize: 14 }}>{asgn.instructions}</p>

                    {/* Submit form */}
                    {expanded && (
                      <div id={`submit-form-${asgn.id}`} style={{ marginTop: 12 }}>
                        <label style={{ color: textColor, fontSize: 14 }}>
                          Your Answer (Submitting as {currentUser.name}):
                          <textarea
                            aria-label={`Answer for ${asgn.title}`}
                            value={sub.text}
                            onChange={e => setSubmitState(s => ({ ...s, [asgn.id]: { ...s[asgn.id] || { status: 'idle' }, text: e.target.value } }))}
                            style={{
                              display: 'block', width: '100%', marginTop: 6, height: 100,
                              padding: '8px 10px', borderRadius: 6, border: `1px solid ${borderCard}`,
                              background: isBlind ? '#0f0a2e' : '#fff',
                              color: textColor, fontSize: 14, boxSizing: 'border-box',
                            }}
                          />
                        </label>
                        <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
                          <button
                            onClick={() => handleSubmit(asgn)}
                            disabled={sub.status === 'submitting'}
                            style={{ padding: '8px 18px', background: '#059669', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}
                          >
                            {sub.status === 'submitting' ? 'Submitting…' : '📤 Submit Work'}
                          </button>
                          {sub.msg && (
                            <span role="status" style={{ fontSize: 13, color: sub.status === 'done' ? '#059669' : '#dc2626' }}>{sub.msg}</span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {feed.announcements.length === 0 && feed.assignments.length === 0 && materials.length === 0 && (
            <p style={{ color: isBlind ? '#6b7280' : '#9ca3af' }}>No classroom updates yet.</p>
          )}
        </>
      )}
    </section>
  );
};

export default ClassroomFeed;


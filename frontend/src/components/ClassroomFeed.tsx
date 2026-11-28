/**
 * ClassroomFeed — shared component for Blind and Deaf student pages.
 * Renders announcements and assignments from the classroom API.
 * Mode-specific rendering: blind = audio-first, deaf = visual-first.
 */
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  classroomApi,
  ClassroomFeed as FeedData,
  ClassroomAssignment,
  SubmitPayload,
} from '@/services/classroomApi';

interface Props {
  classroomId?: string;
  mode: 'blind' | 'deaf';
  studentId?: string;
}

const DEFAULT_CLASSROOM = 'main_classroom';

function speak(text: string) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.95;
  window.speechSynthesis.speak(utter);
}

export const ClassroomFeed: React.FC<Props> = ({
  classroomId = DEFAULT_CLASSROOM,
  mode,
  studentId = 'student_1',
}) => {
  const [feed, setFeed] = useState<FeedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<Record<number, { text: string; status: 'idle' | 'submitting' | 'done' | 'error'; msg?: string }>>({});
  const [selectedAssignment, setSelectedAssignment] = useState<ClassroomAssignment | null>(null);
  const announcedRef = useRef<Set<number>>(new Set());

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const data = await classroomApi.getFeed(classroomId);
      setFeed(data);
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
      setError(e instanceof Error ? e.message : 'Failed to load classroom feed');
    } finally {
      setLoading(false);
    }
  }, [classroomId, mode]);

  useEffect(() => {
    loadFeed();
    // Poll every 60s for new content
    const interval = setInterval(loadFeed, 60_000);
    return () => clearInterval(interval);
  }, [loadFeed]);

  const handleSubmit = async (assignment: ClassroomAssignment) => {
    const state = submitState[assignment.id] || { text: '', status: 'idle' };
    if (!state.text.trim()) return;
    setSubmitState(s => ({ ...s, [assignment.id]: { ...state, status: 'submitting' } }));
    const payload: SubmitPayload = {
      student_id: studentId,
      accessibility_mode: mode,
      content: state.text.trim(),
    };
    try {
      await classroomApi.submitAssignment(classroomId, assignment.id, payload);
      setSubmitState(s => ({ ...s, [assignment.id]: { text: '', status: 'done', msg: 'Submitted successfully!' } }));
      if (mode === 'blind') speak('Your assignment has been submitted successfully.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Submission failed';
      setSubmitState(s => ({ ...s, [assignment.id]: { ...state, status: 'error', msg } }));
      if (mode === 'blind') speak('Submission failed. Please try again.');
    }
  };

  if (loading) return <p aria-live="polite" style={{ color: mode === 'blind' ? '#fff' : '#374151' }}>Loading classroom feed…</p>;
  if (error) return <p role="alert" style={{ color: '#dc2626' }}>Error: {error}</p>;
  if (!feed) return null;

  const isBlind = mode === 'blind';
  const textColor = isBlind ? '#e5e7eb' : '#1f2937';
  const bgCard = isBlind ? '#1e1b4b' : '#f9fafb';
  const borderCard = isBlind ? '#4f46e5' : '#e5e7eb';

  return (
    <section aria-label="Classroom Feed" style={{ marginTop: 24 }}>
      <h2 style={{ color: textColor, fontSize: 22, fontWeight: 700, marginBottom: 16 }}>📡 Classroom Feed</h2>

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
                      Your Answer:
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
                        {sub.status === 'submitting' ? 'Submitting…' : '📤 Submit'}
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

      {feed.announcements.length === 0 && feed.assignments.length === 0 && (
        <p style={{ color: isBlind ? '#6b7280' : '#9ca3af' }}>No classroom updates yet.</p>
      )}
    </section>
  );
};

export default ClassroomFeed;

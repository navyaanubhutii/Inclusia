/**
 * Student-facing classroom API (no auth token required).
 */

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/+$/, '');

async function req<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export interface ClassroomAnnouncement {
  id: number;
  title: string;
  content: string;
  audio_priority: string;
  visual_alert_type: string;
  isl_gloss: string | null;
  created_at: string;
}

export interface ClassroomAssignment {
  id: number;
  classroom_id: string;
  title: string;
  instructions: string;
  subject: string;
  grade_level: string;
  deadline: string | null;
  attached_resource_url: string | null;
  created_at: string;
}

export interface ClassroomFeed {
  classroom_id: string;
  announcements: ClassroomAnnouncement[];
  assignments: ClassroomAssignment[];
}

export interface ClassroomMaterial {
  id: number;
  classroom_id: string;
  lesson_id: number | null;
  title: string;
  material_type: string;
  content: string | null;
  file_url: string | null;
  accessibility_notes: string | null;
  created_at: string;
}

export interface StudentSubmission {
  id: number;
  assignment_id: number;
  student_id: string;
  student_name: string;
  accessibility_mode: string;
  content: string | null;
  attachment_url: string | null;
  status: string;
  grade: string | null;
  feedback: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

export interface SubmitPayload {
  student_id: string;
  student_name?: string;
  accessibility_mode?: string;
  content?: string;
  attachment_url?: string;
}

export const classroomApi = {
  getFeed: (classroomId: string) =>
    req<ClassroomFeed>(`/classroom/${encodeURIComponent(classroomId)}/feed`),
  getAssignments: (classroomId: string) =>
    req<ClassroomAssignment[]>(`/classroom/${encodeURIComponent(classroomId)}/assignments`),
  getAssignment: (classroomId: string, assignmentId: number) =>
    req<ClassroomAssignment>(`/classroom/${encodeURIComponent(classroomId)}/assignments/${assignmentId}`),
  submitAssignment: (classroomId: string, assignmentId: number, data: SubmitPayload) =>
    req<StudentSubmission>(`/classroom/${encodeURIComponent(classroomId)}/assignments/${assignmentId}/submit`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getMaterials: (classroomId: string) =>
    req<ClassroomMaterial[]>(`/classroom/${encodeURIComponent(classroomId)}/materials`),
  getMySubmissions: (classroomId: string, studentId: string) =>
    req<StudentSubmission[]>(`/classroom/${encodeURIComponent(classroomId)}/submissions?student_id=${encodeURIComponent(studentId)}`),
};

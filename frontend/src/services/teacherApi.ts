/**
 * Teacher API service — all requests include X-Teacher-Token header.
 * Token is loaded from VITE_TEACHER_TOKEN env var (set on Vercel, never commit in code).
 */

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/+$/, '');
const TEACHER_TOKEN = import.meta.env.VITE_TEACHER_TOKEN || '';

function teacherHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'X-Teacher-Token': TEACHER_TOKEN,
  };
}

async function tReq<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...teacherHeaders(), ...(options?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

// --- Types ---
export interface DashboardStats {
  lesson_count: number;
  announcement_count: number;
  assignment_count: number;
  submission_count: number;
  pending_review_count: number;
}

export interface LessonSummary {
  id: number;
  title: string;
  subject: string;
  grade_level: string;
  created_at: string;
  material_count: number;
  has_blind_adaptation: boolean;
  has_deaf_adaptation: boolean;
}

export interface Material {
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

export interface MaterialCreate {
  classroom_id?: string;
  lesson_id?: number;
  title: string;
  material_type?: string;
  content?: string;
  file_url?: string;
  accessibility_notes?: string;
}

export interface Submission {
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

export interface Assignment {
  id: number;
  classroom_id: string;
  title: string;
  instructions: string;
  subject: string;
  grade_level: string;
  deadline: string | null;
  attached_resource_url: string | null;
  teacher_id: string;
  created_at: string;
  submissions: Submission[];
}

export interface AssignmentCreate {
  classroom_id?: string;
  title: string;
  instructions: string;
  subject: string;
  grade_level: string;
  deadline?: string;
  attached_resource_url?: string;
  teacher_id?: string;
}

export interface StudentProgress {
  id: number;
  student_id: string;
  lesson_id: number;
  accessibility_mode: string;
  status: string;
  completion_percentage: number;
  quiz_score: number | null;
}

// --- API calls ---
export const teacherApi = {
  getDashboard: () => tReq<DashboardStats>('/teacher/dashboard'),
  getLessons: () => tReq<LessonSummary[]>('/teacher/lessons'),
  getMaterials: (classroomId?: string) =>
    tReq<Material[]>(`/teacher/materials${classroomId ? `?classroom_id=${encodeURIComponent(classroomId)}` : ''}`),
  createMaterial: (data: MaterialCreate) =>
    tReq<Material>('/teacher/materials', { method: 'POST', body: JSON.stringify(data) }),
  deleteMaterial: (id: number) =>
    tReq<void>(`/teacher/materials/${id}`, { method: 'DELETE' }),
  getAssignments: (classroomId?: string) =>
    tReq<Assignment[]>(`/teacher/assignments${classroomId ? `?classroom_id=${encodeURIComponent(classroomId)}` : ''}`),
  createAssignment: (data: AssignmentCreate) =>
    tReq<Assignment>('/teacher/assignments', { method: 'POST', body: JSON.stringify(data) }),
  getAssignment: (id: number) => tReq<Assignment>(`/teacher/assignments/${id}`),
  submitFeedback: (assignmentId: number, submissionId: number, data: { grade?: string; feedback?: string; status?: string }) =>
    tReq<Submission>(`/teacher/assignments/${assignmentId}/feedback/${submissionId}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getProgress: () => tReq<StudentProgress[]>('/teacher/progress'),
  createAnnouncement: (data: { classroom_id?: string; title: string; content: string; audio_priority?: string; visual_alert_type?: string; isl_gloss?: string }) =>
    tReq<{ id: number; title: string; created_at: string }>('/teacher/announcements', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

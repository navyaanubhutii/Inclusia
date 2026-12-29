/**
 * Teacher API service — authenticates using Bearer JWT tokens from user session.
 * Zero hardcoded tokens or VITE build secrets.
 */
import { getAuthHeaders, clearAuthSession } from '@/services/authApi';
import { readApiError } from '@/utils/apiError';

import { API_BASE, HttpError, fetchWithTimeout } from './apiConfig';

async function tReq<T>(path: string, options?: RequestInit, timeout?: number): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;
  const res = await fetchWithTimeout(`${API_BASE}${path}`, {
    ...options,
    headers: { ...getAuthHeaders(!isFormData), ...(options?.headers ?? {}) },
  }, timeout);
  if (!res.ok) {
    if (res.status === 401) clearAuthSession();
    throw new HttpError(res.status, await readApiError(res, 'Request failed'));
  }
  if (res.status === 204) {
    return undefined as unknown as T;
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
  summary: string | null;
  is_published: boolean;
  created_at: string;
  material_count: number;
  has_blind_adaptation: boolean;
  has_deaf_adaptation: boolean;
}

export interface LessonCreate {
  title: string;
  subject: string;
  grade_level: string;
  content: string;
  summary?: string;
  language?: string;
}

export interface Material {
  id: number;
  classroom_id: string;
  lesson_id: number | null;
  teacher_id: number | null;
  title: string;
  description: string | null;
  subject: string | null;
  material_type: string;
  content: string | null;
  file_url: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_published: boolean;
  accessibility_notes: string | null;
  created_at: string;
}

export interface MaterialCreate {
  classroom_id?: string;
  lesson_id?: number;
  title: string;
  description?: string;
  subject?: string;
  material_type?: string;
  content?: string;
  file_url?: string;
  accessibility_notes?: string;
}

export interface UploadResult {
  id: number;
  title: string;
  material_type: string;
  file_url: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  is_published: boolean;
  created_at: string;
  storage_ok: boolean;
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
  id: string;
  classroom_id: string;
  student_id: string;
  student_name: string;
  lesson_id: string | null;
  lesson_title: string | null;
  subject: string | null;
  accessibility_mode: string;
  status: string;
  completion_percentage: number;
  quiz_answered: number;
  quiz_total: number;
  quiz_score: number | null;
  updated_at: string | null;
}

// --- API calls ---
export const teacherApi = {
  getDashboard: () => tReq<DashboardStats>('/teacher/dashboard'),

  getLessons: () => tReq<LessonSummary[]>('/teacher/lessons'),

  createLesson: (data: LessonCreate) =>
    tReq<LessonSummary>('/teacher/lessons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  publishLesson: (id: number) =>
    tReq<{ id: number; is_published: boolean }>(`/teacher/lessons/${id}/publish`, { method: 'PATCH' }),

  unpublishLesson: (id: number) =>
    tReq<{ id: number; is_published: boolean }>(`/teacher/lessons/${id}/unpublish`, { method: 'PATCH' }),

  getMaterials: (classroomId?: string) =>
    tReq<Material[]>(`/teacher/materials${classroomId ? `?classroom_id=${encodeURIComponent(classroomId)}` : ''}`),

  createMaterial: (data: MaterialCreate) =>
    tReq<Material>('/teacher/materials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  uploadMaterialFile: async (
    file: File,
    title: string,
    classroomId: string = 'main_classroom',
    description?: string,
    subject?: string,
  ): Promise<UploadResult> => {
    const form = new FormData();
    form.append('file', file);
    form.append('title', title);
    form.append('classroom_id', classroomId);
    if (description) form.append('description', description);
    if (subject) form.append('subject', subject);
    // Note: tReq detects FormData and sends only Authorization so the browser sets multipart/form-data + boundary
    return tReq<UploadResult>('/teacher/materials/upload', {
      method: 'POST',
      body: form,
    }, 120000);
  },

  publishMaterial: (id: number) =>
    tReq<{ id: number; is_published: boolean }>(`/teacher/materials/${id}/publish`, { method: 'PATCH' }),

  unpublishMaterial: (id: number) =>
    tReq<{ id: number; is_published: boolean }>(`/teacher/materials/${id}/unpublish`, { method: 'PATCH' }),

  deleteMaterial: (id: number) =>
    tReq<void>(`/teacher/materials/${id}`, { method: 'DELETE' }),

  getAssignments: (classroomId?: string) =>
    tReq<Assignment[]>(`/teacher/assignments${classroomId ? `?classroom_id=${encodeURIComponent(classroomId)}` : ''}`),

  createAssignment: (data: AssignmentCreate) =>
    tReq<Assignment>('/teacher/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  getAssignment: (id: number) => tReq<Assignment>(`/teacher/assignments/${id}`),

  submitFeedback: (assignmentId: number, submissionId: number, data: { grade?: string; feedback?: string; status?: string }) =>
    tReq<Submission>(`/teacher/assignments/${assignmentId}/feedback/${submissionId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  getProgress: (classroomId: string) => tReq<StudentProgress[]>('/teacher/progress?classroom_id='+encodeURIComponent(classroomId)),

  createAnnouncement: (data: { classroom_id?: string; title: string; content: string; audio_priority?: string; visual_alert_type?: string; isl_gloss?: string }) =>
    tReq<{ id: number; title: string; created_at: string }>('/teacher/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  notifyParent: (data: { student_id?: number; student_email?: string; message?: string }) =>
    tReq<{ status: string; parent_email?: string; reason?: string; error?: string }>('/teacher/notify-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
};


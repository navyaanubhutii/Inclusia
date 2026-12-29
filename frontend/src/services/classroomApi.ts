/**
 * Student-facing classroom API — authenticated using Bearer JWT tokens.
 * Identity is derived server-side from the session token to prevent impersonation.
 */
import { getAuthHeaders, clearAuthSession } from '@/services/authApi';
import { readApiError } from '@/utils/apiError';

import { API_BASE, HttpError, fetchWithTimeout } from './apiConfig';

async function req<T>(path: string, options?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;
  const res = await fetchWithTimeout(`${API_BASE}${path}`, {
    ...options,
    headers: { ...getAuthHeaders(!isFormData), ...(options?.headers ?? {}) },
  });
  if (!res.ok) {
    if (res.status === 401) clearAuthSession();
    throw new HttpError(res.status, await readApiError(res, 'Request failed'));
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
  description?: string | null;
  is_published?: boolean;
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
  student_id?: string;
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
  getMySubmissions: (classroomId: string) =>
    req<StudentSubmission[]>(`/classroom/${encodeURIComponent(classroomId)}/submissions`),
};


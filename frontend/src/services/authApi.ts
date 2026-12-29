/**
 * Authentication & session management service for Inclusia.
 * Stores JWT in localStorage and attaches Bearer tokens to authenticated requests.
 * Zero hardcoded build secrets.
 */
import { readApiError } from '@/utils/apiError';

import { API_BASE, AUTH_SESSION_EVENT, HttpError, fetchWithTimeout } from './apiConfig';

export interface User {
  id: number;
  email: string;
  name: string;
  role: 'teacher' | 'student' | 'admin';
  accessibility_mode: string;
  classrooms: string[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

const TOKEN_KEY = 'inclusia_auth_token';
const USER_KEY = 'inclusia_auth_user';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getCurrentUser(): User | null {
  try {
    if (!getAuthToken()) return null;
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token: string, user: User): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (e) {
    console.error('Failed to persist auth session:', e);
  }
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (e) {
    console.error('Failed to clear auth session:', e);
  }
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

/**
 * Return Authorization header only (without Content-Type) so multipart/FormData
 * requests let the browser automatically set the Content-Type and boundary.
 */
export function getAuthOnlyHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function getAuthHeaders(includeJsonContentType = true): Record<string, string> {
  const headers = getAuthOnlyHeaders();
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export const authApi = {
  login: async (email: string, password: string): Promise<TokenResponse> => {
    const res = await fetchWithTimeout(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      throw new HttpError(res.status, await readApiError(res, 'Invalid email or password'));
    }
    const data: TokenResponse = await res.json();
    setAuthSession(data.access_token, data.user);
    return data;
  },

  register: async (payload: { email: string; password: string; name: string; role?: string; accessibility_mode?: string }): Promise<TokenResponse> => {
    const res = await fetchWithTimeout(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new HttpError(res.status, await readApiError(res, 'Registration failed'));
    }
    const data: TokenResponse = await res.json();
    setAuthSession(data.access_token, data.user);
    return data;
  },

  getMe: async (): Promise<User> => {
    const res = await fetchWithTimeout(`${API_BASE}/auth/me`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      if (res.status === 401) clearAuthSession();
      throw new HttpError(res.status, await readApiError(res, 'Could not verify your session.'));
    }
    const user: User = await res.json();
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {
      // ignore storage error
    }
    return user;
  },

  createClassroom: async (id: string, name: string): Promise<{id: string; name: string}> => {
    const res = await fetchWithTimeout(`${API_BASE}/auth/classrooms`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ id, name }) });
    if (!res.ok) throw new HttpError(res.status, await readApiError(res, 'Could not create classroom'));
    return res.json();
  },
  enrollStudent: async (classroomId: string, email: string): Promise<void> => {
    const res = await fetchWithTimeout(`${API_BASE}/auth/enroll`, { method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ classroom_id: classroomId, student_email: email }) });
    if (!res.ok) throw new HttpError(res.status, await readApiError(res, 'Could not enroll student'));
  },
  logout: (): void => {
    clearAuthSession();
  },

  getWsTicket: async (classroomId?: string): Promise<string | null> => {
    return getWsTicket(classroomId);
  },
};

export async function getWsTicket(classroomId?: string): Promise<string | null> {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const url = classroomId
      ? `${API_BASE}/auth/ws-ticket?classroom_id=${encodeURIComponent(classroomId)}`
      : `${API_BASE}/auth/ws-ticket`;
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.ticket || null;
  } catch {
    return null;
  }
}

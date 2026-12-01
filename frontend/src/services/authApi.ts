/**
 * Authentication & session management service for Inclusia.
 * Stores JWT in localStorage and attaches Bearer tokens to authenticated requests.
 * Zero hardcoded build secrets.
 */
import { readApiError } from '@/utils/apiError';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/+$/, '');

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
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch (e) {
    console.error('Failed to clear auth session:', e);
  }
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
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      throw new Error(await readApiError(res, 'Invalid email or password'));
    }
    const data: TokenResponse = await res.json();
    setAuthSession(data.access_token, data.user);
    return data;
  },

  register: async (payload: { email: string; password: string; name: string; role?: string; accessibility_mode?: string }): Promise<TokenResponse> => {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await readApiError(res, 'Registration failed'));
    }
    const data: TokenResponse = await res.json();
    setAuthSession(data.access_token, data.user);
    return data;
  },

  getMe: async (): Promise<User> => {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      clearAuthSession();
      throw new Error('Session expired. Please log in again.');
    }
    const user: User = await res.json();
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {
      // ignore storage error
    }
    return user;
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
    const res = await fetch(url, {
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

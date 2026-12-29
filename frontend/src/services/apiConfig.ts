/** Shared deployment-aware transport. Production never sends teacher credentials to localhost. */
const defaultURL = import.meta.env.DEV
  ? 'http://localhost:8000/api/v1'
  : 'https://inclusia-backend.onrender.com/api/v1';
export const API_BASE = (import.meta.env.VITE_API_BASE_URL || defaultURL).replace(/\/+$/, '');
export const API_ROOT = API_BASE.replace(/\/api\/v1$/, '');
export const AUTH_SESSION_EVENT = 'inclusia:auth-session';
export const CLASSROOM_EVENT = 'inclusia:classroom';
const CLASSROOM_KEY = 'inclusia_selected_classroom';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message); this.name = 'HttpError';
  }
}

export async function fetchWithTimeout(url: string, options: RequestInit = {}, timeout = 45000): Promise<Response> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (e) {
    if (controller.signal.aborted) throw new HttpError(0, 'The classroom server did not respond in time. It may be waking up; please try again.');
    throw new HttpError(0, 'Unable to reach the classroom server. Check your connection and try again.');
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

export function getSelectedClassroom(allowed: string[]): string {
  try {
    const preferred = localStorage.getItem(CLASSROOM_KEY);
    if (preferred && allowed.includes(preferred)) return preferred;
  } catch { /* storage unavailable */ }
  return allowed[0] || '';
}
export function setSelectedClassroom(id: string) {
  try { localStorage.setItem(CLASSROOM_KEY, id); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(CLASSROOM_EVENT));
}

/**
 * Utilities for extracting human-readable error messages from FastAPI / HTTP error responses.
 * Handles string details, Pydantic 422 validation error arrays, nested objects, and plain text.
 */

const TRANSPORT_LOC_PREFIXES = new Set(['body', 'query', 'path', 'header', 'cookie']);
const NESTED_ERROR_KEYS = ['detail', 'message', 'error', 'msg', 'reason'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatValidationLocation(loc: unknown): string {
  if (!Array.isArray(loc) || loc.length === 0) {
    return '';
  }
  const parts = loc.map((part) => String(part));
  const meaningful =
    parts.length > 1 && TRANSPORT_LOC_PREFIXES.has(parts[0]) ? parts.slice(1) : parts;
  return meaningful.join('.');
}

function formatRecord(obj: Record<string, unknown>, depth: number): string {
  // FastAPI / Pydantic validation item: { loc: [...], msg: "..." }
  if ('msg' in obj && 'loc' in obj) {
    const msg = formatErrorValue(obj.msg, depth + 1);
    const field = formatValidationLocation(obj.loc);
    if (field && msg) return `${field}: ${msg}`;
    if (msg) return msg;
    if (field) return field;
  }

  for (const key of NESTED_ERROR_KEYS) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null) {
      const extracted = formatErrorValue(obj[key], depth + 1);
      if (extracted) return extracted;
    }
  }

  // Generic object fallback: render key/value pairs cleanly without [object Object]
  const pairs: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const formatted = formatErrorValue(v, depth + 1);
    if (formatted) {
      pairs.push(`${k}: ${formatted}`);
    }
  }
  if (pairs.length > 0) {
    return pairs.join('; ');
  }

  try {
    const serialized = JSON.stringify(obj);
    return serialized && serialized !== '{}' ? serialized : '';
  } catch {
    return '';
  }
}

function formatErrorValue(value: unknown, depth = 0): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (depth > 5) {
    try {
      return JSON.stringify(value);
    } catch {
      return '';
    }
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => formatErrorValue(item, depth + 1))
      .filter((part) => part.length > 0);
    return parts.join('; ');
  }
  if (isRecord(value)) {
    return formatRecord(value, depth);
  }
  return '';
}

/**
 * Extract a readable error message from a parsed JSON payload or arbitrary error value.
 */
export function extractApiErrorMessage(
  payload: unknown,
  fallback = 'Request failed',
): string {
  const formatted = formatErrorValue(payload);
  return formatted || fallback;
}

/**
 * Read an HTTP error Response body once and return a meaningful error message.
 * Preserves HTTP status context when the body is empty or non-JSON HTML.
 */
export async function readApiError(
  res: Response,
  fallback = 'Request failed',
): Promise<string> {
  const statusFallback = `${res.status}: ${res.statusText || fallback}`;
  try {
    if (typeof res.text === 'function') {
      const raw = await res.text();
      const trimmed = raw.trim();
      if (!trimmed) {
        return statusFallback;
      }
      try {
        const parsed: unknown = JSON.parse(trimmed);
        return extractApiErrorMessage(parsed, statusFallback);
      } catch {
        // Avoid dumping full HTML error pages from reverse proxies into UI banners
        if (trimmed.startsWith('<')) {
          return statusFallback;
        }
        return trimmed.slice(0, 300);
      }
    }
    if (typeof res.json === 'function') {
      const parsed: unknown = await res.json();
      return extractApiErrorMessage(parsed, statusFallback);
    }
  } catch {
    // Fall through to status fallback
  }
  return statusFallback;
}

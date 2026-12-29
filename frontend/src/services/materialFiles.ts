import { API_BASE, fetchWithTimeout, HttpError } from './apiConfig';
import { getAuthOnlyHeaders, clearAuthSession } from './authApi';
import { readApiError } from '@/utils/apiError';

export function privateMaterialPath(fileUrl: string | null): boolean {
  return /^\/api\/v1\/teacher\/materials\/\d+\/file$/.test(fileUrl || '');
}

export function externalMaterialUrl(value: string | null): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* invalid URL */ }
}

export async function downloadMaterialFile(id: number, title: string) {
  const response = await fetchWithTimeout(`${API_BASE}/teacher/materials/${id}/file`, {
    headers: getAuthOnlyHeaders(), cache: 'no-store',
  }, 120000);
  if (!response.ok) {
    if (response.status === 401) clearAuthSession();
    throw new HttpError(response.status, await readApiError(response, 'File download failed'));
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  let filename = title || 'teaching-material';
  if (encoded) {
    try { filename = decodeURIComponent(encoded); } catch { /* keep title */ }
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

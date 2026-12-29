import { fetchWithTimeout } from './apiConfig';
import { tavilySearch, summariseLesson } from './api';
import { extractRevisionPoints } from '@/utils/revisionNotes';

export type SearchResult = {title:string;url:string;content:string};
export type SearchOutcome = {results:SearchResult[];source:'tavily'|'wikipedia'|'unavailable'};

function safeResults(value: unknown): SearchResult[] {
  if (!Array.isArray(value)) return [];
  return value.reduce<SearchResult[]>((out, item) => {
    if (!item || typeof item.title!=='string' || typeof item.url!=='string') return out;
    try {
      const url = new URL(item.url);
      if (!['http:', 'https:'].includes(url.protocol)) return out;
      out.push({title:item.title, url:url.href, content:typeof item.content==='string'?item.content:''});
    } catch { /* Ignore invalid links. */ }
    return out;
  }, []).slice(0,5);
}

// Actual public encyclopedia results, not generated or hard-coded answers.
// No authentication headers or classroom data accompany this query.
async function wikipediaSearch(query: string): Promise<SearchResult[]> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.search = new URLSearchParams({action:'query',list:'search',srsearch:query,srnamespace:'0',srlimit:'5',srprop:'snippet',format:'json',origin:'*'}).toString();
  const response = await fetchWithTimeout(url.href,{credentials:'omit',referrerPolicy:'no-referrer'},7000);
  if (!response.ok) throw new Error('Wikipedia search unavailable');
  const data = await response.json();
  if (!Array.isArray(data?.query?.search)) throw new Error('Invalid search response');
  return safeResults(data.query.search.filter((hit: {pageid?:number}) => Number.isInteger(hit?.pageid)).map((hit:{title?:string;pageid?:number;snippet?:string}) => ({
    title:hit.title,
    url:'https://en.wikipedia.org/?curid='+encodeURIComponent(String(hit.pageid)),
    // Strip provider highlight HTML. React renders the resulting string as text.
    content:new DOMParser().parseFromString(typeof hit.snippet==='string'?hit.snippet.replace(/<[^>]*>/g,''):'','text/html').body.textContent || '',
  })));
}

export async function searchStudentWeb(query: string): Promise<SearchOutcome> {
  // The browser can return real Wikipedia results even during a Render cold start.
  // If one provider fails or returns empty, wait for the other; do not block a useful result.
  const primary = async (): Promise<SearchOutcome> => {
    const response = await tavilySearch(query);
    const results = safeResults(response.results);
    if (response.source === 'tavily' || response.source === 'wikipedia') return { results, source: response.source };
    return { results: [], source: 'unavailable' };
  };
  const fallback = async (): Promise<SearchOutcome> => ({results: await wikipediaSearch(query), source: 'wikipedia'});
  return new Promise(resolve => {
    let remaining = 2;
    let empty: SearchOutcome = {results: [], source: 'unavailable'};
    const finish = (outcome: SearchOutcome) => {
      if (outcome.results.length) resolve(outcome);
      if (outcome.source !== 'unavailable') empty = outcome;
      if (--remaining === 0) resolve(empty);
    };
    for (const search of [primary, fallback]) {
      search().then(finish, () => finish({results: [], source:'unavailable'}));
    }
  });
}

export function localRevision(transcript: string): string {
  return extractRevisionPoints(transcript).map(point => '• ' + point).join('\n');
}

export async function generateRevision(transcript: string): Promise<{summary:string;source:'ai'|'local'}> {
  try {
    const response = await summariseLesson(transcript);
    if (['groq','gemini'].includes(response.source) && typeof response.summary==='string' && response.summary.trim()) {
      return {summary:response.summary.trim(),source:'ai'};
    }
  } catch { /* Offline revision is still available. */ }
  return {summary:localRevision(transcript),source:'local'};
}


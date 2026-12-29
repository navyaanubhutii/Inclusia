/** Extractive revision notes: no network, invented facts, or padded duplicate bullets. */
const STOP_WORDS = new Set('the a an and or but to of in on is are was were be been being for by at from with as it its this that these those they them we our you your i my he she his her can could would will should may might has have had do does did not so if then than when where what which who how'.split(' '));
const words = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(word => word.length > 2 && !STOP_WORDS.has(word));

export function extractRevisionPoints(transcript: string, limit = 5): string[] {
  const candidates = transcript.split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}\p{N}])/u)
    .map(part => part.replace(/^\s*(?:[•*–-]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim())
    .filter(part => /[\p{L}\p{N}]/u.test(part));
  const seen = new Set<string>();
  const unique = candidates.filter(part => {
    const key = part.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const frequency = new Map<string, number>();
  unique.forEach(part => new Set(words(part)).forEach(word => frequency.set(word, (frequency.get(word) || 0) + 1)));
  const ranked = unique.map((part, index) => {
    const tokens = words(part);
    const score = tokens.reduce((sum, word) => sum + (frequency.get(word) || 1), 0) / Math.sqrt(Math.max(tokens.length, 1));
    return { part, index, score };
  });
  return ranked.sort((a,b) => b.score-a.score || a.index-b.index).slice(0,limit)
    .sort((a,b) => a.index-b.index).map(({part}) => part);
}

export function revisionTranscript(notes: string[], current: string, board: string): string {
  return [...new Set([...notes, current, board].map(text => text.trim()).filter(Boolean))].join('\n').slice(-20000);
}

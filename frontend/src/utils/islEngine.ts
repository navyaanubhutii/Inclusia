/**
 * Inclusia ISL NLP Pipeline
 * Converts natural English/Hindi sentences to Subject-Object-Verb (SOV) ISL gloss and gesture sequences.
 */

import { lookupWord, fingerspell, HINDI_TO_ENGLISH, GestureFrame } from './islDict';

const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am',
  "i've": 'i have',
  "i'll": 'i will',
  "i'd": 'i would',
  "you're": 'you are',
  "you've": 'you have',
  "you'll": 'you will',
  "you'd": 'you would',
  "he's": 'he is',
  "she's": 'she is',
  "it's": 'it is',
  "we're": 'we are',
  "we've": 'we have',
  "we'll": 'we will',
  "they're": 'they are',
  "they've": 'they have',
  "they'll": 'they will',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "won't": 'will not',
  "wouldn't": 'would not',
  "can't": 'cannot',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "hadn't": 'had not',
  "there's": 'there is',
  "that's": 'that is',
  "what's": 'what is',
  "let's": 'let us',
  "who's": 'who is',
};

const FILLERS = new Set([
  'um', 'uh', 'er', 'ah', 'oh', 'hmm', 'well', 'like', 'else',
  'anyway', 'basically', 'literally', 'actually', 'really', 'very',
  'quite', 'rather', 'somewhat', 'maybe', 'perhaps', 'probably',
  'kind', 'sort', 'mean', 'guess', 'suppose',
]);

const STOPWORDS_EN = new Set([
  'the', 'a', 'an',
  'is', 'are', 'was', 'were', 'am', 'be', 'been', 'being',
  'do', 'does', 'did', 'have', 'has', 'had', 'will', 'would',
  'can', 'could', 'may', 'might', 'shall', 'should',
  'to', 'of', 'in', 'at', 'on', 'for', 'with', 'by', 'from', 'about',
  'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'between', 'among', 'upon',
  'and', 'or', 'but', 'so', 'yet', 'nor', 'although', 'though',
  'because', 'since', 'while', 'if', 'unless', 'until',
  'this', 'that', 'these', 'those', 'its', 'their',
  'then', 'than', 'too', 'also', 'just', 'only', 'even',
  'already', 'still', 'again', 'never',
]);

const PRONOUN_MAP: Record<string, string> = {
  i: 'ME',
  me: 'ME',
  my: 'MY',
  myself: 'ME',
  you: 'YOU',
  your: 'YOUR',
  yourself: 'YOU',
  he: 'HE',
  him: 'HIM',
  his: 'HIS',
  she: 'SHE',
  her: 'HER',
  we: 'WE',
  us: 'US',
  our: 'OUR',
  they: 'THEY',
  them: 'THEM',
  it: 'IT',
};

const TIME_WORDS = new Set([
  'today', 'tomorrow', 'yesterday', 'morning', 'afternoon', 'evening',
  'night', 'now', 'soon', 'later', 'always', 'sometimes', 'often',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
  'week', 'month', 'year', 'hour', 'minute', 'second', 'daily',
]);

const WH_WORDS = new Set(['what', 'who', 'where', 'when', 'why', 'how', 'which', 'whom']);

export function expandContractions(text: string): string {
  let t = text.toLowerCase();
  for (const [contraction, expanded] of Object.entries(CONTRACTIONS)) {
    t = t.replace(new RegExp(`\\b${contraction.replace(/'/g, "'?")}\\b`, 'g'), expanded);
  }
  return t;
}

export interface ISLProcessedSentence {
  original: string;
  tokens: string[];
  gloss: string;
  frames: GestureFrame[];
}

/**
 * Heuristic SVO -> SOV reordering for simple classroom sentences.
 * Example: "The teacher reads a book" -> "TEACHER BOOK READ"
 */
export function reorderToSOV(words: string[]): string[] {
  if (words.length <= 2) return words;

  // Separate time words (go to start) and wh-words (go to end)
  const timeTokens: string[] = [];
  const whTokens: string[] = [];
  const contentTokens: string[] = [];

  for (const w of words) {
    const lower = w.toLowerCase();
    if (TIME_WORDS.has(lower)) {
      timeTokens.push(w);
    } else if (WH_WORDS.has(lower)) {
      whTokens.push(w);
    } else {
      contentTokens.push(w);
    }
  }

  // If we have at least 3 content tokens, attempt simple SVO -> SOV
  // Typical: Subject (idx 0), Verb (idx 1), Object (idx 2...)
  // We move the verb token to the end of the content group.
  let orderedContent = contentTokens;
  if (contentTokens.length >= 3) {
    const subject = contentTokens[0];
    const verb = contentTokens[1];
    const object = contentTokens.slice(2);
    orderedContent = [subject, ...object, verb];
  }

  return [...timeTokens, ...orderedContent, ...whTokens];
}

/**
 * Process raw input into full ISL structure:
 * Tokenised, transliterated if Hinglish, contractions expanded,
 * stopwords/fillers removed, reordered to SOV, mapped to gloss & gesture frames.
 */
export function processSentenceToISL(sentence: string): ISLProcessedSentence {
  const original = sentence.trim();
  if (!original) {
    return { original: '', tokens: [], gloss: '', frames: [] };
  }

  const expanded = expandContractions(original);
  // Split on punctuation and whitespace
  const rawWords = expanded
    .replace(/[^\w\s\u0900-\u097F]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const filteredWords: string[] = [];

  for (const w of rawWords) {
    const lower = w.toLowerCase();
    if (FILLERS.has(lower) || STOPWORDS_EN.has(lower)) {
      continue;
    }
    // Check Hindi transliteration
    const translated = HINDI_TO_ENGLISH[lower] || lower;
    const glossWord = PRONOUN_MAP[translated] || translated.toUpperCase();
    filteredWords.push(glossWord);
  }

  const sovTokens = reorderToSOV(filteredWords);
  const gloss = sovTokens.join(' ');

  // Generate gesture frames
  const frames: GestureFrame[] = [];
  for (const token of sovTokens) {
    const directWord = lookupWord(token);
    if (directWord) {
      frames.push({ ...directWord, word: token });
    } else {
      const letters = fingerspell(token);
      letters.forEach((letter) => {
        frames.push({ ...letter, word: token });
      });
    }
  }

  return {
    original,
    tokens: sovTokens,
    gloss,
    frames,
  };
}

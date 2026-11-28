/**
 * Braille chord -> character mapping for the virtual Perkins keyboard.
 * Physical keys mapping:
 * - Left Hand: S (Dot 3), D (Dot 2), F (Dot 1)
 * - Right Hand: J (Dot 4), K (Dot 5), L (Dot 6)
 *
 * Keys are sorted bitmasks (6-bit):
 * bit0=dot1, bit1=dot2, bit2=dot3, bit3=dot4, bit4=dot5, bit5=dot6
 *
 * Grade 1 English Braille (Unified English Braille, Grade 1 subset)
 */

export const KEY_TO_DOT: Record<string, number> = {
  s: 3,  // Dot 3 (Ring finger)
  d: 2,  // Dot 2 (Middle finger)
  f: 1,  // Dot 1 (Index finger)
  j: 4,  // Dot 4 (Index finger)
  k: 5,  // Dot 5 (Middle finger)
  l: 6,  // Dot 6 (Ring finger)
};

/** Convert an array of active dot numbers (1-6) to a 6-bit bitmask */
export function dotsToBitmask(dots: number[]): number {
  return dots.reduce((mask, dot) => mask | (1 << (dot - 1)), 0);
}

/** Sorted set of pressed key chars -> bitmask */
export function keysToBitmask(keys: Set<string>): number {
  const dots: number[] = [];
  for (const key of keys) {
    const dot = KEY_TO_DOT[key.toLowerCase()];
    if (dot) dots.push(dot);
  }
  return dotsToBitmask(dots);
}

/**
 * Grade 1 English Braille lookup table.
 * Keys are 6-bit bitmasks (dots 1-6, lsb=dot1).
 */
export const BRAILLE_MAP: Record<number, string> = {
  // Letters A-Z
  0b000001: 'a',  // dot 1
  0b000011: 'b',  // dots 1,2
  0b001001: 'c',  // dots 1,4
  0b011001: 'd',  // dots 1,4,5
  0b010001: 'e',  // dots 1,5
  0b001011: 'f',  // dots 1,2,4
  0b011011: 'g',  // dots 1,2,4,5
  0b010011: 'h',  // dots 1,2,5
  0b001010: 'i',  // dots 2,4
  0b011010: 'j',  // dots 2,4,5
  0b000101: 'k',  // dots 1,3
  0b000111: 'l',  // dots 1,2,3
  0b001101: 'm',  // dots 1,3,4
  0b011101: 'n',  // dots 1,3,4,5
  0b010101: 'o',  // dots 1,3,5
  0b001111: 'p',  // dots 1,2,3,4
  0b011111: 'q',  // dots 1,2,3,4,5
  0b010111: 'r',  // dots 1,2,3,5
  0b001110: 's',  // dots 2,3,4
  0b011110: 't',  // dots 2,3,4,5
  0b100101: 'u',  // dots 1,3,6
  0b100111: 'v',  // dots 1,2,3,6
  0b111010: 'w',  // dots 2,4,5,6
  0b101101: 'x',  // dots 1,3,4,6
  0b111101: 'y',  // dots 1,3,4,5,6
  0b110101: 'z',  // dots 1,3,5,6

  // Punctuation (UEB Grade 1)
  0b000010: ',',  // dot 2 (comma)
  0b000110: ';',  // dots 2,3 (semicolon)
  0b010010: ':',  // dots 2,5 (colon)
  0b110010: '.',  // dots 2,5,6 (period)
  0b010110: '!',  // dots 2,3,5 (exclamation)
  0b100110: '?',  // dots 2,3,6 (question mark)
  0b000100: "'",  // dot 3 (apostrophe)
  0b100100: '-',  // dots 3,6 (hyphen)

  // Space = no dots = 0b000000
  0b000000: ' ',
};

/** Translate a chord bitmask to a character. Returns null for unknown chords. */
export function chordToChar(bitmask: number): string | null {
  return BRAILLE_MAP[bitmask] ?? null;
}

/** Human-readable dot label for a bitmask (for ARIA announcements) */
export function bitmaskToLabel(bitmask: number): string {
  const dots: number[] = [];
  for (let i = 0; i < 6; i++) {
    if (bitmask & (1 << i)) dots.push(i + 1);
  }
  if (dots.length === 0) return 'space';
  return `dots ${dots.join('-')}`;
}

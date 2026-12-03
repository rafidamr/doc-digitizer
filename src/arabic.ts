/**
 * Helpers for comparing Arabic text from different readers (Claude, OCR, a proofreader).
 * Words are compared in two layers: the letters (the "skeleton") and the marks on each letter.
 */

/** Tanwīn, short vowels, shadda, sukūn, combining madda and hamza, and dagger alif. */
const MARK_CLASS = "\\u064B-\\u0655\\u0670";
const LETTER_CLASS = "\\u0621-\\u063A\\u0641-\\u064A\\u0671-\\u06D3\\u06FA-\\u06FC";

const WORD = new RegExp(`[${LETTER_CLASS}][${LETTER_CLASS}${MARK_CLASS}]*`, "gu");
const MARK = new RegExp(`[${MARK_CLASS}]`, "u");
const MARKS = new RegExp(`[${MARK_CLASS}]`, "gu");

/** Puts Arabic text into one comparable form. */
export function normalizeArabic(text: string): string {
  return text
    .normalize("NFC") // composes hamza and madda forms and fixes the order of stacked marks
    .replace(/ـ/g, "") // tatweel is only a stretching stroke
    .replace(/ی/g, "ي") // Farsi yeh → Arabic yeh
    .replace(/ک/g, "ك") // keheh → kaf
    .replace(/ہ/g, "ه"); // heh goal → heh
}

export interface ArabicWord {
  text: string;
  start: number;
  end: number;
}

/** Arabic words in text that has already been through normalizeArabic, with their positions. */
export function findArabicWords(normalized: string): ArabicWord[] {
  return [...normalized.matchAll(WORD)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/**
 * The text with every HTML comment (the reader's `<!-- note: … -->`) blanked out.
 * Every other character keeps its position, so word positions still line up with the original.
 */
export function withoutNotes(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, (note) => note.replace(/[^\n]/g, " "));
}

/** The Arabic words of a page, leaving out any Arabic quoted in the reader's notes. */
export function arabicWords(text: string): string[] {
  return findArabicWords(normalizeArabic(withoutNotes(text))).map((w) => w.text);
}

/** The word's letters without any marks. */
export function skeleton(word: string): string {
  return word.replace(MARKS, "");
}

export interface LetterUnit {
  letter: string;
  marks: string;
}

/** Splits a word into letters, each with the marks printed on it. */
export function letterUnits(word: string): LetterUnit[] {
  const units: LetterUnit[] = [];
  for (const ch of word) {
    const last = units[units.length - 1];
    if (MARK.test(ch)) {
      if (last) last.marks += ch;
    } else {
      units.push({ letter: ch, marks: "" });
    }
  }
  for (const unit of units) unit.marks = [...unit.marks].sort().join("");
  return units;
}

/** For two words with the same letters: how many letters carry different marks. */
export function markDifferences(a: string, b: string): number {
  const ua = letterUnits(a);
  const ub = letterUnits(b);
  if (ua.length !== ub.length) throw new Error("markDifferences needs two words with the same letters");
  let differences = 0;
  for (let i = 0; i < ua.length; i++) {
    if (ua[i]?.marks !== ub[i]?.marks) differences++;
  }
  return differences;
}

export function letterCount(word: string): number {
  return [...skeleton(word)].length;
}

export function levenshtein(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let previous = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const current = [i];
    for (let j = 1; j <= y.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[y.length] ?? 0;
}

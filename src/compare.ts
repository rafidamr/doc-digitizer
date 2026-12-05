import { align } from "./align";
import { findArabicWords, levenshtein, markDifferences, normalizeArabic, skeleton, withoutNotes } from "./arabic";

/**
 * Pairing cost for two Arabic words: 0 when the letters match, 1 when they are
 * similar, and more than two gaps when they are unrelated (so they stay unpaired).
 */
export function wordPairCost(a: string, b: string): number {
  const sa = skeleton(a);
  const sb = skeleton(b);
  if (sa === sb) return 0;
  const distance = levenshtein(sa, sb) / Math.max([...sa].length, [...sb].length, 1);
  return distance <= 0.5 ? 1 : 2.5;
}

export type FlagKind = "marks" | "letters" | "onlyClaude" | "onlyOcr" | "uncertain";

export interface Flag {
  kind: FlagKind;
  claude?: string;
  ocr?: string;
  /** Index of the flagged word among Claude's Arabic words on the page. */
  claudeIndex: number;
  /** Nearby words from Claude's reading, to help find the spot on the page. */
  context: string;
}

export interface Comparison {
  /** All Arabic words in Claude's reading. */
  claudeWords: number;
  /** Claude's words on mostly-Arabic lines: the only ones the OCR is compared against. */
  comparedWords: number;
  ocrWords: number;
  agreed: number;
  flags: Flag[];
}

/** Claude marks its own doubtful readings as ⟦?reading⟧. */
const DOUBT = /⟦\?([^⟧]*)⟧/g;

/**
 * Apple Vision never outputs alif waṣla (ٱ); it reads it as a plain alif. So against the OCR,
 * ٱ and ا count as the same letter. (Scoring against a proofread page keeps them distinct.)
 */
function asOcrSees(word: string): string {
  return word.replace(/ٱ/g, "ا");
}
const ARABIC_LETTER = /[ء-يٱ-ۓ]/g;
const LATIN_LETTER = /[A-Za-zÀ-ɏḀ-ỿ]/g;

/**
 * Whether a line is mostly Arabic script. Apple Vision reads such lines well, but it
 * garbles or drops Arabic words set inside English sentences.
 */
export function isMostlyArabic(line: string): boolean {
  const arabic = line.match(ARABIC_LETTER)?.length ?? 0;
  const latin = line.match(LATIN_LETTER)?.length ?? 0;
  return arabic > 0 && arabic >= latin;
}

/** Start and end positions of the mostly-Arabic lines in a text. */
function mostlyArabicSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  let start = 0;
  for (const line of text.split("\n")) {
    if (isMostlyArabic(line)) spans.push([start, start + line.length]);
    start += line.length + 1;
  }
  return spans;
}

/**
 * Lines up the Arabic words in Claude's reading and the OCR's, and flags every disagreement.
 * Only mostly-Arabic lines are compared; Claude's own doubts are flagged anywhere on the page.
 */
export function compareArabic(claudeText: string, ocrText: string): Comparison {
  // Arabic quoted in the reader's notes is not page text, so it is neither compared nor counted.
  const text = withoutNotes(normalizeArabic(claudeText));
  const claude = findArabicWords(text);
  const spans = mostlyArabicSpans(text);
  const compared = claude
    .map((word, index) => ({ ...word, index }))
    .filter((word) => spans.some(([start, end]) => word.start >= start && word.start < end));
  // With no mostly-Arabic lines in Claude's reading, the OCR's Arabic lines are
  // show-through or misreadings, so there is nothing to compare.
  const ocrLines = normalizeArabic(ocrText).split("\n").filter(isMostlyArabic).join("\n");
  const ocr = compared.length === 0 ? [] : findArabicWords(ocrLines).map((w) => w.text);
  const doubts = [...text.matchAll(DOUBT)].map((m) => [m.index, m.index + m[0].length] as const);
  const context = (i: number) =>
    claude
      .slice(Math.max(0, i - 3), i + 4)
      .map((w) => w.text)
      .join(" ");

  const doubtful = (i: number) => {
    const word = claude[i];
    return word !== undefined && doubts.some(([start, end]) => word.start >= start && word.start < end);
  };

  const flags: Flag[] = [];
  const flagged = new Set<number>();
  const flag = (f: Omit<Flag, "context">) => {
    flags.push({ ...f, context: context(f.claudeIndex) });
    flagged.add(f.claudeIndex);
  };
  // A word Claude marked as doubtful is reported as "uncertain" even when the OCR also
  // disagrees, so every one of Claude's doubts is counted; the OCR's reading stays on the flag.
  const disagreement = (kind: FlagKind, claudeIndex: number): FlagKind =>
    doubtful(claudeIndex) ? "uncertain" : kind;

  let agreed = 0;
  let next = 0; // position in `compared` of the Claude word after the current point
  const indexAt = (i: number) => compared[Math.min(i, compared.length - 1)]?.index ?? 0;
  for (const step of align(
    compared.map((w) => asOcrSees(w.text)),
    ocr.map(asOcrSees),
    wordPairCost,
  )) {
    if (step.kind === "pair") {
      next = step.ai + 1;
      if (step.cost === 0 && markDifferences(step.a, step.b) === 0) agreed++;
      else {
        const claudeIndex = indexAt(step.ai);
        const kind = disagreement(step.cost === 0 ? "marks" : "letters", claudeIndex);
        flag({ kind, claude: compared[step.ai]?.text, ocr: ocr[step.bi], claudeIndex });
      }
    } else if (step.kind === "onlyA") {
      next = step.ai + 1;
      const claudeIndex = indexAt(step.ai);
      flag({ kind: disagreement("onlyClaude", claudeIndex), claude: compared[step.ai]?.text, claudeIndex });
    } else {
      // A word only the OCR saw: Claude may have skipped it here.
      flag({ kind: "onlyOcr", ocr: ocr[step.bi], claudeIndex: indexAt(next) });
    }
  }

  claude.forEach((word, i) => {
    if (doubtful(i) && !flagged.has(i)) flag({ kind: "uncertain", claude: word.text, claudeIndex: i });
  });
  flags.sort((x, y) => x.claudeIndex - y.claudeIndex);
  return { claudeWords: claude.length, comparedWords: compared.length, ocrWords: ocr.length, agreed, flags };
}

/** Claude word positions a reviewer would look at, given a page's flags. */
export function flaggedPositions(comparison: Comparison): Set<number> {
  const positions = new Set<number>();
  for (const f of comparison.flags) {
    positions.add(f.claudeIndex);
    if (f.kind === "onlyOcr") positions.add(f.claudeIndex - 1);
  }
  return positions;
}

import { align } from "./align";
import { arabicWords, letterCount, levenshtein, markDifferences, skeleton } from "./arabic";
import { wordPairCost } from "./compare";

/** How closely a reader's Arabic matches the proofread text of a page. */
export interface Score {
  /** Words in the proofread text. */
  words: number;
  /** Words not reproduced exactly (letters and marks), including missing and extra words. */
  wordErrors: number;
  /** Letters in the proofread text. */
  letters: number;
  /** Letter edits needed: wrong, missing and extra letters. */
  letterErrors: number;
  /** Letters in words whose letters were read correctly, so their marks can be compared. */
  markLetters: number;
  /** Of those letters, how many carry different marks. */
  markErrors: number;
  /** Positions (among the reader's words) of words that are wrong or extra. */
  wrongAt: number[];
  /** Proofread words the reader left out. */
  missing: number;
}

export function emptyScore(): Score {
  return { words: 0, wordErrors: 0, letters: 0, letterErrors: 0, markLetters: 0, markErrors: 0, wrongAt: [], missing: 0 };
}

export function scoreArabic(truthText: string, readerText: string): Score {
  const truth = arabicWords(truthText);
  const reader = arabicWords(readerText);
  const score = emptyScore();
  score.words = truth.length;
  for (const word of truth) score.letters += letterCount(word);

  for (const step of align(truth, reader, wordPairCost)) {
    if (step.kind === "pair" && step.cost === 0) {
      score.markLetters += letterCount(step.a);
      const differences = markDifferences(step.a, step.b);
      score.markErrors += differences;
      if (differences > 0) {
        score.wordErrors++;
        score.wrongAt.push(step.bi);
      }
    } else if (step.kind === "pair") {
      score.letterErrors += levenshtein(skeleton(step.a), skeleton(step.b));
      score.wordErrors++;
      score.wrongAt.push(step.bi);
    } else if (step.kind === "onlyA") {
      score.letterErrors += letterCount(step.a);
      score.wordErrors++;
      score.missing++;
    } else {
      score.letterErrors += letterCount(step.b);
      score.wordErrors++;
      score.wrongAt.push(step.bi);
    }
  }
  return score;
}

export function addScores(total: Score, s: Score): Score {
  return {
    words: total.words + s.words,
    wordErrors: total.wordErrors + s.wordErrors,
    letters: total.letters + s.letters,
    letterErrors: total.letterErrors + s.letterErrors,
    markLetters: total.markLetters + s.markLetters,
    markErrors: total.markErrors + s.markErrors,
    wrongAt: [],
    missing: total.missing + s.missing,
  };
}

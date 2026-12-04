import { describe, expect, it } from "vitest";
import { arabicWords, letterUnits, levenshtein, markDifferences, normalizeArabic, skeleton } from "../src/arabic";

describe("normalizeArabic", () => {
  it("composes alef followed by a combining hamza into one letter", () => {
    expect(normalizeArabic("أ")).toBe("أ");
  });

  it("puts stacked marks in one order", () => {
    // ba + shadda + fatha and ba + fatha + shadda are the same written form
    expect(normalizeArabic("بَّ")).toBe(normalizeArabic("بَّ"));
  });

  it("removes tatweel and folds Persian look-alike letters", () => {
    expect(normalizeArabic("كـتاب")).toBe("كتاب");
    expect(normalizeArabic("کی")).toBe("كي");
  });
});

describe("arabicWords", () => {
  it("finds vowelled Arabic words in mixed text and skips numerals", () => {
    const words = arabicWords("1. أَنَا صَغِيرٌ (I am small) ٢- بَيْتٌ");
    expect(words).toEqual(["أَنَا", "صَغِيرٌ", "بَيْتٌ"].map(normalizeArabic));
  });
});

describe("letters and marks", () => {
  it("strips the marks from a word", () => {
    expect(skeleton("وَاسِعٌ")).toBe("واسع");
  });

  it("keeps each mark with its letter", () => {
    expect(letterUnits(normalizeArabic("رَبٌّ")).map((u) => u.letter)).toEqual(["ر", "ب"]);
  });

  it("counts letters whose marks differ", () => {
    expect(markDifferences("طَوِيلٌ", "طَوِيلْ")).toBe(1);
    expect(markDifferences("بَيْتٌ", "بَيْتٌ")).toBe(0);
    expect(markDifferences("طَوِيلٌ", "طويل")).toBe(3);
  });

  it("measures letter edit distance", () => {
    expect(levenshtein("كتاب", "كتاد")).toBe(1);
  });
});

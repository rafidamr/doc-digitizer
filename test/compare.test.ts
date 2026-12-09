import { describe, expect, it } from "vitest";
import { normalizeArabic } from "../src/arabic";
import { compareArabic, flaggedPositions } from "../src/compare";
import { scoreArabic } from "../src/score";

describe("compareArabic", () => {
  it("agrees when both readers see the same words", () => {
    const result = compareArabic("أَنْتَ رَجُلٌ", "١- أَنْتَ رَجُلٌ");
    expect(result.agreed).toBe(2);
    expect(result.flags).toEqual([]);
  });

  it("flags different marks, different letters and words only Claude saw", () => {
    const result = compareArabic("أَنْتَ رَجُلٌ كِتَابٌ جَدِيدٌ", "أَنْتَ رَجُلْ كِتَادٌ");
    expect(result.flags.map((f) => [f.kind, f.claudeIndex])).toEqual([
      ["marks", 1],
      ["letters", 2],
      ["onlyClaude", 3],
    ]);
    expect(result.agreed).toBe(1);
  });

  it("flags words only the OCR saw", () => {
    const result = compareArabic("بَيْتٌ", "بَيْتٌ كَبِيرٌ");
    expect(result.flags).toMatchObject([{ kind: "onlyOcr", ocr: normalizeArabic("كَبِيرٌ") }]);
    expect(flaggedPositions(result).has(0)).toBe(true);
  });

  it("flags Claude's own doubtful readings", () => {
    const result = compareArabic("بَيْتٌ ⟦?كَبِيرٌ⟧", "بَيْتٌ كَبِيرٌ");
    expect(result.flags.map((f) => [f.kind, f.claudeIndex])).toEqual([["uncertain", 1]]);
  });

  it("compares only mostly-Arabic lines, keeping word positions from the whole page", () => {
    const claude = "e.g. بَيْتٌ baitun, a house\n١ — أَنْتَ رَجُلٌ.";
    const ocr = "e.g. يت baitun, a house\n١ - أَنْتَ رَجُلْ.";
    const result = compareArabic(claude, ocr);
    expect(result.claudeWords).toBe(3);
    expect(result.comparedWords).toBe(2);
    expect(result.flags.map((f) => [f.kind, f.claudeIndex])).toEqual([["marks", 2]]);
  });

  it("treats alif waṣla as plain alif against the OCR, but still flags a hamza difference", () => {
    const result = compareArabic("وَٱلْبَحْرُ أَلشَّاىُ", "وَالْبَحْرُ اَلشَّاىُ");
    expect(result.flags.map((f) => [f.kind, f.claude])).toEqual([["letters", normalizeArabic("أَلشَّاىُ")]]);
    expect(result.agreed).toBe(1);
  });

  it("reports a doubtful word as uncertain even when the OCR reads it differently, keeping the OCR's reading", () => {
    const result = compareArabic("بَيْتٌ ⟦?كَبِيرٌ⟧", "بَيْتٌ كَثِيرٌ");
    expect(result.flags.map((f) => [f.kind, f.claudeIndex, f.ocr])).toEqual([["uncertain", 1, "كَثِيرٌ"]]);
  });

  it("leaves out Arabic quoted in the reader's notes, including doubt markers there", () => {
    const claude = "١ — أَنْتَ رَجُلٌ.\n<!-- note: رَجُلٌ and أَنْتَ and ⟦?كَلْبٌ⟧ were checked at 8× -->";
    const result = compareArabic(claude, "١ - أَنْتَ رَجُلٌ.");
    expect(result.claudeWords).toBe(2);
    expect(result.flags).toEqual([]);
    expect(result.agreed).toBe(2);
  });

  it("ignores the OCR's Arabic lines when Claude found no Arabic lines on the page", () => {
    const result = compareArabic("The pronoun هُوَ huwa, he.", "تلب لباأ ملي مله");
    expect(result.flags).toEqual([]);
  });
});

describe("scoreArabic", () => {
  it("scores only the page text, not Arabic quoted in notes", () => {
    const score = scoreArabic("أَنْتَ\n<!-- note: بَيْتٌ -->", "أَنْتَ\n<!-- note: كَلْبٌ قَدِيمٌ -->");
    expect(score).toMatchObject({ words: 1, wordErrors: 0, missing: 0, wrongAt: [] });
  });

  it("counts word, letter and mark errors against the proofread text", () => {
    const score = scoreArabic("أَنْتَ رَجُلٌ طَوِيلٌ", "أَنْتَ رَجُلْ طَوِيلٌ");
    expect(score).toMatchObject({
      words: 3,
      wordErrors: 1,
      letters: 10,
      letterErrors: 0,
      markLetters: 10,
      markErrors: 1,
      wrongAt: [1],
      missing: 0,
    });
  });

  it("counts missing words as letter errors", () => {
    const score = scoreArabic("بَيْتٌ كَبِيرٌ", "بَيْتٌ");
    expect(score).toMatchObject({ words: 2, wordErrors: 1, letterErrors: 4, missing: 1 });
  });
});

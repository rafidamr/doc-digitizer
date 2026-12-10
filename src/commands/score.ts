import { type Comparison, flaggedPositions } from "../compare";
import { type Score, addScores, emptyScore, scoreArabic } from "../score";
import { percent, printTable } from "../table";
import type { Workspace } from "../workspace";
import { arabicOcrLanguage } from "./compare";

/**
 * Measures Claude's and the OCR's error rates against proofread pages in review/,
 * and how many of Claude's errors the comparison flags would have caught.
 */
export function score(workspace: Workspace, pages?: string): void {
  const language = arabicOcrLanguage(workspace);
  let claudeTotal = emptyScore();
  let ocrTotal = emptyScore();
  let claudeWrong = 0;
  let caught = 0;
  let flaggedWords = 0;
  let claudeWords = 0;
  const rows: (string | number)[][] = [];

  const rates = (s: Score) => [percent(s.letterErrors, s.letters), percent(s.markErrors, s.markLetters), percent(s.wordErrors, s.words)];

  for (const record of workspace.select(pages)) {
    const truth = workspace.readText("review", `${record.id}.md`);
    if (truth === undefined) continue;
    const claudeText = workspace.readText("claude", `${record.id}.md`) ?? "";
    const ocrText = workspace.readText("ocr", `${record.id}.${language}.txt`) ?? "";
    const claude = scoreArabic(truth, claudeText);
    const ocr = scoreArabic(truth, ocrText);
    claudeTotal = addScores(claudeTotal, claude);
    ocrTotal = addScores(ocrTotal, ocr);

    const comparison = workspace.readJson<Comparison>("compare", `${record.id}.json`);
    if (comparison) {
      const flagged = flaggedPositions(comparison);
      claudeWrong += claude.wrongAt.length;
      caught += claude.wrongAt.filter((i) => flagged.has(i)).length;
      flaggedWords += flagged.size;
      claudeWords += comparison.claudeWords;
    }
    rows.push([record.id, claude.words, ...rates(claude), ...rates(ocr)]);
  }

  if (rows.length === 0) {
    console.log(`No proofread pages yet. Put corrected copies of claude/<page>.md into ${workspace.path("review")}`);
    return;
  }
  printTable(
    ["page", "words", "Claude letters", "Claude marks", "Claude words", "OCR letters", "OCR marks", "OCR words"],
    [...rows, ["all", claudeTotal.words, ...rates(claudeTotal), ...rates(ocrTotal)]],
  );
  console.log(
    "\nError rates: letters = wrong, missing or extra letters per proofread letter; marks = letters with wrong vowel signs, " +
      "among words whose letters were right; words = words not reproduced exactly.",
  );
  if (claudeWords > 0) {
    console.log(
      `Comparison flags caught ${caught} of Claude's ${claudeWrong} wrong word(s) (${percent(caught, claudeWrong)}), ` +
        `while flagging ${percent(flaggedWords, claudeWords)} of all words for review.`,
    );
  }
}

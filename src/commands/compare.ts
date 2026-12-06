import { type Comparison, compareArabic } from "../compare";
import { percent, printTable } from "../table";
import type { Workspace } from "../workspace";

export function arabicOcrLanguage(workspace: Workspace): string {
  const language = workspace.config.ocrLanguages.find((l) => /^ar/.test(l));
  if (!language) throw new Error(`book.json needs an Arabic OCR language (such as "ar-SA") to compare Arabic text`);
  return language;
}

/** Flags every Arabic word where Claude's reading and the OCR disagree. */
export function compare(workspace: Workspace, pages?: string): void {
  const language = arabicOcrLanguage(workspace);
  const rows: (string | number)[][] = [];
  const totals = { words: 0, compared: 0, agreed: 0, flags: 0 };
  for (const record of workspace.select(pages)) {
    const claude = workspace.readText("claude", `${record.id}.md`);
    const ocr = workspace.readText("ocr", `${record.id}.${language}.txt`);
    if (claude === undefined || ocr === undefined) {
      rows.push([record.id, claude === undefined ? "no Claude reading" : "no OCR", "", "", "", "", "", "", ""]);
      continue;
    }
    const result: Comparison = compareArabic(claude, ocr);
    workspace.writeJson(result, "compare", `${record.id}.json`);
    const count = (kind: string) => result.flags.filter((f) => f.kind === kind).length;
    rows.push([
      record.id,
      result.claudeWords,
      result.comparedWords,
      percent(result.agreed, result.comparedWords),
      count("marks"),
      count("letters"),
      count("onlyClaude"),
      count("onlyOcr"),
      count("uncertain"),
    ]);
    totals.words += result.claudeWords;
    totals.compared += result.comparedWords;
    totals.agreed += result.agreed;
    totals.flags += result.flags.length;
  }
  printTable(
    ["page", "Arabic words", "compared", "agree", "marks", "letters", "only Claude", "only OCR", "unsure"],
    rows,
  );
  console.log(
    `\n${totals.words} Arabic words. ${totals.compared} sit on mostly-Arabic lines and were checked against the OCR; ` +
      `the two agree on ${percent(totals.agreed, totals.compared)} of those. ` +
      `${totals.flags} flag(s) to review. Details are in ${workspace.path("compare")}`,
  );
}

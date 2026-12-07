import { printTable } from "../table";
import { type Workspace, printedPageNumber } from "../workspace";

/** Shows which steps are done for each page. */
export function status(workspace: Workspace, pages?: string): void {
  const records = workspace.select(pages);
  const yes = (done: boolean) => (done ? "✓" : "·");
  printTable(
    ["page", "printed", ...workspace.config.ocrLanguages.map((l) => `OCR ${l}`), "Claude", "compared", "proofread"],
    records.map((r) => [
      r.id,
      printedPageNumber(workspace.config, r) ?? "",
      ...workspace.config.ocrLanguages.map((l) => yes(workspace.exists("ocr", `${r.id}.${l}.json`))),
      yes(workspace.exists("claude", `${r.id}.md`)),
      yes(workspace.exists("compare", `${r.id}.json`)),
      yes(workspace.exists("review", `${r.id}.md`)),
    ]),
  );
}

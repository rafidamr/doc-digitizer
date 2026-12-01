import { chunks, mactools } from "../native";
import { type OcrPage, isRightToLeft, orderRows } from "../ocrLines";
import type { Workspace } from "../workspace";

/** Reads page images with Apple Vision, one pass per language in book.json. */
export async function ocr(workspace: Workspace, pages?: string, force = false): Promise<void> {
  const records = workspace.select(pages);
  for (const language of workspace.config.ocrLanguages) {
    const todo = force ? records : records.filter((r) => !workspace.exists("ocr", `${r.id}.${language}.json`));
    if (todo.length === 0) {
      console.log(`OCR ${language}: already done for these pages (use --force to redo)`);
      continue;
    }
    let done = 0;
    for (const chunk of chunks(todo, 10)) {
      const results = await mactools<OcrPage[]>(["ocr", language, ...chunk.map((r) => workspace.path("pages", r.file))]);
      results.forEach((result, i) => {
        const record = chunk[i];
        if (!record) return;
        // One text line per printed row, so a vocabulary row's columns stay together.
        const rows = orderRows(result.lines, isRightToLeft(language));
        workspace.writeJson({ page: record.id, language, lines: rows.flat() }, "ocr", `${record.id}.${language}.json`);
        const text = rows.map((row) => row.map((l) => l.text).join("  ")).join("\n");
        workspace.writeText(`${text}\n`, "ocr", `${record.id}.${language}.txt`);
      });
      done += chunk.length;
      console.log(`OCR ${language}: ${done}/${todo.length} page(s)`);
    }
  }
}

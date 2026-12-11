import { systemPrompt } from "../claude";
import { mactools } from "../native";
import type { OcrLine } from "../ocrLines";
import type { Workspace } from "../workspace";

/**
 * Prints where each OCR line sits on a page (top, bottom, left and right as fractions),
 * so zoom strips can be aimed at the lines that carry Arabic.
 */
export function lines(workspace: Workspace, pageId: string, language?: string): void {
  const lang = language ?? workspace.config.ocrLanguages.find((l) => l.startsWith("en")) ?? workspace.config.ocrLanguages[0];
  const data = workspace.readJson<{ lines: OcrLine[] }>("ocr", `${pageId}.${lang}.json`);
  if (!data) throw new Error(`No ${lang} OCR for ${pageId}. Run "digitize ocr" first.`);
  const f = (n: number) => n.toFixed(3);
  for (const line of [...data.lines].sort((a, b) => a.box[1] - b.box[1])) {
    const [x, y, w, h] = line.box;
    console.log(`${f(y)}–${f(y + h)}  x ${f(x)}–${f(x + w)}  ${line.text}`);
  }
}

/** Prints the transcription rules for this book, as given to Claude through the API. */
export function prompt(workspace: Workspace): void {
  console.log(systemPrompt(workspace.config));
}

/**
 * Saves an enlarged part of a page image, for reading small vowel marks.
 * from and to are fractions of the page height (0 = top, 1 = bottom); left and
 * right are fractions of its width. A narrower crop is shown larger on screen.
 */
export async function zoom(
  workspace: Workspace,
  pageId: string,
  from: number,
  to: number,
  scale: number,
  left = 0,
  right = 1,
): Promise<void> {
  const record = workspace.pages().find((r) => r.id === pageId);
  if (!record) throw new Error(`No rendered page "${pageId}". Run "digitize status" to see page names.`);
  if (!(from >= 0 && to <= 1 && from < to)) throw new Error("--from and --to must be fractions with 0 ≤ from < to ≤ 1");
  if (!(left >= 0 && right <= 1 && left < right)) {
    throw new Error("--left and --right must be fractions with 0 ≤ left < right ≤ 1");
  }
  workspace.ensureDir("zoom");
  const pct = (n: number) => Math.round(n * 100);
  const across = left === 0 && right === 1 ? "" : `-x${pct(left)}-${pct(right)}`;
  const name = `${pageId}-${pct(from)}-${pct(to)}${across}.png`;
  const out = workspace.path("zoom", name);
  const result = await mactools<{ width: number; height: number }>([
    "crop",
    workspace.path("pages", record.file),
    out,
    "--rect",
    `${left},${from},${right - left},${to - from}`,
    "--scale",
    String(scale),
  ]);
  console.log(`${out} (${result.width}x${result.height})`);
}

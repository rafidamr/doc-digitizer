import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type BookConfig, type Side, parseConfig } from "./config";

/** One page image: a whole PDF page, or one half of a two-page spread. */
export interface PageRecord {
  id: string;
  pdfPage: number;
  side: Side;
  file: string;
  width: number;
  height: number;
}

export function pageId(pdfPage: number, side: Side): string {
  return `p${String(pdfPage).padStart(4, "0")}${side}`;
}

/** Parses "16-18,20" into a set of PDF page numbers. */
export function parsePageList(spec: string): Set<number> {
  const pages = new Set<number>();
  for (const part of spec.split(",")) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (!m) throw new Error(`Bad page list: "${part}"`);
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (to < from) throw new Error(`Bad page range: "${part}"`);
    for (let n = from; n <= to; n++) pages.add(n);
  }
  return pages;
}

/** The number printed on a page, worked out from book.json's page-number anchor. */
export function printedPageNumber(config: BookConfig, page: Pick<PageRecord, "pdfPage" | "side">): number | undefined {
  const anchor = config.pageNumbers;
  if (!anchor) return undefined;
  const sideIndex = (side: Side) => (side === "R" ? 1 : 0);
  const n =
    config.layout === "spread"
      ? anchor.number + 2 * (page.pdfPage - anchor.pdfPage) + sideIndex(page.side) - sideIndex(anchor.side)
      : anchor.number + (page.pdfPage - anchor.pdfPage);
  return n >= 1 ? n : undefined;
}

/**
 * A folder holding everything about one book: book.json, the page images,
 * the OCR and Claude readings, comparisons and proofread pages.
 */
export class Workspace {
  readonly dir: string;
  readonly config: BookConfig;

  constructor(dir: string) {
    this.dir = path.resolve(dir);
    const file = path.join(this.dir, "book.json");
    if (!existsSync(file)) throw new Error(`No book.json in ${this.dir}. Run "digitize init" first.`);
    this.config = parseConfig(JSON.parse(readFileSync(file, "utf8")));
  }

  static create(dir: string, config: BookConfig): Workspace {
    const abs = path.resolve(dir);
    const file = path.join(abs, "book.json");
    if (existsSync(file)) throw new Error(`${file} already exists`);
    mkdirSync(abs, { recursive: true });
    writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
    return new Workspace(abs);
  }

  get pdfPath(): string {
    return path.resolve(this.dir, this.config.pdf);
  }

  path(...parts: string[]): string {
    return path.join(this.dir, ...parts);
  }

  exists(...parts: string[]): boolean {
    return existsSync(this.path(...parts));
  }

  ensureDir(...parts: string[]): string {
    const dir = this.path(...parts);
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  readText(...parts: string[]): string | undefined {
    const file = this.path(...parts);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  }

  writeText(text: string, ...parts: string[]): void {
    const file = this.path(...parts);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }

  readJson<T>(...parts: string[]): T | undefined {
    const text = this.readText(...parts);
    return text === undefined ? undefined : (JSON.parse(text) as T);
  }

  writeJson(data: unknown, ...parts: string[]): void {
    this.writeText(`${JSON.stringify(data, null, 2)}\n`, ...parts);
  }

  /** Every rendered page, in book order. */
  pages(): PageRecord[] {
    return this.readJson<PageRecord[]>("pages", "manifest.json") ?? [];
  }

  savePages(records: PageRecord[]): void {
    const byId = new Map(this.pages().map((r) => [r.id, r]));
    for (const r of records) byId.set(r.id, r);
    const sorted = [...byId.values()].sort((a, b) => a.pdfPage - b.pdfPage || a.side.localeCompare(b.side));
    this.writeJson(sorted, "pages", "manifest.json");
  }

  /** Rendered pages, optionally limited to PDF pages such as "16-18". */
  select(spec?: string): PageRecord[] {
    const all = this.pages();
    if (all.length === 0) throw new Error(`No rendered pages yet. Run "digitize render" first.`);
    if (!spec) return all;
    const wanted = parsePageList(spec);
    const chosen = all.filter((r) => wanted.has(r.pdfPage));
    if (chosen.length === 0) throw new Error(`None of PDF pages ${spec} have been rendered yet.`);
    return chosen;
  }

  label(page: PageRecord): string {
    const printed = printedPageNumber(this.config, page);
    const side = page.side === "L" ? ", left half" : page.side === "R" ? ", right half" : "";
    return `PDF page ${page.pdfPage}${side}${printed ? `, printed page ${printed}` : ""}`;
  }
}

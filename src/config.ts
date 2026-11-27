/** Settings for one book, stored as book.json in the book's workspace folder. */

export type Layout = "spread" | "single";
/** Which half of a two-page spread a page image came from ("" when not split). */
export type Side = "" | "L" | "R";

/** Ties one PDF page to the number printed on it, so the other numbers can be worked out. */
export interface PageNumberAnchor {
  pdfPage: number;
  side: Side;
  number: number;
}

export interface BookConfig {
  id: string;
  title: string;
  /** Path to the PDF, relative to the workspace folder (or absolute). */
  pdf: string;
  /** "spread": each PDF page holds two book pages, which are split into left (L) and right (R). */
  layout: Layout;
  /** Render scale relative to the PDF's own size. */
  scale: number;
  /** Apple Vision recognition languages, such as "ar-SA" or "en-US". Each runs as its own pass. */
  ocrLanguages: string[];
  /** Book-specific hints given to Claude when it reads pages. */
  notes: string;
  pageNumbers?: PageNumberAnchor;
}

function isSide(value: unknown): value is Side {
  return value === "" || value === "L" || value === "R";
}

export function parseConfig(raw: unknown): BookConfig {
  if (typeof raw !== "object" || raw === null) throw new Error("book.json must contain an object");
  const r = raw as Record<string, unknown>;

  const text = (key: string, fallback?: string): string => {
    const value = r[key] ?? fallback;
    if (typeof value !== "string" || value === "") {
      throw new Error(`book.json: "${key}" must be a non-empty string`);
    }
    return value;
  };

  const layout = text("layout", "single");
  if (layout !== "spread" && layout !== "single") {
    throw new Error(`book.json: "layout" must be "spread" or "single"`);
  }

  const scale = r.scale ?? 2;
  if (typeof scale !== "number" || !(scale > 0 && scale <= 8)) {
    throw new Error(`book.json: "scale" must be a number above 0 and at most 8`);
  }

  const ocrLanguages = r.ocrLanguages ?? ["en-US"];
  if (!Array.isArray(ocrLanguages) || ocrLanguages.length === 0 || ocrLanguages.some((l) => typeof l !== "string")) {
    throw new Error(`book.json: "ocrLanguages" must be a non-empty list of language codes`);
  }

  let pageNumbers: PageNumberAnchor | undefined;
  if (r.pageNumbers !== undefined) {
    const p = r.pageNumbers as Record<string, unknown>;
    const side = p.side ?? "";
    if (typeof p.pdfPage !== "number" || typeof p.number !== "number" || !isSide(side)) {
      throw new Error(`book.json: "pageNumbers" must look like {"pdfPage": 5, "side": "R", "number": 1}`);
    }
    pageNumbers = { pdfPage: p.pdfPage, side, number: p.number };
  }

  return {
    id: text("id"),
    title: text("title"),
    pdf: text("pdf"),
    layout,
    scale,
    ocrLanguages: ocrLanguages as string[],
    notes: typeof r.notes === "string" ? r.notes : "",
    pageNumbers,
  };
}

/** Parses "5R=1" (PDF page 5, right half, is printed page 1) into an anchor. */
export function parseAnchor(spec: string): PageNumberAnchor {
  const m = /^(\d+)([LR]?)=(\d+)$/.exec(spec.trim());
  if (!m) throw new Error(`Bad --page-anchor "${spec}". Use a form like 5R=1 or 9=1.`);
  return { pdfPage: Number(m[1]), side: (m[2] ?? "") as Side, number: Number(m[3]) };
}

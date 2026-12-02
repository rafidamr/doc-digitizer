import { describe, expect, it } from "vitest";
import { parseAnchor, parseConfig } from "../src/config";
import { type OcrLine, orderLines } from "../src/ocrLines";
import { parsePageList, printedPageNumber } from "../src/workspace";

describe("printed page numbers", () => {
  const spread = parseConfig({
    id: "hn",
    title: "Test book",
    pdf: "book.pdf",
    layout: "spread",
    pageNumbers: parseAnchor("5R=1"),
  });

  it("works them out for two-page spreads", () => {
    expect(printedPageNumber(spread, { pdfPage: 5, side: "R" })).toBe(1);
    expect(printedPageNumber(spread, { pdfPage: 16, side: "L" })).toBe(22);
    expect(printedPageNumber(spread, { pdfPage: 16, side: "R" })).toBe(23);
    expect(printedPageNumber(spread, { pdfPage: 60, side: "L" })).toBe(110);
    expect(printedPageNumber(spread, { pdfPage: 2, side: "L" })).toBeUndefined();
  });

  it("works them out for single pages", () => {
    const single = parseConfig({ id: "k", title: "Key", pdf: "k.pdf", pageNumbers: parseAnchor("9=1") });
    expect(printedPageNumber(single, { pdfPage: 12, side: "" })).toBe(4);
  });
});

describe("parsePageList", () => {
  it("expands ranges", () => {
    expect([...parsePageList("16-18,20")]).toEqual([16, 17, 18, 20]);
  });

  it("rejects backwards ranges", () => {
    expect(() => parsePageList("18-16")).toThrow();
  });
});

describe("orderLines", () => {
  const line = (text: string, x: number, y: number): OcrLine => ({ text, confidence: 1, box: [x, y, 0.2, 0.02] });
  const lines = [line("left", 0.1, 0.5), line("right", 0.6, 0.505), line("top", 0.3, 0.1)];

  it("reads rows top to bottom, right to left for Arabic", () => {
    expect(orderLines(lines, true).map((l) => l.text)).toEqual(["top", "right", "left"]);
  });

  it("reads rows left to right for other languages", () => {
    expect(orderLines(lines, false).map((l) => l.text)).toEqual(["top", "left", "right"]);
  });
});

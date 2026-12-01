/** A line of text found by Apple Vision. box is [x, y, width, height] as fractions of the image, origin at top-left. */
export interface OcrLine {
  text: string;
  confidence: number;
  box: [number, number, number, number];
}

export interface OcrPage {
  file: string;
  language: string;
  width: number;
  height: number;
  lines: OcrLine[];
}

export function isRightToLeft(language: string): boolean {
  return /^(ar|ars|fa|he|ur)\b/.test(language);
}

/**
 * Groups lines into rows from top to bottom. Within a row, lines run
 * right to left for Arabic-script languages and left to right otherwise.
 */
export function orderRows(lines: readonly OcrLine[], rightToLeft: boolean): OcrLine[][] {
  const byTop = [...lines].sort((a, b) => a.box[1] - b.box[1]);
  const rows: OcrLine[][] = [];
  for (const line of byTop) {
    const row = rows[rows.length - 1];
    const first = row?.[0];
    const sameRow = first !== undefined && Math.abs(line.box[1] - first.box[1]) < 0.5 * Math.min(line.box[3], first.box[3]);
    if (row && sameRow) row.push(line);
    else rows.push([line]);
  }
  return rows.map((row) => row.sort((a, b) => (rightToLeft ? b.box[0] - a.box[0] : a.box[0] - b.box[0])));
}

/** Lines in reading order. */
export function orderLines(lines: readonly OcrLine[], rightToLeft: boolean): OcrLine[] {
  return orderRows(lines, rightToLeft).flat();
}

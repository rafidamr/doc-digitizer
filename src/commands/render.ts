import type { Side } from "../config";
import { chunks, mactools } from "../native";
import { type Workspace, pageId, parsePageList } from "../workspace";

interface RenderedPage {
  pdfPage: number;
  side: Side;
  file: string;
  width: number;
  height: number;
}

/** Renders PDF pages to PNG page images. Two-page spreads are split into left and right pages. */
export async function render(workspace: Workspace, pages?: string): Promise<void> {
  const info = await mactools<{ pageCount: number }>(["info", workspace.pdfPath]);
  const list = pages
    ? [...parsePageList(pages)].sort((a, b) => a - b)
    : Array.from({ length: info.pageCount }, (_, i) => i + 1);
  const outDir = workspace.ensureDir("pages");
  const split = workspace.config.layout === "spread" ? "halves" : "none";

  let images = 0;
  for (const chunk of chunks(list, 20)) {
    const rendered = await mactools<RenderedPage[]>([
      "render",
      workspace.pdfPath,
      outDir,
      "--pages",
      chunk.join(","),
      "--scale",
      String(workspace.config.scale),
      "--split",
      split,
    ]);
    workspace.savePages(rendered.map((r) => ({ ...r, id: pageId(r.pdfPage, r.side) })));
    images += rendered.length;
    console.log(`Rendered PDF pages ${chunk[0]}–${chunk[chunk.length - 1]} (${images} image(s) so far)`);
  }
  console.log(`Page images are in ${outDir}`);
}

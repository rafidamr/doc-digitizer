import { existsSync } from "node:fs";
import path from "node:path";
import { parseAnchor, parseConfig } from "../config";
import { Workspace } from "../workspace";

export interface InitOptions {
  pdf?: string;
  title?: string;
  id?: string;
  layout?: string;
  scale?: string;
  ocr?: string;
  notes?: string;
  pageAnchor?: string;
}

export function init(dir: string, options: InitOptions): void {
  if (!options.pdf || !options.title) throw new Error(`"init" needs --pdf and --title`);
  const workspaceDir = path.resolve(dir);
  const pdf = path.resolve(options.pdf);
  if (!existsSync(pdf)) throw new Error(`PDF not found: ${pdf}`);

  const config = parseConfig({
    id: options.id ?? path.basename(workspaceDir),
    title: options.title,
    pdf: path.relative(workspaceDir, pdf),
    layout: options.layout ?? "single",
    scale: options.scale === undefined ? 2 : Number(options.scale),
    ocrLanguages: (options.ocr ?? "en-US").split(",").map((l) => l.trim()),
    notes: options.notes ?? "",
    pageNumbers: options.pageAnchor ? parseAnchor(options.pageAnchor) : undefined,
  });
  const workspace = Workspace.create(workspaceDir, config);
  console.log(`Created ${workspace.path("book.json")}`);
}

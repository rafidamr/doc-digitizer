import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EFFORTS, type Effort } from "./claude";
import { compare } from "./commands/compare";
import { init } from "./commands/init";
import { ocr } from "./commands/ocr";
import { read } from "./commands/read";
import { render } from "./commands/render";
import { score } from "./commands/score";
import { status } from "./commands/status";
import { adopt } from "./commands/adopt";
import { lines, prompt, zoom } from "./commands/zoom";
import { Workspace } from "./workspace";

const HELP = `Book Digitizer: turns scanned books into proofread text.

Usage: pnpm digitize <command> <workspace> [options]

Commands:
  init <workspace> --pdf <file> --title <text>   Create a workspace for one book
       [--layout spread|single] [--scale 2] [--ocr ar-SA,en-US]
       [--page-anchor 5R=1] [--notes <text>] [--id <name>]
  render <workspace> [--pages 16-18]     Render PDF pages to page images
  ocr <workspace> [--pages 16-18]        Read pages with Apple Vision text recognition
  read <workspace> [--pages 16-18]       Read pages with Claude (asks the API; costs money)
       [--batch] [--collect] [--effort high] [--concurrency 3]
  compare <workspace> [--pages 16-18]    Flag words where Claude and the OCR disagree
  score <workspace> [--pages 16-18]      Error rates against proofread pages in review/
  status <workspace> [--pages 16-18]     Which steps are done for each page
  prompt <workspace>                     Print the transcription rules for this book
  zoom <workspace> --page p0017R --from 0.4 --to 0.7 [--left 0 --right 0.5] [--scale 2]
                                         Save an enlarged part of a page, to read small marks
  lines <workspace> --page p0017R [--lang en-US]
                                         Print each OCR line's position, to aim zoom strips
  adopt <workspace> [--pages 16-18]      Record readings written in a Claude Code session

--pages takes PDF page numbers, such as 16-18 or 9,10. Add --force to redo work.`;

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, "..", ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      pages: { type: "string" },
      pdf: { type: "string" },
      title: { type: "string" },
      id: { type: "string" },
      layout: { type: "string" },
      scale: { type: "string" },
      ocr: { type: "string" },
      notes: { type: "string" },
      "page-anchor": { type: "string" },
      batch: { type: "boolean" },
      collect: { type: "boolean" },
      effort: { type: "string" },
      concurrency: { type: "string" },
      force: { type: "boolean" },
      page: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      left: { type: "string" },
      right: { type: "string" },
      lang: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  const [command, dir] = positionals;
  if (!command || values.help) {
    console.log(HELP);
    return;
  }
  if (!dir) throw new Error(`"${command}" needs a workspace folder. Run with --help for usage.`);
  if (command === "init") {
    init(dir, { ...values, pageAnchor: values["page-anchor"] });
    return;
  }

  const workspace = new Workspace(dir);
  switch (command) {
    case "render":
      return render(workspace, values.pages);
    case "ocr":
      return ocr(workspace, values.pages, values.force);
    case "read": {
      const effort = (values.effort ?? "high") as Effort;
      if (!EFFORTS.includes(effort)) throw new Error(`--effort must be one of: ${EFFORTS.join(", ")}`);
      const concurrency = Number(values.concurrency ?? 3);
      if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error("--concurrency must be a whole number of 1 or more");
      return read(workspace, {
        pages: values.pages,
        batch: values.batch,
        collect: values.collect,
        force: values.force,
        effort,
        concurrency,
      });
    }
    case "compare":
      return compare(workspace, values.pages);
    case "score":
      return score(workspace, values.pages);
    case "status":
      return status(workspace, values.pages);
    case "prompt":
      return prompt(workspace);
    case "adopt":
      return adopt(workspace, values.pages);
    case "lines":
      if (!values.page) throw new Error(`"lines" needs --page, such as --page p0017R`);
      return lines(workspace, values.page, values.lang);
    case "zoom": {
      if (!values.page) throw new Error(`"zoom" needs --page, such as --page p0017R`);
      return zoom(
        workspace,
        values.page,
        Number(values.from ?? 0),
        Number(values.to ?? 1),
        Number(values.scale ?? 2),
        Number(values.left ?? 0),
        Number(values.right ?? 1),
      );
    }
    default:
      throw new Error(`Unknown command "${command}". Run with --help for usage.`);
  }
}

main().catch((error: unknown) => {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

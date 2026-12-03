import { existsSync, readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { type BatchPage, type Effort, type Reading, collectBatch, readPage, submitBatch } from "../claude";
import { mactools } from "../native";
import type { PageRecord, Workspace } from "../workspace";

export interface ReadOptions {
  pages?: string;
  batch?: boolean;
  collect?: boolean;
  force?: boolean;
  effort: Effort;
  concurrency: number;
}

interface BatchLog {
  id: string;
  pages: string[];
  effort: Effort;
  submittedAt: string;
  collectedAt?: string;
}

function save(workspace: Workspace, pageId: string, reading: Reading, seconds?: number): void {
  workspace.writeText(reading.text.endsWith("\n") ? reading.text : `${reading.text}\n`, "claude", `${pageId}.md`);
  const { text: _text, ...meta } = reading;
  workspace.writeJson({ ...meta, seconds, savedAt: new Date().toISOString() }, "claude", `${pageId}.json`);
}

function describe(pageId: string, reading: Reading): string {
  const warning = reading.stopReason === "end_turn" ? "" : `  ⚠ stopped early: ${reading.stopReason}`;
  return `${pageId}: ${reading.inputTokens} in / ${reading.outputTokens} out tokens, $${reading.costUsd.toFixed(3)}${warning}`;
}

/** The largest image side Claude reads without shrinking the image. */
const MAX_IMAGE_EDGE = 2576;

/** The JPEG sent to Claude for a page (made from the PNG page image on first use). */
async function jpegFor(workspace: Workspace, record: PageRecord): Promise<string> {
  const jpeg = workspace.path("upload", record.file.replace(/\.png$/, ".jpg"));
  if (!existsSync(jpeg)) {
    workspace.ensureDir("upload");
    await mactools(["jpeg", workspace.path("pages", record.file), jpeg, "--max-edge", String(MAX_IMAGE_EDGE)]);
  }
  return readFileSync(jpeg).toString("base64");
}

/** Runs tasks with at most `limit` running at once. */
async function pool<T>(items: readonly T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
  });
  await Promise.all(workers);
}

export async function read(workspace: Workspace, options: ReadOptions): Promise<void> {
  const client = new Anthropic();
  if (options.collect) return collect(workspace, client);

  const records = workspace
    .select(options.pages)
    .filter((r) => options.force || !workspace.exists("claude", `${r.id}.md`));
  if (records.length === 0) {
    console.log("Every selected page already has a Claude reading (use --force to read again).");
    return;
  }

  if (options.batch) {
    const pages: BatchPage[] = [];
    for (const record of records) {
      pages.push({ id: record.id, jpegBase64: await jpegFor(workspace, record), label: workspace.label(record) });
    }
    const id = await submitBatch(client, workspace.config, pages, options.effort);
    const log = workspace.readJson<BatchLog[]>("claude", "batches.json") ?? [];
    log.push({ id, pages: records.map((r) => r.id), effort: options.effort, submittedAt: new Date().toISOString() });
    workspace.writeJson(log, "claude", "batches.json");
    console.log(`Submitted batch ${id} with ${pages.length} page(s). Run "read --collect" later to save the results.`);
    return;
  }

  let total = 0;
  let failed = 0;
  await pool(records, options.concurrency, async (record) => {
    const started = Date.now();
    try {
      const reading = await readPage(
        client,
        workspace.config,
        await jpegFor(workspace, record),
        workspace.label(record),
        options.effort,
      );
      save(workspace, record.id, reading, Math.round((Date.now() - started) / 1000));
      total += reading.costUsd;
      console.log(describe(record.id, reading));
    } catch (error) {
      failed++;
      const reason =
        error instanceof Anthropic.APIError ? `API error ${error.status}: ${error.message}` : String(error);
      console.error(`${record.id}: failed (${reason})`);
    }
  });
  console.log(`Read ${records.length - failed} page(s) for $${total.toFixed(2)}${failed ? `; ${failed} failed` : ""}.`);
}

async function collect(workspace: Workspace, client: Anthropic): Promise<void> {
  const log = workspace.readJson<BatchLog[]>("claude", "batches.json") ?? [];
  const open = log.filter((b) => !b.collectedAt);
  if (open.length === 0) {
    console.log("No batches waiting to be collected.");
    return;
  }
  for (const entry of open) {
    const outcome = await collectBatch(client, entry.id);
    if (outcome.status === "pending") {
      console.log(`Batch ${entry.id}: still ${outcome.processingStatus} ${JSON.stringify(outcome.counts)}`);
      continue;
    }
    let total = 0;
    for (const [pageId, reading] of outcome.readings) {
      save(workspace, pageId, reading);
      total += reading.costUsd;
      console.log(describe(pageId, reading));
    }
    for (const [pageId, reason] of outcome.failures) console.error(`${pageId}: failed (${reason})`);
    entry.collectedAt = new Date().toISOString();
    console.log(`Batch ${entry.id}: saved ${outcome.readings.size} page(s) for $${total.toFixed(2)}.`);
  }
  workspace.writeJson(log, "claude", "batches.json");
}

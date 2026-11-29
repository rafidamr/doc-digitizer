import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));

/** The Swift helper built by "pnpm build:native". */
export const MACTOOLS = path.resolve(here, "..", "bin", "mactools");

/** Runs the macOS helper and parses its JSON output. */
export async function mactools<T>(args: string[]): Promise<T> {
  if (!existsSync(MACTOOLS)) {
    throw new Error(`The macOS helper isn't built yet. Run "pnpm build:native" first.`);
  }
  try {
    const { stdout } = await execFileAsync(MACTOOLS, args, { maxBuffer: 512 * 1024 * 1024 });
    return JSON.parse(stdout) as T;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(stderr || String(error));
  }
}

export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

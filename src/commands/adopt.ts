import { MODEL } from "../claude";
import type { Workspace } from "../workspace";

/**
 * Records Markdown readings that Claude wrote directly into claude/ during a
 * Claude Code session (no API call): normalizes them to NFC and writes the
 * matching claude/<page>.json metadata, so compare, score and status treat
 * them like API readings.
 */
export function adopt(workspace: Workspace, pages?: string): void {
  let adopted = 0;
  for (const record of workspace.select(pages)) {
    const text = workspace.readText("claude", `${record.id}.md`);
    if (text === undefined) continue;
    const normalized = text.normalize("NFC");
    if (normalized !== text) workspace.writeText(normalized, "claude", `${record.id}.md`);
    if (!workspace.exists("claude", `${record.id}.json`)) {
      workspace.writeJson(
        {
          model: MODEL,
          source: "claude-code-session",
          method: "Read in a Claude Code session from the page image, with enlarged strips for Arabic lines",
          stopReason: "end_turn",
          inputTokens: null,
          outputTokens: null,
          costUsd: 0,
          batch: false,
          savedAt: new Date().toISOString(),
        },
        "claude",
        `${record.id}.json`,
      );
    }
    adopted++;
  }
  console.log(`Adopted ${adopted} session reading(s).`);
}

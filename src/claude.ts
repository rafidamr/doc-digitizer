import Anthropic from "@anthropic-ai/sdk";
import type { BookConfig } from "./config";

export const MODEL = "claude-opus-5-5";
/** US$ per million tokens for claude-opus-5-5. The Batch API charges half. */
export const PRICE = { input: 4, output: 20 };
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

const MAX_TOKENS = 32000;

export function systemPrompt(book: BookConfig): string {
  return [
    "You transcribe scanned book pages into faithful Markdown, so the text can be proofread and reused.",
    "",
    `The book is "${book.title}".${book.notes ? ` ${book.notes}` : ""}`,
    "",
    "How to transcribe:",
    "- Write exactly what is printed, in reading order. Do not translate, summarise, modernise or correct anything, including mistakes in the book.",
    "- Write Arabic as Unicode Arabic in logical order, with every vowel sign and mark exactly as printed: fatḥa, ḍamma, kasra, sukūn, shadda, tanwīn, madda, hamza, waṣla and dagger alif. Do not add marks that are not printed, and do not drop marks that are. Keep numerals as printed (for example ١ ٢ ٣).",
    "- Keep every diacritic in Latin transliteration as printed (ā ī ū ḥ ṣ ḍ ṭ ẓ ʿ ʾ and so on).",
    "- Use Markdown headings for chapter and section titles, numbered lists for numbered paragraphs and sentences, and tables where text is set in columns, such as vocabulary lists.",
    "- Put the printed page number on the first line as <!-- page: N -->, and the running head, if there is one, as <!-- header: … -->.",
    "- Transcribe only this page's own dark print. Ignore faint grey text showing through from other pages (mirrored or not) and stray marks from the scan.",
    "- Where you are not sure of a reading, give your best reading wrapped as ⟦?reading⟧. Use ⟦illegible⟧ where nothing can be read.",
    "- Reply with the Markdown for this page only.",
  ].join("\n");
}

export interface Reading {
  text: string;
  model: string;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  batch: boolean;
}

export function costUsd(inputTokens: number, outputTokens: number, batch: boolean): number {
  return ((inputTokens * PRICE.input + outputTokens * PRICE.output) / 1e6) * (batch ? 0.5 : 1);
}

function prompt(label: string): string {
  return `Transcribe this page (${label}).`;
}

/** Reads one page now, streaming, with a server-side fallback model if the request is declined. */
export async function readPage(
  client: Anthropic,
  book: BookConfig,
  jpegBase64: string,
  label: string,
  effort: Effort,
): Promise<Reading> {
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort },
    system: systemPrompt(book),
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegBase64 } },
          { type: "text", text: prompt(label) },
        ],
      },
    ],
  });
  const message = await stream.finalMessage();
  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  const { input_tokens, output_tokens } = message.usage;
  return {
    text,
    model: message.model,
    stopReason: message.stop_reason,
    inputTokens: input_tokens,
    outputTokens: output_tokens,
    costUsd: costUsd(input_tokens, output_tokens, false),
    batch: false,
  };
}

export interface BatchPage {
  id: string;
  jpegBase64: string;
  label: string;
}

/** Submits pages to the Batch API (half price, results usually within an hour). */
export async function submitBatch(
  client: Anthropic,
  book: BookConfig,
  pages: BatchPage[],
  effort: Effort,
): Promise<string> {
  const batch = await client.messages.batches.create({
    requests: pages.map((page) => ({
      custom_id: page.id,
      params: {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        output_config: { effort },
        system: systemPrompt(book),
        messages: [
          {
            role: "user" as const,
            content: [
              {
                type: "image" as const,
                source: { type: "base64" as const, media_type: "image/jpeg" as const, data: page.jpegBase64 },
              },
              { type: "text" as const, text: prompt(page.label) },
            ],
          },
        ],
      },
    })),
  });
  return batch.id;
}

export type BatchOutcome =
  | { status: "pending"; processingStatus: string; counts: Record<string, number> }
  | { status: "ended"; readings: Map<string, Reading>; failures: Map<string, string> };

/** Fetches a batch's results once it has ended. */
export async function collectBatch(client: Anthropic, batchId: string): Promise<BatchOutcome> {
  const batch = await client.messages.batches.retrieve(batchId);
  if (batch.processing_status !== "ended") {
    return {
      status: "pending",
      processingStatus: batch.processing_status,
      counts: { ...batch.request_counts },
    };
  }
  const readings = new Map<string, Reading>();
  const failures = new Map<string, string>();
  for await (const result of await client.messages.batches.results(batchId)) {
    if (result.result.type === "succeeded") {
      const message = result.result.message;
      const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
      const { input_tokens, output_tokens } = message.usage;
      readings.set(result.custom_id, {
        text,
        model: message.model,
        stopReason: message.stop_reason,
        inputTokens: input_tokens,
        outputTokens: output_tokens,
        costUsd: costUsd(input_tokens, output_tokens, true),
        batch: true,
      });
    } else if (result.result.type === "errored") {
      failures.set(result.custom_id, `${result.result.error.type}: ${JSON.stringify(result.result.error)}`);
    } else {
      failures.set(result.custom_id, result.result.type);
    }
  }
  return { status: "ended", readings, failures };
}

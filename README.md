# Book Digitizer

Turns scanned books into proofread text. Each page is read twice, by Claude and by Apple's built-in text recognition. The words where the two readings disagree are flagged, so a proofreader can concentrate on those.

The digitizer runs on macOS only, because it uses Apple's PDF and Vision frameworks.

## Setup

```sh
pnpm install
pnpm build:native        # compiles the Swift helper in native/ into bin/mactools
cp .env.example .env     # then put your Anthropic API key in .env
```

## Workflow

Each book has its own workspace folder, which holds a `book.json` file. `--pages` takes PDF page numbers.

```sh
pnpm digitize init <workspace> --pdf <file.pdf> --title "…" \
  [--layout spread] [--ocr ar-SA,en-US] [--page-anchor 5R=1] [--notes "…"]
pnpm digitize render  <workspace> --pages 16-18   # PDF pages → page images; spreads are split into left and right
pnpm digitize ocr     <workspace> --pages 16-18   # Apple Vision, one pass per language
pnpm digitize read    <workspace> --pages 16-18   # Claude reads each page (uses the API, which costs money)
pnpm digitize read    <workspace> --batch         # the same through the Batch API, at half price
pnpm digitize read    <workspace> --collect       # save the results of finished batches
pnpm digitize compare <workspace> --pages 16-18   # flag words where Claude and the OCR disagree
pnpm digitize score   <workspace>                 # error rates against proofread pages in review/
pnpm digitize status  <workspace>
```

`--page-anchor 5R=1` means that the right half of PDF page 5 is printed page 1. The digitizer works out the other printed page numbers from that.

## Workspace layout

| Path | Contents |
|---|---|
| `book.json` | Book settings, including notes passed to Claude |
| `pages/` | Page images (PNG) and `manifest.json` |
| `ocr/` | Apple Vision results for each page and language (`.json` with line positions, `.txt` in reading order) |
| `upload/` | The JPEG copies sent to Claude |
| `claude/` | Claude's Markdown for each page, plus token and cost details |
| `compare/` | Flags for each page where Claude and the OCR disagree |
| `review/` | Proofread Markdown, one file per page. These are the ground truth for `score`. |

## Notes

- Claude calls use `claude-opus-5-5`. Direct calls have server-side refusal fallback turned on (`fallbacks: "default"`). The Batch API doesn't support fallback.
- Prices assumed for cost reports: US$4 per million input tokens and US$20 per million output tokens. Batch requests cost half.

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

## Reading pages in a Claude Code session (no API cost)

Claude Code can read the pages itself instead of calling the API. The output files are identical, so `compare`, `score` and `status` work unchanged.

1. Run `pnpm digitize status <workspace>` to find pages with no Claude reading yet.
2. Run `pnpm digitize prompt <workspace>` to see the transcription rules, and follow them exactly.
3. Open `pages/<page>.png` and read the whole page.
4. Run `pnpm digitize lines <workspace> --page <page>` to see where each text line sits.
5. Zoom every line that carries Arabic. Use half-page-width crops at scale 3: `zoom … --from 0.40 --to 0.62 --left 0 --right 0.55 --scale 3`, and the same with `--left 0.45 --right 1`. Keep each crop under about 0.3 of the page height.
   - A whole-page view or a full-width strip (about 1.6×) is not enough for this book. At that size you can't reliably tell hamza from fatha on the article, or tanwīn from a single vowel.
6. Write `claude/<page>.md`, then run `pnpm digitize adopt <workspace> --pages <n>` to record it.
7. When a batch is done, run `pnpm digitize compare <workspace>`. Recheck at high zoom any word where the OCR saw a different letter or mark, especially أ against ا at the start of a word.
   - Mark a reading you can't settle as `⟦?reading⟧` in the page text. `compare` counts every such word in the "unsure" column, even where the OCR also disagrees.
   - Explanations go in `<!-- note: … -->` comments. `compare` and `score` ignore the Arabic quoted in notes, so notes can cite words freely.

Conventions settled for Haywood & Nahmad (checked at about 3×):
- At the start of a phrase the article is printed either أَلْ (hamza) or اَلْ (fatha only). The book mixes the two on purpose (it says so on p. 11), so check each one.
- After another word the article has waṣla: ٱلْ.
- Final yā' is usually printed without dots (ى).
- The *Key*'s hand-lettered Arabic writes اَلْ (a straight fatha stroke) at the start of a sentence and ٱلْ (a blob-headed waṣla) after another word. The two marks look alike below about 8×.

## Measuring accuracy

1. Copy `claude/<page>.md` to `review/<page>.md`.
2. Correct the copy against the page image.
3. Run `score`.

`score` reports error rates for letters, vowel marks and whole words, for both readers. It also reports how many of Claude's mistakes the comparison flagged.

## Notes

- Claude calls use `claude-opus-5-5`. Direct calls have server-side refusal fallback turned on (`fallbacks: "default"`). The Batch API doesn't support fallback.
- Prices assumed for cost reports: US$4 per million input tokens and US$20 per million output tokens. Batch requests cost half.

# Book Digitizer

Turns scanned books into proofread text. Each page is read twice, by Claude and by Apple's built-in text recognition. The words where the two readings disagree are flagged, so a proofreader can concentrate on those.

The digitizer runs on macOS only, because it uses Apple's PDF and Vision frameworks.

## Setup

```sh
pnpm install
pnpm build:native        # compiles the Swift helper in native/ into bin/mactools
cp .env.example .env     # then put your Anthropic API key in .env
```

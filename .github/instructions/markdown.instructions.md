---
description: External documentation pointers for Markdown files.
applyTo: "**/*.{md,mdc}"
---

# Markdown syntax

Modern AI agents know standard markdown from training; this file doesn't re-document it. Use the official references when you need to confirm an edge case:

- [CommonMark spec](https://commonmark.org/) — the markdown baseline.
- [GitHub Flavored Markdown](https://github.github.com/gfm/) — the CommonMark superset GitHub renders.
- [MDC syntax](https://remark-mdc.nuxt.space/#syntax) — markdown-components extension (relevant only in Nuxt Content projects): inline `:components`, block `::components`, slots, props.

## HTML in markdown

Embedded HTML comments (`<!-- … -->`) follow the XML rule — no literal `--` inside the comment body. Watch for CSS variable names (`--brand_primary`), em-dash separators (`------`), and CLI flags (`--no-globs`). Full rule and rephrasing examples: [markup.instructions.md](markup.instructions.md).

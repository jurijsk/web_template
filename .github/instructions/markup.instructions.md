---
applyTo: "**/*.{vue,html,svg,xml}"
---
# HTML conventions

* Use semantic HTML elements (`<article>`, `<section>`, `<nav>`, `<figure>`, `<figcaption>`, `<header>`, `<footer>`, `<aside>`, `<main>`, `<details>`, `<summary>`) instead of generic `<div>` / `<span>` when the element has a clear role. Reference: https://developer.mozilla.org/en-US/curriculum/core/semantic-html/
* Heading hierarchy must be sequential — never skip levels (e.g. `<h2>` → `<h4>`).
* Prefer native interactive elements (`<button>`, `<a>`, `<details>`) over `div + click-handler` patterns for accessibility.
* Tables must have `<thead>` and use `<th scope="col|row">` for header cells.
* Images require meaningful `alt` text (empty `alt=""` only for purely decorative images).
* Use `v-html` sparingly — only for content that is trusted or sanitized before it reaches the template.
* **No `--` inside `<!-- ... -->` comments.** The literal two-character sequence `--` is illegal inside an XML comment body per the spec — most parsers either error or silently terminate the comment early. This affects `.html`, `.svg`, `.xml` files and `<template>` blocks in `.vue`. Common offenders: CSS custom-property names like `--brand_primary`, em-dash separators like `------`, CLI flags like `--no-globs`. Rephrase: ``\`--brand_primary\``` → "the brand_primary token"; ``\`--no-globs\``` → "with the no-globs flag". `//`-style comments in `.ts` / `.vue` `<script>` and Markdown body text are unaffected.

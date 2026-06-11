---
applyTo: "**/*.{css,vue,ts}"
---

# CSS / class-naming conventions

These apply to every CSS class and id we author, wherever it appears: `.css`
files, Vue `<template>`/`<style>` blocks, and CSS-in-JS strings.

## Naming

- **snake_case only.** No kebab-case. `.page_header`, not `.page-header`.
- **No BEM notation.** No `block__element` or `block--modifier`. Flatten the
  name into one snake_case token instead:
  - `nav__title` → `nav_title`
  - `nav__item--current` → `nav_item_current`
- **Semantic names** that describe what an element *is* or *does* (`.alert`,
  `.toc`, `.figure_caption`), not where it appears: a title inside a hero area
  is `.title`, not `.hero_title`.
- When the project's styles render inside pages it doesn't own (browser
  extensions, embeds, injected widgets), a short prefix derived from the
  project name — shortened, defined once — keeps class names from colliding
  with the host page's. Plain applications don't need one.
- **Custom properties** are also snake_case, named after the **CSS property**
  they configure, not a design-system metaphor: `--ns_font_size_min`, not
  `--ns_type_ramp_min`. Consumers should be able to guess the token from the
  property they're styling. Variant suffixes: `_min`, `_max`, `_base`.

## Selectors and nesting

- **Use native CSS nesting whenever reasonable.** Nest descendant and state
  rules under their parent instead of repeating the selector. Use `&` for
  pseudo-classes/elements and compound selectors. (Safe for modern evergreen
  browsers, which is the baseline here.)
- When possible use CSS type selectors (`h1`, `button`) over classes.

```css
.nav_link {
  color: inherit;
  &:hover { background: #f3f4f6; }
}
```

## Other rules

- **`break-word` is forbidden.** Never use `overflow-wrap: break-word` or
  `word-break: break-word` — no book or article breaks words mid-character, and
  neither should this UI. Fix the layout budget instead (more `min-width`, more
  horizontal space, shorter header). Use `overflow-wrap: normal` +
  `word-break: normal`; if you genuinely need a soft hyphen, use the `&shy;`
  entity or `hyphens: auto`.
- In `.vue` files default to `<style scoped>` for local concerns; global
  styles go in a dedicated global stylesheet.
- The repo-wide comments guideline (WHY not WHAT; test-pinned WHYs go with the
  test) applies in CSS too — no token-choice rationale comments; names are
  grep-discoverable.

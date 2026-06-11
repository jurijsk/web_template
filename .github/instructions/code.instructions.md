---
applyTo: "**/*.{vue,ts}"
---
# Project coding standards for TypeScript

* Avoid single-letter variable names; use semantic names instead.
* Use camelCase for variables and function names in TypeScript and Vue script blocks. Use PascalCase for types, interfaces, and classes.
* Do not add unnecessary comments. The code should explain itself — only add a comment when the *why* is non-obvious (hidden constraint, subtle invariant, surprising behavior). Never write comments that restate what the code already shows.
* When a comment documents a member — a top-level declaration (`const`/`function`/`class`), a class field or method, or a config-object property — write it as a JSDoc block (`/** … */`) immediately above that member, not a `//` line comment. Reserve `//` for notes that don't attach to a member: inline trailing remarks and `TODO`/`FIXME`-style markers.
* Prefer plain loops (`for`, `for..in`, `for..of`, `while`, `do..while`) over `forEach()`. Reach for `map()` / `reduce()` / `filter()` only when the functional form is meaningfully more concise than the plain loop.
* Avoid the "arrow code" anti-pattern. Instead of wrapping the bulk of a function or loop body inside an `if`, invert the condition and `return` / `continue` early so the main path stays flat.
* Declare constants next to the functions that use them, not at the top of the file or in a shared constants module, unless they are genuinely shared across multiple call sites.
* Do not silence unused-variable diagnostics by renaming identifiers with a leading underscore. Prefer using the value, removing dead code, or restructuring logic.
* Never write JavaScript — always TypeScript. For any standalone script (including throwaway one-shot probes and migrators), write `.ts` and run via `tsx` (or `node --import tsx/esm`). Plain JavaScript is allowed only where just-in-time transpiling is impossible: code that runs raw in an environment we don't control (browser-injected payloads — `.js`; a Node context where `tsx` genuinely can't be used — `.mjs`).

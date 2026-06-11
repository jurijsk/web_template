# Copilot / AI agent instructions

Repo-wide instructions for any AI agent (Copilot, Claude, Cursor, …) working in this repository.

**Scoped instruction files in `.github/instructions/` carry an `applyTo` glob in their frontmatter and must be loaded when you're about to edit a file matching that glob.** Copilot scopes these automatically; other agents must load them on demand. The map:

| Editing… | Load |
| --- | --- |
| `.vue` SFCs | [component.instructions.md](instructions/component.instructions.md) — chains to the per-layer files below |
| `<script>` blocks + `.ts` files | [code.instructions.md](instructions/code.instructions.md) |
| `<template>` blocks + `.html` / `.svg` / `.xml` files | [markup.instructions.md](instructions/markup.instructions.md) |
| `<style>` blocks + `.css` files + CSS-in-JS strings | [styles.instructions.md](instructions/styles.instructions.md) |
| `.md` / `.mdc` files | [markdown.instructions.md](instructions/markdown.instructions.md) |

## Agent behavior

### Git

- **Never commit or push on your own.** Only stage, commit, or push when the user explicitly asks. Make changes in the working tree and stop there.
- **Don't report commit/staging status.** Don't summarize what is or isn't committed, staged, or pushed — the user tracks that in their git tab. Describe the substance of the change, not its VCS state.

### Scripts

- **Never write JavaScript — always TypeScript.** Every script is `.ts`, run with `tsx` (`npx tsx path/to/script.ts`); just-in-time transpiling means no build step, so "it's just a quick probe" is not a reason to drop to JS. This applies to one-off probes, repros, and launchers as well as committed tooling. Plain JavaScript is allowed only where just-in-time transpiling is impossible: code that runs raw in an environment we don't control — browser-injected payloads (`.js`, e.g. `scripts/browser/drive-lock.js`), or a Node context where `tsx` genuinely can't be used (`.mjs`).

### Comments

Comments are for **WHY**, never **WHAT** — code and well-named identifiers express the WHAT. Avoid restating what the code shows (e.g., `// imports Header component` next to an import) or what's standard platform/framework behavior. Add a comment only when it carries non-obvious value: hidden constraints, surprising behavior, library workarounds.

**The urge to write an explanatory comment is a signal — usually that you should write a test instead.** If a change feels like it needs explaining (a non-obvious setting, a flag chosen against the framework default, a counterintuitive ordering, a guard you'd hate to lose), the underlying problem isn't "missing documentation" — it's "missing verification." A future contributor can casually undo the change and a comment won't stop them; a failing test will. So when you reach for a comment: pause, write a test that pins the behavior, and put the explanation in the test's file-level comment alongside the assertion that proves it. The source code stays terse, the WHY is co-located with the proof, and the test trips on regression rather than silently invalidating a stale source comment.

**But a test must not cost more than it saves.** Pin a setting with a test only when the test can reach it without bending production into a more complex or less obvious shape. If making the thing testable means adding production indirection that exists *only* for the test — lazy-loading a component, an extra prop, a guard, a seam to mock against — then the test has imported more non-obvious complexity than the comment it replaced, and a future reader now has to reverse-engineer the scaffolding too. When that's the trade, keep production simple and explain the setting with a one-line comment.

Inline source comments are appropriate when a test is impractical — library quirks, runtime semantics not visible in code, or intentional choices that would otherwise look like bugs. But these are the exception — first ask "could a test pin this?" and reach for a comment only when the answer is genuinely no.

### Documentation

Document only the current state, and only when necessary. This repo is the leading edge, not a changelog. Avoid framing like "previously", "no longer", "legacy", "currently", "still works", "has moved", "transitional", or "removed for …" — these age the document and rot fast. If a constraint follows from a past decision, state the constraint in present tense, not the chronology that produced it. If a fact can be derived by reading the relevant file, don't restate it here. The same applies to inline source comments, markdown docs, and architecture maps. Past behavior and dated migration notes belong in commit messages, not in instructions or docs that future contributors load as authoritative.

### Dev/test browser (driving the extension in a real browser)

- **Launch it with [`scripts/browser/dev-browser.ps1`](../scripts/browser/dev-browser.ps1)** — never branded Chrome/Edge (they silently ignore `--load-extension` since v137). The script starts Playwright's Chromium with the built extension, CDP on `:9222`, banner/restore-bubble suppression, and a **persistent profile** (`%LOCALAPPDATA%\web_template-dev-profile`) where the user has logged into sites (e.g. GitHub) — treat those sessions with care.
- **`npm run dev` must be running** for the extension to work in that browser: `dist/` is a CRXJS dev build that loads code from the Vite server (port 5173) and is dead without it. `npm run build` / `npm run test:e2e` overwrite the dev `dist/` with a prod build — after running them, restart `npm run dev`.
- **Drive it** via `chromium.connectOverCDP('http://127.0.0.1:9222')` from `@playwright/test`, or the Playwright MCP server (`.mcp.json` preconfigures the extension and init script).
- **Before driving the visible window, engage the drive lock** ([`scripts/browser/drive-lock.js`](../scripts/browser/drive-lock.js) — standalone, reusable in any project): inject the file, call `window.__driveLock.lock()`. It cancels all *trusted* input so the watching human can't perturb the run — which includes Playwright's own `click`/`press` tools, so **drive via JS evaluation while locked**. The bottom-left chip is the human's toggle (click = unlock, click again = re-lock); poll `state().unlockedByUser` to notice a mid-run handbrake, and `unlock()` when done (removes the chip).

## Maintaining these instructions

When a repo-wide rule comes up (agent behavior, conventions, workflows), add it here rather than to agent-local memory, so it travels with the repo and is visible to every agent and collaborator. Scope per-language/per-domain conventions into `.github/instructions/<topic>.instructions.md` with an `applyTo` glob.

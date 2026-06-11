# Claude Code entry point

Repo-wide agent rules (git, scripts, the dev/test browser workflow, drive
lock) are imported from the canonical file below — do not duplicate rules
here; this file is only the pointer.

@.github/copilot-instructions.md

Per-language conventions live in `.github/instructions/*.instructions.md`;
load the matching file (by its `applyTo` glob) before editing such files.

# Template sync tooling

Maintainer tooling for syncing template-owned files between the starter
template (`web_template`) and projects made from it — or for grabbing shared
infrastructure (agent instructions, scripts, configs) directly between any two
projects. Self-contained — imports nothing from the rest of the repo.
Registered as `package.json` `scripts` for convenience; note `package.json` is
project-owned and does not sync, so a repo that received this folder some other
way than `prepare-project` adds those script lines itself (or runs the files
directly with `npx tsx`).

All project-specific knowledge lives in [config.ts](config.ts): the
template-owned path set (`templatePaths`), the template's name token, the
`origin` base URL (nullable), and the maintainer-folder path. The other files
are generic and should stay identical wherever this tooling lands.

In the template repo this folder is tracked; in every project prepared from it
the folder is gitignored (present on disk, untracked).

## Commands

You **always import into the repo you run the command from** — the current repo
is the **receiver**; the **donor** repo is the one argument. There is no
direction flag — direction is just which repo you're standing in. The receiver
must have a **clean** working tree, so the import is one reviewable diff you
accept with a bulk stage-and-commit or undo with a plain checkout. The donor's
template-owned files are imported **as they are on disk** — uncommitted changes
included, and the donor may be dirty. `templatePaths` in [config.ts](config.ts)
is the sole driver of what syncs, and an `!`-prefixed entry excludes a path —
never copied from the donor, never deleted on the receiver; neither repo's git
metadata or `.gitignore` affects what is read from the donor (the receiver's
own `.gitignore` governs staging afterwards, as always). Nothing is committed.

```sh
# Stand in the receiver, point at the donor
# (prompts for the donor path when the argument is omitted):
npm run import-changes -- ../donor-project

# Prepare a brand-new project from a fresh copy of the template (re-inits git,
# gitignores this folder, stages and commits nothing — you make the initial commit):
npm run prepare-project -- "new-project"
```

`import-changes` copies the donor's template-owned files over the receiver's,
deletes the ones the donor dropped, rewrites the donor's project name to the
receiver's — and the donor's absolute repo path to the receiver's, for files
like `.mcp.json` that must carry absolute paths — fixes the maintainer-folder
`.gitignore` line, then stops —
leaving the result unstaged for review. Copied files that land under the
receiver's `.gitignore` are listed at the end (they are on disk but invisible
to git status); remove the matching ignore line and re-run to pick them up.

## Files

| File                 | Role                                                              |
| -------------------- | ----------------------------------------------------------------- |
| `config.ts`          | `templatePaths`, the template name token, the `origin` base URL   |
| `substitute.ts`      | the name-token rewrite, reused at setup and on every import       |
| `lib.ts`             | git / filesystem / `.gitignore` helpers                           |
| `import-changes.ts`  | the sync command: copy, delete, translate into where you run it   |
| `prepare-project.ts` | self-contained scaffold for a new project from the template       |

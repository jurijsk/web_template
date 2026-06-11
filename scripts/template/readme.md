# Template sync tooling

Maintainer tooling for syncing template-owned files between the starter
template (`web_template`) and projects made from it — or for grabbing shared
infrastructure (agent instructions, scripts, configs) directly between any two
projects. Self-contained (imports nothing from the rest of the repo) and not
registered in `package.json` `scripts`.

All project-specific knowledge lives in [config.ts](config.ts): the
template-owned path set (`templatePaths`), the template's name token, the
`origin` base URL (nullable), and the maintainer-folder path. The other files
are generic and should stay identical wherever this tooling lands.

In the template repo this folder is tracked; in every project prepared from it
the folder is gitignored (present on disk, untracked).

## Commands

You **always import into the repo you run the command from** — the current repo
is the **receiver**; the **donor** repo is the one argument. There is no
direction flag — direction is just which repo you're standing in. Both repos
must have a **clean** working tree; nothing is committed.

```sh
# Stand in the receiver, point at the donor:
npx tsx scripts/template/import-changes.ts ../donor-project

# Prepare a brand-new project from a fresh copy of the template (re-inits git,
# gitignores this folder, stages and commits nothing — you make the initial commit):
npx tsx scripts/template/prepare-project.ts "new-project"
```

`import-changes` copies the donor's template-owned files over the receiver's,
deletes the ones the donor dropped, rewrites the donor's project name to the
receiver's, fixes the maintainer-folder `.gitignore` line, then stops —
leaving the result unstaged. Review it (VS Code Source Control, or
`git add -A && git diff --staged -M80%`), stage what you keep, and commit with
ordinary git tools. Git's own rename detection pairs moved files at staging time.

## Files

| File                 | Role                                                              |
| -------------------- | ----------------------------------------------------------------- |
| `config.ts`          | `templatePaths`, the template name token, the `origin` base URL   |
| `substitute.ts`      | the name-token rewrite, reused at setup and on every import       |
| `lib.ts`             | git / filesystem / `.gitignore` helpers                           |
| `sync.ts`            | the copy-and-delete-and-translate primitive                       |
| `import-changes.ts`  | the one sync entrypoint (destination = where you run it)          |
| `prepare-project.ts` | self-contained scaffold for a new project from the template       |

// Self-contained config for the template sync tooling under `scripts/template/`.
// Everything project-specific lives in this one file — adjust it per project;
// the other files in this folder are generic and should stay identical across
// projects.

/**
 * The set of paths the template owns and that sync in both directions. Everything
 * outside this set — application source, content, data — is project-owned and is
 * never read or written by sync. An entry prefixed `!` excludes that path (file
 * or whole folder) from the set even when another entry covers it: never copied
 * from the donor, never deleted on the receiver.
 *
 * Candidates to add when two projects share more infrastructure:
 * `package.json`, `package-lock.json`, `tsconfig.json`, `.gitignore`,
 * `playwright.config.ts`. Wholesale-copying those between projects that have
 * diverged is destructive — add them only once a real starter template owns them.
 */
export const templatePaths = [
	'.github/',
	'.vscode/',
	'.claude',
	// Only the transferable script folders — not all of `scripts/`: projects
	// accumulate scripts of their own that must stay project-owned.
	'scripts/browser/',
	'scripts/template/',
	'CLAUDE.md',
	'.mcp.json',
] as const;

/**
 * The template's `package.json` name — the token every project's name
 * substitution maps to and from.
 */
export const TEMPLATE_PROJECT_NAME = 'web_template';

/**
 * Base `origin` URL whose repo segment is the template name token;
 * `prepare-project` rewrites that segment to the new project name at setup.
 * Set to `null` to skip remote configuration entirely.
 */
export const ORIGIN_URL: string | null = `https://github.com/jurijsk/${TEMPLATE_PROJECT_NAME}.git`;

/**
 * The maintainer tooling folder (this directory). Tracked in the template repo,
 * gitignored in every project prepared from it (present on disk, untracked). It
 * is exempt from import deletions, and its `.gitignore` listing is handled
 * specially: the template never lists it, every other project does.
 *
 * This one string is both the path prefix used for the deletion exemption and
 * the literal `.gitignore` entry (no trailing slash needed — the bare path
 * matches the folder and everything under it).
 */
export const MAINTAINER_TOOLING_DIR = 'scripts/template';

/// <reference types="node" />

// Import template-owned changes from another repo into the current one.
//
//   tsx scripts/template/import-changes.ts <source-repo-path>
//
// Run it from the repo you want to update — that repo (CWD) is always the
// destination; the source is the one argument. There is no direction flag and no
// "which side is the template" — direction is simply which repo you are standing
// in, so the same command serves template←project, project←template, and
// project←project.
//
// It copies the source's template-owned files as they are on disk — uncommitted
// changes included — over the destination's, deletes the ones the source dropped,
// rewrites the source's project name to the destination's, fixes the
// maintainer-folder `.gitignore` line, then stops — leaving everything unstaged
// for you to review and commit. The config's `templatePaths` is the sole driver
// of what syncs: neither repo's git metadata or `.gitignore` affects what is
// read from the source (the destination's own `.gitignore` governs staging, as
// always). Git is used only to require a clean destination and to print the
// review diff. No merge, no shared history, no stored baseline; never commits.

import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { MAINTAINER_TOOLING_DIR, TEMPLATE_PROJECT_NAME, templatePaths } from './config.js';
import { copyFileWholesale, deleteFile, ensureGitignoreLine, execGit, isCleanTree, listFilesUnder, pruneEmptyDirs, readPackageName, removeGitignoreLine, toOsPath } from './lib.js';
import { substituteToken } from './substitute.js';

const LABEL = 'import-changes';
const log = (text: string): void => console.log(`[${LABEL}] ${text}`);
const fail = (text: string): never => {
	console.error(`[${LABEL}] ${text}`);
	process.exit(1);
};

const isUnderMaintainerFolder = (posixRel: string): boolean => posixRel === MAINTAINER_TOOLING_DIR || posixRel.startsWith(`${MAINTAINER_TOOLING_DIR}/`);

/**
 * The project-name token a repo stamps across its files — `package.json` `name`,
 * which is exactly what `prepare-project` substitutes on (the template's name for
 * the template, the project name everywhere else). The folder name is the
 * fallback.
 */
const readProjectName = async (root: string): Promise<string> => {
	const pkgName = await readPackageName(root);
	if (pkgName) return pkgName;
	return path.basename(root);
};

const isDirectory = async (target: string): Promise<boolean> => {
	try {
		return (await stat(target)).isDirectory();
	} catch {
		return false;
	}
};

const isGitRepo = async (root: string): Promise<boolean> => {
	try {
		await access(path.join(root, '.git'));
		return true;
	} catch {
		return false;
	}
};

/**
 * Temporarily stage everything to emit the rename-detected `-M80%` review diff,
 * then unstage so the result is left for the human to bulk-stage themselves.
 * Staging is the only way to get a complete diff (new files and rename pairs
 * included); the reset returns the tree to "all changes unstaged".
 */
const emitReviewDiff = async (root: string): Promise<void> => {
	try {
		await execGit(['add', '-A'], root);
		const { stdout: statOut } = await execGit(['diff', '--staged', '-M80%', '--stat'], root);
		const { stdout: full } = await execGit(['diff', '--staged', '-M80%'], root);
		if (statOut.trim()) {
			process.stdout.write(`\n${statOut}\n`);
			process.stdout.write(full.endsWith('\n') ? full : `${full}\n`);
		}
	} finally {
		await execGit(['reset', '-q'], root);
	}
};

const importChanges = async (sourcePathArg: string | undefined): Promise<void> => {
	if (!sourcePathArg) {
		console.error(`[${LABEL}] Usage: tsx scripts/template/import-changes.ts <source-repo-path>`);
		process.exit(1);
	}

	const destRoot = process.cwd();
	const sourceRoot = path.resolve(destRoot, sourcePathArg);

	if (!(await isGitRepo(destRoot))) {
		fail(`Current directory is not a git repository: ${destRoot}`);
	}
	if (!(await isDirectory(sourceRoot))) {
		fail(`Source path not found or not a directory: ${sourceRoot}`);
	}
	if (path.resolve(sourceRoot) === path.resolve(destRoot)) {
		fail('Source path resolves to the current repo itself.');
	}
	if (!(await isGitRepo(sourceRoot))) {
		fail(`Source path is not a git repository: ${sourceRoot}`);
	}

	// Only the destination must be clean — so the import result is the entire
	// reviewable diff, acceptable with a bulk stage-and-commit and revertible
	// with a plain checkout. The source is read as it is on disk, dirty or not.
	if (!(await isCleanTree(destRoot))) {
		fail('Current working tree is dirty. Commit or stash, then re-run.');
	}

	const destName = await readProjectName(destRoot);
	const sourceName = await readProjectName(sourceRoot);

	log(`Importing template-owned changes from "${sourceName}" (${sourceRoot}) into "${destName}".`);

	const sourceFiles = await listFilesUnder(sourceRoot, templatePaths);
	const destFiles = await listFilesUnder(destRoot, templatePaths);
	const sourceSet = new Set(sourceFiles);

	// 1. Copy every source file over the destination, wholesale.
	for (const rel of sourceFiles) {
		await copyFileWholesale(toOsPath(sourceRoot, rel), toOsPath(destRoot, rel));
	}

	// 2. Delete destination files the source no longer has — except the maintainer
	//    folder: a source that lacks it (or part of it) on disk must not strip
	//    the destination's own tooling.
	let deleted = 0;
	for (const rel of destFiles) {
		if (sourceSet.has(rel)) continue;
		if (isUnderMaintainerFolder(rel)) continue;
		const absPath = toOsPath(destRoot, rel);
		await deleteFile(absPath);
		await pruneEmptyDirs(path.dirname(absPath), destRoot);
		deleted += 1;
	}

	// 3. Rewrite the source's identity to the destination's in the copied content
	//    files. The maintainer folder is excluded: its config carries the literal
	//    template name on every repo and must not be rewritten (matching
	//    prepare-project's own exclusions).
	const substituteTargets = sourceFiles.filter((rel) => !isUnderMaintainerFolder(rel)).map((rel) => toOsPath(destRoot, rel));

	// 3a. The source repo's absolute root -> the destination's, in the slash
	//     styles a config file may carry on Windows (forward, native, and
	//     JSON-escaped backslashes) — files like `.mcp.json` need absolute paths
	//     (Chrome's --load-extension rejects relative ones), and relying on the
	//     name token to fix them only works when both repos share a parent
	//     folder. Must run before the name pass, which destroys the root match.
	//     Case-insensitive: Windows paths compare that way. Deduped because on
	//     POSIX all three styles collapse into one.
	const slashStyles = new Map<string, string>([
		[sourceRoot.split(path.sep).join('/'), destRoot.split(path.sep).join('/')],
		[sourceRoot, destRoot],
		[sourceRoot.split(path.sep).join('\\\\'), destRoot.split(path.sep).join('\\\\')],
	]);
	let pathRewrites = 0;
	for (const [fromRoot, toRoot] of slashStyles) {
		pathRewrites += (await substituteToken(substituteTargets, fromRoot, toRoot, { ignoreCase: true })).replacements;
	}

	// 3b. The bare project-name token.
	const subst = await substituteToken(substituteTargets, sourceName, destName);

	// 4. Fix the maintainer-folder `.gitignore` line for the destination: the
	//    template tracks the folder (and so never lists it, or `git add` would
	//    skip the folder and drop an imported fix); every other repo gitignores it.
	const destIsTemplate = destName === TEMPLATE_PROJECT_NAME;
	const gitignoreChanged = destIsTemplate ? await removeGitignoreLine(destRoot, MAINTAINER_TOOLING_DIR) : await ensureGitignoreLine(destRoot, MAINTAINER_TOOLING_DIR);

	log(`Copied ${sourceFiles.length} file(s); deleted ${deleted}; rewrote "${sourceName}" -> "${destName}" in ${subst.filesChanged} file(s) (${subst.replacements} occurrence(s)) and ${pathRewrites} absolute path(s).`);
	if (gitignoreChanged) {
		log(destIsTemplate ? `Removed "${MAINTAINER_TOOLING_DIR}" from this repo's .gitignore.` : `Ensured "${MAINTAINER_TOOLING_DIR}" in this repo's .gitignore.`);
	}

	// 5. Show the rename-detected review diff, then leave the tree unstaged.
	await emitReviewDiff(destRoot);

	log('Changes left unstaged. Review them (VS Code Source Control, or `git add -A && git diff --staged -M80%`),');
	log('then stage what you keep and commit with ordinary git tools. Nothing was staged or committed.');
};

await importChanges(process.argv[2]?.trim());

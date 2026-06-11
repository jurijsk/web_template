/// <reference types="node" />

// The one sync primitive: import template-owned changes from a source repo into
// the current repo. You always import INTO the repo you run it from (the
// destination); the source is the one argument. There is no direction flag and no
// "which side is the template" — "direction" is simply which repo you are standing
// in, so the same command serves template←project, project←template, and
// project←project.
//
// It copies the source's tracked template-owned files over the destination's,
// deletes the ones the source dropped, rewrites the source's project name to the
// destination's, fixes the maintainer-folder `.gitignore` line, then stops —
// leaving everything unstaged for you to review and commit. No merge, no shared
// history, no stored baseline: git's own diff/status surfaces the result.

import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { MAINTAINER_TOOLING_DIR, TEMPLATE_PROJECT_NAME, templatePaths } from './config.js';
import { copyFileWholesale, deleteFile, ensureGitignoreLine, execGit, isCleanTree, listTrackedFiles, pruneEmptyDirs, readPackageName, removeGitignoreLine, toOsPath } from './lib.js';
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

/**
 * Import template-owned changes from `sourcePathArg` into the current repo (CWD).
 */
export const importChanges = async (sourcePathArg: string | undefined): Promise<void> => {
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

	// Both trees must be clean: the destination so the result is the entire diff,
	// the source so we copy its committed state rather than work in progress.
	if (!(await isCleanTree(destRoot))) {
		fail('Current working tree is dirty. Commit or stash, then re-run.');
	}
	if (!(await isCleanTree(sourceRoot))) {
		fail(`Source working tree is dirty (${sourceRoot}). Commit or stash there, then re-run.`);
	}

	const destName = await readProjectName(destRoot);
	const sourceName = await readProjectName(sourceRoot);

	log(`Importing template-owned changes from "${sourceName}" (${sourceRoot}) into "${destName}".`);

	const sourceFiles = await listTrackedFiles(sourceRoot, templatePaths);
	const destFiles = await listTrackedFiles(destRoot, templatePaths);
	const sourceSet = new Set(sourceFiles);

	// 1. Copy every source file over the destination, wholesale.
	for (const rel of sourceFiles) {
		await copyFileWholesale(toOsPath(sourceRoot, rel), toOsPath(destRoot, rel));
	}

	// 2. Delete destination files the source no longer has — except the maintainer
	//    folder, which syncs only when the source tracks it (so importing from a
	//    repo that gitignores it leaves the destination's copy untouched rather
	//    than deleting it).
	let deleted = 0;
	for (const rel of destFiles) {
		if (sourceSet.has(rel)) continue;
		if (isUnderMaintainerFolder(rel)) continue;
		const absPath = toOsPath(destRoot, rel);
		await deleteFile(absPath);
		await pruneEmptyDirs(path.dirname(absPath), destRoot);
		deleted += 1;
	}

	// 3. Rewrite the project-name token from the source's to the destination's in
	//    the copied content files. The maintainer folder is excluded: its config
	//    carries the literal template name on every repo and must not be rewritten
	//    (matching prepare-project's own exclusions).
	const substituteTargets = sourceFiles.filter((rel) => !isUnderMaintainerFolder(rel)).map((rel) => toOsPath(destRoot, rel));
	const subst = await substituteToken(substituteTargets, sourceName, destName);

	// 4. Fix the maintainer-folder `.gitignore` line for the destination: the
	//    template tracks the folder (and so never lists it, or `git add` would
	//    skip the folder and drop an imported fix); every other repo gitignores it.
	const destIsTemplate = destName === TEMPLATE_PROJECT_NAME;
	const gitignoreChanged = destIsTemplate ? await removeGitignoreLine(destRoot, MAINTAINER_TOOLING_DIR) : await ensureGitignoreLine(destRoot, MAINTAINER_TOOLING_DIR);

	log(`Copied ${sourceFiles.length} file(s); deleted ${deleted}; rewrote "${sourceName}" -> "${destName}" in ${subst.filesChanged} file(s) (${subst.replacements} occurrence(s)).`);
	if (gitignoreChanged) {
		log(destIsTemplate ? `Removed "${MAINTAINER_TOOLING_DIR}" from this repo's .gitignore.` : `Ensured "${MAINTAINER_TOOLING_DIR}" in this repo's .gitignore.`);
	}

	// 5. Show the rename-detected review diff, then leave the tree unstaged.
	await emitReviewDiff(destRoot);

	log('Changes left unstaged. Review them (VS Code Source Control, or `git add -A && git diff --staged -M80%`),');
	log('then stage what you keep and commit with ordinary git tools. Nothing was staged or committed.');
};

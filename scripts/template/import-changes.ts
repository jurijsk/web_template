/// <reference types="node" />

// Import template-owned changes from another repo into the current one.
//
//   npm run import-changes -- <donor-path>
//
// Prompts for the donor path when run without an argument (npm-script launchers
// often can't pass one). Run it from the repo you want to update — that repo
// (CWD) is always the receiver; the donor is the one argument. There is no
// direction flag and no "which side is the template" — direction is simply which
// repo you are standing in, so the same command serves template←project,
// project←template, and project←project.
//
// It copies the donor's template-owned files as they are on disk — uncommitted
// changes included — over the receiver's, deletes the ones the donor dropped,
// rewrites the donor's project name and absolute repo path to the receiver's,
// fixes the maintainer-folder `.gitignore` line, then stops — leaving everything
// unstaged for you to review and commit. The config's `templatePaths` is the
// sole driver of what syncs: neither repo's git metadata or `.gitignore` affects
// what is read from the donor (the receiver's own `.gitignore` governs staging,
// as always). Git is used only to require a clean receiver and to print the
// review diff. No merge, no shared history, no stored baseline; never commits.

import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { stdin, stdout } from 'node:process';
import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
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

/** Null means the user chose to exit (Escape, or Enter on an empty line). */
const askDonorPath = async (receiverRoot: string): Promise<string | null> => {
	if (!stdin.isTTY || !stdout.isTTY) {
		console.error(`[${LABEL}] Donor path is required in non-interactive mode.`);
		console.error(`[${LABEL}] Usage: npm run import-changes -- <donor-path>`);
		process.exit(1);
	}
	const rl = createInterface({ input: stdin, output: stdout });
	// Readline has no native Escape binding, so watch raw keys and abort the
	// pending question when it arrives.
	const escape = new AbortController();
	const onKeypress = (_char: string, key: { name?: string } | undefined): void => {
		if (key?.name === 'escape') escape.abort();
	};
	emitKeypressEvents(stdin, rl);
	stdin.on('keypress', onKeypress);
	try {
		console.log(`Current directory: ${receiverRoot}`);
		const answer = await rl.question('Donor directory path, relative or absolute (Esc or empty Enter exits): ', { signal: escape.signal });
		return answer.trim() || null;
	} catch {
		return null;
	} finally {
		stdin.off('keypress', onKeypress);
		rl.close();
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

const importChanges = async (donorPathArg: string | undefined): Promise<void> => {
	// Validate the receiver before prompting for anything — pointless to ask for
	// a donor path only to refuse the import afterwards. Only the receiver must
	// be clean: that makes the import result the entire reviewable diff,
	// acceptable with a bulk stage-and-commit and revertible with a plain
	// checkout. The donor is read as it is on disk, dirty or not.
	const receiverRoot = process.cwd();
	if (!(await isGitRepo(receiverRoot))) {
		fail(`Current directory is not a git repository: ${receiverRoot}`);
	}
	if (!(await isCleanTree(receiverRoot))) {
		fail('Current working tree is dirty. Commit or stash, then re-run.');
	}

	const donorPath = donorPathArg || (await askDonorPath(receiverRoot));
	if (!donorPath) {
		log('No donor path given — exiting without changes.');
		return;
	}

	const donorRoot = path.resolve(receiverRoot, donorPath);
	if (!(await isDirectory(donorRoot))) {
		fail(`Donor path not found or not a directory: ${donorRoot}`);
	}
	if (donorRoot === path.resolve(receiverRoot)) {
		fail('Donor path resolves to the current repo itself.');
	}
	if (!(await isGitRepo(donorRoot))) {
		fail(`Donor path is not a git repository: ${donorRoot}`);
	}

	const receiverName = await readProjectName(receiverRoot);
	const donorName = await readProjectName(donorRoot);

	log(`Importing template-owned changes from "${donorName}" (${donorRoot}) into "${receiverName}".`);

	const donorFiles = await listFilesUnder(donorRoot, templatePaths);
	const receiverFiles = await listFilesUnder(receiverRoot, templatePaths);
	const donorSet = new Set(donorFiles);

	// 1. Copy every donor file over the receiver's, wholesale.
	for (const rel of donorFiles) {
		await copyFileWholesale(toOsPath(donorRoot, rel), toOsPath(receiverRoot, rel));
	}

	// 2. Delete receiver files the donor no longer has — except the maintainer
	//    folder: a donor that lacks it (or part of it) on disk must not strip
	//    the receiver's own tooling.
	let deleted = 0;
	for (const rel of receiverFiles) {
		if (donorSet.has(rel)) continue;
		if (isUnderMaintainerFolder(rel)) continue;
		const absPath = toOsPath(receiverRoot, rel);
		await deleteFile(absPath);
		await pruneEmptyDirs(path.dirname(absPath), receiverRoot);
		deleted += 1;
	}

	// 3. Rewrite the donor's identity to the receiver's in the copied content
	//    files. The maintainer folder is excluded: its config carries the literal
	//    template name on every repo and must not be rewritten (matching
	//    prepare-project's own exclusions).
	const substituteTargets = donorFiles.filter((rel) => !isUnderMaintainerFolder(rel)).map((rel) => toOsPath(receiverRoot, rel));

	// 3a. The donor repo's absolute root -> the receiver's, in the slash styles a
	//     config file may carry on Windows (forward, native, and JSON-escaped
	//     backslashes) — files like `.mcp.json` need absolute paths (Chrome's
	//     --load-extension rejects relative ones), and relying on the name token
	//     to fix them only works when both repos share a parent folder. Must run
	//     before the name pass, which destroys the root match. Case-insensitive:
	//     Windows paths compare that way. Deduped because on POSIX all three
	//     styles collapse into one.
	const slashStyles = new Map<string, string>([
		[donorRoot.split(path.sep).join('/'), receiverRoot.split(path.sep).join('/')],
		[donorRoot, receiverRoot],
		[donorRoot.split(path.sep).join('\\\\'), receiverRoot.split(path.sep).join('\\\\')],
	]);
	let pathRewrites = 0;
	for (const [fromRoot, toRoot] of slashStyles) {
		pathRewrites += (await substituteToken(substituteTargets, fromRoot, toRoot, { ignoreCase: true })).replacements;
	}

	// 3b. The bare project-name token.
	const subst = await substituteToken(substituteTargets, donorName, receiverName);

	// 4. Fix the maintainer-folder `.gitignore` line for the receiver: the
	//    template tracks the folder (and so never lists it, or `git add` would
	//    skip the folder and drop an imported fix); every other repo gitignores it.
	const receiverIsTemplate = receiverName === TEMPLATE_PROJECT_NAME;
	const gitignoreChanged = receiverIsTemplate ? await removeGitignoreLine(receiverRoot, MAINTAINER_TOOLING_DIR) : await ensureGitignoreLine(receiverRoot, MAINTAINER_TOOLING_DIR);

	log(`Copied ${donorFiles.length} file(s); deleted ${deleted}; rewrote "${donorName}" -> "${receiverName}" in ${subst.filesChanged} file(s) (${subst.replacements} occurrence(s)) and ${pathRewrites} absolute path(s).`);
	if (gitignoreChanged) {
		log(receiverIsTemplate ? `Removed "${MAINTAINER_TOOLING_DIR}" from this repo's .gitignore.` : `Ensured "${MAINTAINER_TOOLING_DIR}" in this repo's .gitignore.`);
	}

	// 5. Show the rename-detected review diff, then leave the tree unstaged.
	await emitReviewDiff(receiverRoot);

	log('Changes left unstaged. Review them (VS Code Source Control, or `git add -A && git diff --staged -M80%`),');
	log('then stage what you keep and commit with ordinary git tools. Nothing was staged or committed.');
};

await importChanges(process.argv[2]?.trim());

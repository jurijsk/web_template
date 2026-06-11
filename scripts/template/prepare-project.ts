/// <reference types="node" />

// Prepare a new project from the template — self-contained.
//
//   tsx scripts/template/prepare-project.ts ["new-name"]
//
// Run it in a fresh copy of the template repo. It stamps the new project name
// over the template's everywhere (file contents only — rename the folder
// yourself), re-initialises git for a fresh history on first-time setup,
// gitignores the maintainer tooling folder (present on disk, untracked), and
// points `origin` at the new name. Nothing is staged or committed — you review
// and make the initial commit.

import { execFile } from 'node:child_process';
import { readFile, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { promisify } from 'node:util';
import { MAINTAINER_TOOLING_DIR, ORIGIN_URL, TEMPLATE_PROJECT_NAME } from './config.js';
import { ensureGitignoreLine, getIgnoredPatterns } from './lib.js';
import { substituteToken } from './substitute.js';

const execFileAsync = promisify(execFile);

type PackageJson = { name?: string };

const root = process.cwd();

const isTemplateProject = (name: string): boolean => name === TEMPLATE_PROJECT_NAME;

/**
 * Walk the tree collecting files to substitute in, skipping ignored names
 * (matched per entry), excluded relative-path prefixes (POSIX, e.g. the
 * maintainer tooling folder — it carries the literal template name by design),
 * and anything over 5 MB.
 */
const getFilesToProcess = async (dirPath: string, ignoredPatterns: Set<string>, excludedPrefixes: readonly string[]): Promise<string[]> => {
	const filesToProcess: string[] = [];
	const directoriesToVisit: string[] = [dirPath];

	const isExcluded = (fullPath: string): boolean => {
		const rel = path.relative(root, fullPath).split(path.sep).join('/');
		return excludedPrefixes.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`));
	};

	while (directoriesToVisit.length > 0) {
		const currentDirPath = directoriesToVisit.pop();
		if (!currentDirPath) continue;

		for (const entry of await readdir(currentDirPath, { withFileTypes: true })) {
			if (ignoredPatterns.has(entry.name)) continue;
			const fullPath = path.join(currentDirPath, entry.name);
			if (isExcluded(fullPath)) continue;
			if (entry.isDirectory()) {
				directoriesToVisit.push(fullPath);
				continue;
			}
			if (!entry.isFile()) continue;
			if ((await stat(fullPath)).size > 5 * 1024 * 1024) continue;
			filesToProcess.push(fullPath);
		}
	}
	return filesToProcess;
};

const deriveRemoteUrlWithNewRepoName = (remoteUrl: string, newRepoName: string): string | null => {
	const trimmed = remoteUrl.trim();
	if (!trimmed || !newRepoName) return null;
	const match = trimmed.match(/^(.*[/:])([^/:]+?)(\.git)?$/);
	if (!match) return null;
	const [, prefix, , gitSuffix = ''] = match;
	return `${prefix}${newRepoName}${gitSuffix}`;
};

const getGitOriginUrl = async (): Promise<string | null> => {
	try {
		const { stdout: originUrl } = await execFileAsync('git', ['remote', 'get-url', 'origin'], { cwd: root });
		return originUrl.trim();
	} catch {
		return null;
	}
};

const askReplacement = async (searchValue: string, suggestedName: string | null): Promise<string> => {
	if (!stdin.isTTY || !stdout.isTTY) {
		console.error('Replacement value is required in non-interactive mode.');
		console.error('Usage: tsx scripts/template/prepare-project.ts "your-new-project-name"');
		process.exit(1);
	}
	const rl = createInterface({ input: stdin, output: stdout });
	try {
		const prompt = suggestedName ? `Enter new project name (press Enter for "${suggestedName}"): ` : `Enter new project name (current: ${searchValue}): `;
		const answer = await rl.question(prompt);
		return answer.trim() || suggestedName || searchValue;
	} finally {
		rl.close();
	}
};

const updateOriginUrl = async (replacement: string): Promise<void> => {
	if (!ORIGIN_URL) return;
	const newUrl = deriveRemoteUrlWithNewRepoName(ORIGIN_URL, replacement);
	if (!newUrl) return;
	const currentUrl = await getGitOriginUrl();
	if (currentUrl === newUrl) return;
	if (currentUrl === null) {
		await execFileAsync('git', ['remote', 'add', 'origin', newUrl], { cwd: root });
	} else {
		await execFileAsync('git', ['remote', 'set-url', 'origin', newUrl], { cwd: root });
	}
	console.log(`Updated remote URL: origin -> ${newUrl}`);
};

const configureGit = async (replacement: string): Promise<void> => {
	if (isTemplateProject(replacement)) {
		console.log('Template project detected — skipping remote configuration.');
		return;
	}
	const currentOriginUrl = await getGitOriginUrl();
	const isFirstTimeSetup = currentOriginUrl === null || (ORIGIN_URL !== null && currentOriginUrl === ORIGIN_URL);
	if (isFirstTimeSetup) {
		console.log('\nRe-initializing git for a fresh history (nothing staged or committed)…');
		await rm(path.join(root, '.git'), { recursive: true, force: true });
		await execFileAsync('git', ['init'], { cwd: root });
	}
	// Gitignore the maintainer tooling so it stays untracked once you make the
	// initial commit (it lives on disk regardless; importing into a project
	// delivers it by filesystem copy, which ignores `.gitignore`).
	await ensureGitignoreLine(root, MAINTAINER_TOOLING_DIR);
	await updateOriginUrl(replacement);
};

const main = async (): Promise<void> => {
	const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as PackageJson;
	const searchValue = typeof packageJson.name === 'string' ? packageJson.name.trim() : '';
	if (!searchValue) {
		console.error('Could not read package name from package.json.');
		process.exit(1);
	}

	const cliReplacement = process.argv[2]?.trim();
	const suggestedName = path.basename(root) !== searchValue ? path.basename(root) : null;
	const replacement = cliReplacement || (await askReplacement(searchValue, suggestedName));

	const ignoredPatterns = await getIgnoredPatterns(root);
	ignoredPatterns.add('.git');

	if (replacement === searchValue) {
		console.log(`Name unchanged ("${searchValue}"), skipping file rename.`);
	} else {
		const files = await getFilesToProcess(root, ignoredPatterns, [MAINTAINER_TOOLING_DIR]);
		const { filesChanged, replacements } = await substituteToken(files, searchValue, replacement);
		if (replacements === 0) {
			console.log(`No occurrences of "${searchValue}" were found.`);
		} else {
			console.log(`Done. Replaced ${replacements} occurrence${replacements === 1 ? '' : 's'} in ${filesChanged} file${filesChanged === 1 ? '' : 's'}.`);
		}
	}

	await configureGit(replacement);

	if (!isTemplateProject(replacement)) {
		console.log('\nDone. Nothing was staged or committed — review the changes and make your initial commit when ready.');
	}
};

await main();

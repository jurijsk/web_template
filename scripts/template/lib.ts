/// <reference types="node" />

// Git, filesystem, and `.gitignore` helpers shared by the template sync tooling.
// Generic — nothing here knows about any particular project.

import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Run git in a specific repo. The buffer is generous because `git diff` of the
 * whole template-owned tree can be large on a first sync.
 */
export const execGit = (args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> => execFileAsync('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });

/** A NUL byte in the first 8 KB is the usual heuristic for "this is not text". */
export const isProbablyBinary = (buffer: Uint8Array): boolean => {
	const sampleSize = Math.min(buffer.length, 8000);
	for (let index = 0; index < sampleSize; index += 1) {
		if (buffer[index] === 0) return true;
	}
	return false;
};

/**
 * True when the repo has no uncommitted changes (including untracked, non-ignored
 * files). A fresh clone is the simplest way to guarantee this.
 */
export const isCleanTree = async (cwd: string): Promise<boolean> => {
	const { stdout } = await execGit(['status', '--porcelain'], cwd);
	return stdout.trim() === '';
};

/**
 * The subset of the given paths that the repo's ignore rules exclude. Lets an
 * import tell the user which just-copied files git status will not show —
 * without that, they look like they were never copied. Exit code 1 from
 * `git check-ignore` simply means "none are ignored".
 */
export const listIgnoredPaths = async (cwd: string, posixRelPaths: readonly string[]): Promise<string[]> => {
	if (posixRelPaths.length === 0) return [];
	const pending = execFileAsync('git', ['check-ignore', '-z', '--stdin'], { cwd, maxBuffer: 64 * 1024 * 1024 });
	pending.child.stdin?.end(posixRelPaths.join('\0'));
	try {
		const { stdout } = await pending;
		return stdout.split('\0').filter(Boolean);
	} catch (error) {
		if ((error as { code?: number }).code === 1) return [];
		throw error;
	}
};

/** Read a `name` field from a repo's package.json, or null if absent/unreadable. */
export const readPackageName = async (root: string): Promise<string | null> => {
	try {
		const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { name?: string };
		return typeof pkg.name === 'string' ? pkg.name.trim() : null;
	} catch {
		return null;
	}
};

/**
 * Files (POSIX-relative paths) on disk under the given relative entries — each a
 * file or a directory walked recursively; missing entries are skipped. An entry
 * prefixed `!` excludes that path (file or whole folder) no matter what the
 * other entries include — the sync never copies, deletes, or rewrites it. No
 * git metadata and no `.gitignore` is consulted: the caller's path list (the
 * config's `templatePaths`) is the sole driver, and the folder contents are
 * the truth.
 */
export const listFilesUnder = async (root: string, entries: readonly string[]): Promise<string[]> => {
	const cleaned = entries.map((entry) => entry.replace(/\/+$/, ''));
	const excludedPrefixes = cleaned.filter((entry) => entry.startsWith('!')).map((entry) => entry.slice(1));
	const isExcluded = (rel: string): boolean => excludedPrefixes.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`));

	const files: string[] = [];
	const visit = async (abs: string, rel: string): Promise<void> => {
		if (isExcluded(rel)) return;
		let stats;
		try {
			stats = await stat(abs);
		} catch {
			return;
		}
		if (stats.isFile()) {
			files.push(rel);
			return;
		}
		if (!stats.isDirectory()) return;
		for (const entry of await readdir(abs)) {
			await visit(path.join(abs, entry), `${rel}/${entry}`);
		}
	};
	for (const rel of cleaned.filter((entry) => !entry.startsWith('!'))) {
		await visit(toOsPath(root, rel), rel);
	}
	return files;
};

/** Resolve a POSIX-relative path (as git reports it) to a native absolute path. */
export const toOsPath = (root: string, posixRel: string): string => path.join(root, ...posixRel.split('/'));

/**
 * Overwrite (or create) the destination with the source's bytes, verbatim. Bytes
 * are copied as-is so binary files survive and unchanged files produce no git diff.
 */
export const copyFileWholesale = async (srcAbs: string, destAbs: string): Promise<void> => {
	const data = await readFile(srcAbs);
	await mkdir(path.dirname(destAbs), { recursive: true });
	await writeFile(destAbs, data);
};

/** Delete a file if it exists; ignore "already gone". */
export const deleteFile = async (absPath: string): Promise<void> => {
	try {
		await unlink(absPath);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
	}
};

/**
 * Walk up from a just-emptied directory removing now-empty dirs, stopping at the
 * repo root or the first non-empty ancestor. Best-effort: any error ends the walk
 * (git never commits empty directories, so a leftover one is only cosmetic).
 */
export const pruneEmptyDirs = async (startDirAbs: string, rootAbs: string): Promise<void> => {
	let current = startDirAbs;
	while (current !== rootAbs && current.startsWith(rootAbs)) {
		try {
			const entries = await readdir(current);
			if (entries.length > 0) break;
			await rmdir(current);
		} catch {
			break;
		}
		current = path.dirname(current);
	}
};

/** Normalise a `.gitignore` entry for comparison (trim, drop trailing slashes). */
const normaliseIgnoreEntry = (line: string): string => line.trim().replace(/\/+$/, '');

/**
 * Ensure `line` is present in the repo's `.gitignore` (appended if missing).
 * Returns true when the file was changed.
 */
export const ensureGitignoreLine = async (root: string, line: string): Promise<boolean> => {
	const gitignorePath = path.join(root, '.gitignore');
	let content = '';
	try {
		content = await readFile(gitignorePath, 'utf8');
	} catch {
		/* no .gitignore yet — create one with just this line */
	}
	const target = normaliseIgnoreEntry(line);
	if (content.split(/\r?\n/).some((existing) => normaliseIgnoreEntry(existing) === target)) return false;
	const needsNewline = content.length > 0 && !content.endsWith('\n');
	await writeFile(gitignorePath, `${content}${needsNewline ? '\n' : ''}${line}\n`, 'utf8');
	return true;
};

/**
 * Remove `line` from the repo's `.gitignore` if present. Returns true when the
 * file was changed.
 */
export const removeGitignoreLine = async (root: string, line: string): Promise<boolean> => {
	const gitignorePath = path.join(root, '.gitignore');
	let content: string;
	try {
		content = await readFile(gitignorePath, 'utf8');
	} catch {
		return false;
	}
	const target = normaliseIgnoreEntry(line);
	const lines = content.split('\n');
	const kept = lines.filter((existing) => normaliseIgnoreEntry(existing) !== target);
	if (kept.length === lines.length) return false;
	await writeFile(gitignorePath, kept.join('\n'), 'utf8');
	return true;
};

/**
 * Simple-name `.gitignore` entries (no slashes, no globs) used to skip whole
 * directories during a file walk — matched against each entry's base name.
 * Comments, negations (`!`), globbed, and nested-path patterns are dropped; a
 * missing `.gitignore` yields an empty set. Callers may add further names.
 */
export const getIgnoredPatterns = async (projectRoot: string): Promise<Set<string>> => {
	const ignoredPatterns = new Set<string>();
	try {
		const lines = (await readFile(path.join(projectRoot, '.gitignore'), 'utf8')).split(/\r?\n/);
		for (const line of lines) {
			const trimmed = line.trim();
			if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
			const cleaned = trimmed.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
			if (!cleaned || cleaned.includes('/') || /[*?[\]{}]/.test(cleaned)) continue;
			ignoredPatterns.add(cleaned);
		}
	} catch {
		/* no .gitignore — caller relies on its own explicit additions */
	}
	return ignoredPatterns;
};

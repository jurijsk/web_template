/// <reference types="node" />

// The single project-name substitution helper, reused at setup and on every import.

import { readFile, writeFile } from 'node:fs/promises';
import { isProbablyBinary } from './lib.js';

export type SubstituteResult = { filesChanged: number; replacements: number };

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Replace every literal occurrence of `fromToken` with `toToken` across the given
 * files. Used in two places:
 *   - prepare-project   at setup, the template's name -> the new project name
 *   - import-changes    on every import, the source repo's name -> the destination's
 *
 * Parameterised by from-token, to-token, and the file set — the caller decides
 * which files; this only rewrites the literal token. A distinctive project name
 * makes false positives unlikely (avoid naming projects after common words).
 * Binary files are skipped. `ignoreCase` exists for rewriting Windows paths,
 * which compare case-insensitively (`c:/...` and `C:/...` are the same place).
 */
export const substituteToken = async (files: readonly string[], fromToken: string, toToken: string, options?: { ignoreCase?: boolean }): Promise<SubstituteResult> => {
	const result: SubstituteResult = { filesChanged: 0, replacements: 0 };
	if (!fromToken || fromToken === toToken) return result;

	const regex = new RegExp(escapeRegExp(fromToken), options?.ignoreCase ? 'gi' : 'g');
	for (const file of files) {
		let buffer: Buffer;
		try {
			buffer = await readFile(file);
		} catch {
			continue;
		}
		if (isProbablyBinary(buffer)) continue;

		const content = buffer.toString('utf8');
		const matches = content.match(regex);
		if (!matches || matches.length === 0) continue;

		await writeFile(file, content.replace(regex, toToken), 'utf8');
		result.filesChanged += 1;
		result.replacements += matches.length;
	}
	return result;
};

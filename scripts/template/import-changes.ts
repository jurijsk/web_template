/// <reference types="node" />

// Import template-owned changes from another repo into the current one.
//
//   tsx scripts/template/import-changes.ts <source-repo-path>
//
// Run it from the repo you want to update — that repo (CWD) is always the
// destination; the source is the one argument. It copies the source's
// template-owned files over yours, deletes the ones the source dropped, rewrites
// the source's project name to yours, and leaves everything unstaged for you to
// review and commit. Direction is just which repo you're standing in: stand in the
// template and point at a project to integrate that project's improvements; stand
// in a project and point at the template to take the latest infrastructure.
// Never commits; requires both trees clean.

import { importChanges } from './sync.js';

await importChanges(process.argv[2]?.trim());

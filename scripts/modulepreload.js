// Keeps each page's <link rel="modulepreload"> list equal to the static import
// graph of its module entry point, so the browser fetches every module in
// parallel instead of discovering them import by import.
//
//   node scripts/modulepreload.js          rewrite the lists in the HTML pages
//   node scripts/modulepreload.js --check  fail if any list is out of date (CI)
//
// The list lives between <!-- modulepreload:start --> and <!-- modulepreload:end -->.

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const CHECK = process.argv.includes('--check');
const START = '<!-- modulepreload:start -->';
const END = '<!-- modulepreload:end -->';

/** Static imports only: `import x from '...'`, `import '...'`, `export ... from '...'` */
const IMPORT_RE = /^\s*(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm;

/** @param {string} entry site-relative path, e.g. javascript/index.js */
function moduleGraph(entry) {
    const seen = new Set();
    const order = [];
    const visit = (file) => {
        if (seen.has(file)) return;
        seen.add(file);
        const src = readFileSync(file, 'utf8');
        for (const match of src.matchAll(IMPORT_RE)) {
            visit(posix.normalize(join(dirname(file), match[1]).replaceAll('\\', '/')));
        }
        order.push(file);
    };
    visit(entry);
    // Entry first, then its dependencies in a stable order
    return [entry, ...order.filter((f) => f !== entry).sort()];
}

let stale = 0;
for (const page of readdirSync('.').filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(page, 'utf8');
    const entries = [...html.matchAll(/<script type="module" src="([^"?]+)[^"]*"><\/script>/g)].map((m) => m[1]);
    if (!entries.length) continue;
    const modules = [...new Set(entries.flatMap(moduleGraph))];

    const start = html.indexOf(START);
    const end = html.indexOf(END);
    if (start < 0 || end < 0) {
        console.error(`✗ ${page}: missing ${START} … ${END} markers in <head>`);
        stale++;
        continue;
    }
    const indent = html.slice(html.lastIndexOf('\n', start) + 1, start);
    const block = [
        START,
        ...modules.map((m) => `${indent}<link rel="modulepreload" href="${m}">`),
        `${indent}${END}`,
    ].join('\n');
    const next = html.slice(0, start) + block + html.slice(end + END.length);
    if (next === html) {
        console.log(`✓ ${page}: ${modules.length} modules`);
        continue;
    }
    if (CHECK) {
        console.error(`✗ ${page}: modulepreload list is out of date — run: node scripts/modulepreload.js`);
        stale++;
    } else {
        writeFileSync(page, next);
        console.log(`↻ ${page}: ${modules.length} modules`);
    }
}
if (stale) process.exit(1);

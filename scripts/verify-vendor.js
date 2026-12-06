// Checks every pinned third-party file against the hash in javascript/config/vendor.js,
// and that no page loads a vendored file without that same integrity attribute.
// Run: npm run vendor:verify

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { VENDOR } from '../javascript/config/vendor.js';

let failures = 0;
const fail = (msg) => { console.error(`✗ ${msg}`); failures++; };

for (const [name, lib] of Object.entries(VENDOR)) {
    let bytes;
    try {
        bytes = readFileSync(lib.src);
    } catch {
        fail(`${name}: ${lib.src} is missing`);
        continue;
    }
    const actual = 'sha384-' + createHash('sha384').update(bytes).digest('base64');
    if (actual !== lib.integrity) fail(`${name}: hash mismatch\n  expected ${lib.integrity}\n  actual   ${actual}`);
    else console.log(`✓ ${name} ${lib.version}`);
}

// Every file in javascript/vendor/ must be registered
const known = new Set(Object.values(VENDOR).map((lib) => lib.src));
for (const file of readdirSync('javascript/vendor')) {
    if (file.endsWith('.md')) continue;
    if (!known.has(`javascript/vendor/${file}`)) fail(`javascript/vendor/${file} is not listed in javascript/config/vendor.js`);
}

// Static <script src="javascript/vendor/..."> tags must carry the registered hash
for (const page of readdirSync('.').filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(page, 'utf8');
    for (const tag of html.match(/<script[^>]+src="javascript\/vendor\/[^"]+"[^>]*>/g) || []) {
        const src = tag.match(/src="([^"]+)"/)[1];
        const lib = Object.values(VENDOR).find((l) => l.src === src);
        const integrity = (tag.match(/integrity="([^"]+)"/) || [])[1];
        if (!lib || integrity !== lib.integrity) fail(`${page}: ${src} must have integrity="${lib ? lib.integrity : '?'}"`);
    }
}

if (failures) {
    console.error(`\n${failures} vendor check(s) failed`);
    process.exit(1);
}

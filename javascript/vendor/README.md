# Vendored libraries

Third-party code is self-hosted here instead of loaded from a CDN, so a new
upstream release (or a compromised CDN) can never run on our pages. The
frontend has no package manager at runtime, so this file and
`javascript/config/vendor.js` are the source of truth for what we ship.

| Library | Version | File | Used for | Loaded | License |
| --- | --- | --- | --- | --- | --- |
| [SheetJS Community Edition](https://sheetjs.com/) | 0.20.3 | `xlsx-0.20.3.full.min.js` | Attendance export to `.xlsx` | When the teacher exports | Apache-2.0 |
| [html5-qrcode](https://github.com/mebjas/html5-qrcode) | 2.3.8 | `html5-qrcode-2.3.8.min.js` | Teacher's camera QR scanner | When the scanner opens | Apache-2.0 |
| [kjua](https://github.com/lrsjng/kjua) | 0.9.0 | `kjua-0.9.0.min.js` | Drawing the student's QR code | When the QR view is shown | MIT |

Every file is loaded through `loadVendor()` (`javascript/utils/loadVendor.js`)
with its Subresource Integrity hash from `javascript/config/vendor.js`: if the
bytes change, the browser refuses to run the file.

## Updating a library

1. Download the new build from the official source (for SheetJS:
   `https://cdn.sheetjs.com/`; it is not published to npm).
2. Save it here with the version in the file name and delete the old file.
3. Update the entry in `javascript/config/vendor.js` (version, src) and this table.
4. Run `npm run vendor:verify`. It prints the actual hash on mismatch; copy it
   into `integrity` after checking the file came from the official source.
5. Check the upstream changelog and security advisories, then test the feature
   that uses it (export, scanner or student QR).

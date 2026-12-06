// @ts-check
/**
 * Third-party libraries, self-hosted in javascript/vendor/ and pinned by
 * Subresource Integrity hash: the browser refuses a file whose bytes changed.
 *
 * To update a library: replace its file (keep the version in the name), update
 * the entry here and in javascript/vendor/README.md, then run
 * `npm run vendor:verify` — it recomputes every hash and fails on a mismatch.
 */

/**
 * @typedef {Object} VendorLib
 * @property {string} version   Upstream version of the file
 * @property {string} src       Path from the site root (all pages live at the root)
 * @property {string} integrity SRI hash of the file
 * @property {string} global    Global the library defines once loaded
 */

/** @type {Readonly<Record<'xlsx' | 'html5qrcode' | 'kjua', VendorLib>>} */
export const VENDOR = Object.freeze({
    xlsx: {
        version: '0.20.3',
        src: 'javascript/vendor/xlsx-0.20.3.full.min.js',
        integrity: 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT',
        global: 'XLSX',
    },
    html5qrcode: {
        version: '2.3.8',
        src: 'javascript/vendor/html5-qrcode-2.3.8.min.js',
        integrity: 'sha384-c9d8RFSL+u3exBOJ4Yp3HUJXS4znl9f+z66d1y54ig+ea249SpqR+w1wyvXz/lk+',
        global: 'Html5Qrcode',
    },
    kjua: {
        version: '0.9.0',
        src: 'javascript/vendor/kjua-0.9.0.min.js',
        integrity: 'sha384-ayVM0To8wzK2eG/sCNqF3XW4aHfJBsYEneUeObYWVZCnBZbscaz45eTQaxEowih9',
        global: 'kjua',
    },
});

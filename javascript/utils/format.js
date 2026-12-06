// @ts-check
/**
 * Locale-aware formatting with reused Intl objects.
 *
 * Creating an Intl.DateTimeFormat / Collator is far more expensive than using
 * one, and toLocaleDateString() creates a new one on every call. Tables format
 * hundreds of dates, so formatters are created once per (locale, options) and
 * reused; a language switch simply asks for another locale.
 */

/** @type {Map<string, Intl.DateTimeFormat>} */
const dateFormats = new Map();
/** @type {Map<string, Intl.NumberFormat>} */
const numberFormats = new Map();
/** @type {Map<string, Intl.Collator>} */
const collators = new Map();

/**
 * @param {string} locale
 * @param {object} options
 */
const keyOf = (locale, options) => `${locale}|${JSON.stringify(options)}`;

/**
 * @param {string} locale  BCP 47 tag, e.g. 'bg-BG'
 * @param {Intl.DateTimeFormatOptions} [options]
 */
export function dateFormatter(locale, options = {}) {
    const key = keyOf(locale, options);
    let format = dateFormats.get(key);
    if (!format) {
        format = new Intl.DateTimeFormat(locale, options);
        dateFormats.set(key, format);
    }
    return format;
}

/**
 * @param {Date | number} date
 * @param {string} locale
 * @param {Intl.DateTimeFormatOptions} [options]
 */
export function formatDate(date, locale, options) {
    return dateFormatter(locale, options).format(date);
}

/**
 * @param {string} locale
 * @param {Intl.NumberFormatOptions} [options]
 */
export function numberFormatter(locale, options = {}) {
    const key = keyOf(locale, options);
    let format = numberFormats.get(key);
    if (!format) {
        format = new Intl.NumberFormat(locale, options);
        numberFormats.set(key, format);
    }
    return format;
}

/**
 * @param {string} locale
 * @param {Intl.CollatorOptions} [options]
 */
export function collator(locale, options = {}) {
    const key = keyOf(locale, options);
    let value = collators.get(key);
    if (!value) {
        value = new Intl.Collator(locale, options);
        collators.set(key, value);
    }
    return value;
}

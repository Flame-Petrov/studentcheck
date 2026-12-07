// @ts-check
/**
 * Markup that scripts repeat (skeleton rows, cards) lives in <template>
 * elements in the page, next to the static first-paint copy, instead of in
 * HTML strings inside the scripts.
 */

/**
 * Clone the single root element of a page <template>.
 * @param {string} id - the template's id
 * @returns {HTMLElement}
 */
export function cloneTemplate(id) {
    const template = document.getElementById(id);
    const root = template instanceof HTMLTemplateElement ? template.content.firstElementChild : null;
    if (!root) throw new Error(`Missing <template id="${id}">`);
    return /** @type {HTMLElement} */ (root.cloneNode(true));
}

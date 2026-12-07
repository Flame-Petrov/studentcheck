/**
 * Overlays: every modal in the app is a native <dialog> opened with
 * showModal(), so the browser provides the top layer (no z-index fights), an
 * inert page behind it and the dialog semantics for assistive technology.
 *
 * Escape stays with the feature that owns the dialog: each one already decides
 * what Escape means (close, step back, ask before discarding a scan). The
 * browser's own "close request" is therefore suppressed while a dialog is open;
 * other close requests (Android back gesture) are turned into an Escape key
 * event for the same handlers. See docs/ARCHITECTURE.md → Dialogs.
 */

/** @param {Element | null | undefined} el */
function isDialog(el) {
    return typeof HTMLDialogElement !== 'undefined' && el instanceof HTMLDialogElement;
}

function anyDialogOpen() {
    return Boolean(document.querySelector('dialog[open]'));
}

// Runs after the features' own keydown listeners (window is the last stop of
// the bubbling phase): they handled Escape, so the browser must not also close
// the top dialog — or the one underneath it.
window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && anyDialogOpen()) event.preventDefault();
});

/**
 * Hand a close request that did not come from the Escape key (e.g. the Android
 * back gesture) to the dialog's Escape handling, instead of closing it behind
 * the feature's back.
 * @param {HTMLDialogElement} dialog
 */
function routeCloseRequests(dialog) {
    if (dialog.dataset.closeRequests === 'routed') return;
    dialog.dataset.closeRequests = 'routed';
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        const target = dialog.contains(document.activeElement) ? document.activeElement : dialog;
        target?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
}

// Cache of overlay elements
const overlayCache = new Map();

/**
 * Get overlay element by ID, with caching
 * @param {string} id - Overlay element ID
 * @returns {HTMLElement|null} Overlay element or null
 */
export function getOverlay(id) {
    if (overlayCache.has(id)) {
        return overlayCache.get(id);
    }
    const element = document.getElementById(id);
    if (element) {
        overlayCache.set(id, element);
    }
    return element;
}

/**
 * Show an overlay (set visibility to visible)
 * @param {HTMLElement|string} overlay - Overlay element or ID
 * @param {boolean} hideBodyOverflow - Whether to hide body overflow (default: true)
 */
export function showOverlay(overlay, hideBodyOverflow = true) {
    const element = typeof overlay === 'string' ? getOverlay(overlay) : overlay;
    if (element) {
        if (isDialog(element)) {
            routeCloseRequests(element);
            if (!element.open) element.showModal();
        } else {
            element.style.visibility = 'visible';
        }
        if (hideBodyOverflow) {
            document.body.style.overflow = 'hidden';
        }
    }
}

/**
 * Hide an overlay (set visibility to hidden)
 * @param {HTMLElement|string} overlay - Overlay element or ID
 * @param {boolean} restoreBodyOverflow - Whether to restore body overflow (default: true)
 */
export function hideOverlay(overlay, restoreBodyOverflow = true) {
    const element = typeof overlay === 'string' ? getOverlay(overlay) : overlay;
    if (element) {
        if (isDialog(element)) {
            if (element.open) element.close();
        } else {
            element.style.visibility = 'hidden';
        }
        if (restoreBodyOverflow) {
            document.body.style.overflow = '';
        }
    }
}

/**
 * Check if overlay is visible
 * @param {HTMLElement|string} overlay - Overlay element or ID
 * @returns {boolean} True if visible
 */
export function isOverlayVisible(overlay) {
    const element = typeof overlay === 'string' ? getOverlay(overlay) : overlay;
    if (!element) return false;
    return isDialog(element) ? element.open : element.style.visibility === 'visible';
}

/**
 * Ensure overlay exists, create if missing
 * @param {string} id - Overlay element ID
 * @param {Function} createFn - Function to create overlay if missing
 * @returns {HTMLElement} Overlay element
 */
export function ensureOverlay(id, createFn) {
    let element = getOverlay(id);
    if (!element && createFn) {
        element = createFn();
        if (element) {
            overlayCache.set(id, element);
        }
    }
    return element;
}

/**
 * Reusable confirmation overlay
 */
let confirmOverlay = null;
let confirmBackdropHandler = null; // the open dialog's backdrop-click listener
let confirmEscapeHandler = null;

/** Translate a UI string via the global i18n helper, with an English fallback */
function tr(key, fallback) {
    try {
        const value = window.i18n?.t?.(key);
        if (value && value !== key) return value;
    } catch (_) {}
    return fallback;
}

/**
 * Ensure confirmation overlay exists
 * @returns {HTMLElement} Confirmation overlay element
 */
export function ensureConfirmOverlay() {
    if (confirmOverlay) return confirmOverlay;
    confirmOverlay = document.createElement('dialog');
    confirmOverlay.id = 'confirmOverlay';
    confirmOverlay.className = 'overlay';
    confirmOverlay.setAttribute('aria-labelledby', 'confirmTitle');
    confirmOverlay.setAttribute('aria-describedby', 'confirmMessage');
    confirmOverlay.innerHTML = `
        <div class="confirm-popup" data-role="dialog-panel">
            <h3 id="confirmTitle" class="confirm-title">Confirm</h3>
            <p id="confirmMessage" class="confirm-message"></p>
            <div class="confirm-actions">
                <button type="button" id="confirmCancelBtn" class="role-button">Cancel</button>
                <button type="button" id="confirmOkBtn" class="role-button danger">Confirm</button>
            </div>
        </div>`;
    document.body.appendChild(confirmOverlay);
    return confirmOverlay;
}

/**
 * Open confirmation overlay
 * @param {string} message - Confirmation message
 * @param {Function} onConfirm - Callback on confirm
 * @param {Function} onCancel - Callback on cancel
 */
export function openConfirmOverlay(message, onConfirm, onCancel, options = {}) {
    options = options || {};
    ensureConfirmOverlay();
    const popupEl = confirmOverlay.querySelector('[data-role="dialog-panel"]');
    if (popupEl) {
        if (popupEl.dataset.dynamicPopupClass) {
            popupEl.classList.remove(popupEl.dataset.dynamicPopupClass);
            delete popupEl.dataset.dynamicPopupClass;
        }
        if (options.popupClass) {
            popupEl.classList.add(options.popupClass);
            popupEl.dataset.dynamicPopupClass = options.popupClass;
        }
    }
    const msgEl = confirmOverlay.querySelector('#confirmMessage');
    if (msgEl) msgEl.textContent = message || tr('are_you_sure', 'Are you sure?');
    const titleEl = confirmOverlay.querySelector('#confirmTitle');
    if (titleEl) {
        titleEl.textContent = options.title !== undefined ? options.title : tr('confirm_title', 'Confirm');
    }
    const cancelBtn = confirmOverlay.querySelector('#confirmCancelBtn');
    const okBtn = confirmOverlay.querySelector('#confirmOkBtn');
    const cleanup = () => {
        cancelBtn?.replaceWith(cancelBtn.cloneNode(true));
        okBtn?.replaceWith(okBtn.cloneNode(true));
    };
    // Re-query after cloning
    let newCancel = null, newOk = null;
    const wire = () => {
        newCancel = confirmOverlay.querySelector('#confirmCancelBtn');
        newOk = confirmOverlay.querySelector('#confirmOkBtn');
        if (newCancel) {
            const hideCancel = options.hideCancel === true;
            newCancel.style.display = hideCancel ? 'none' : '';
            // Always set the text: the button is reused, so it would keep the last caller's label
            newCancel.textContent = options.cancelText !== undefined ? options.cancelText : tr('cancel_btn', 'Cancel');
        }
        if (newOk) {
            newOk.textContent = options.okText !== undefined ? options.okText : tr('confirm_btn', 'Confirm');
            newOk.className = `role-button ${options.okClass || 'danger'}`;
        }
        newCancel?.addEventListener('click', () => {
            closeConfirmOverlay();
            if (onCancel) {
                try {
                    onCancel();
                } catch (e) {
                    console.error('[Confirm Overlay] Cancel callback error:', e);
                }
            }
        });
        newOk?.addEventListener('click', async () => {
            closeConfirmOverlay();
            if (onConfirm) {
                try {
                    // Await async callbacks to prevent unhandled promise rejections
                    const result = onConfirm();
                    if (result && typeof result.then === 'function') {
                        await result;
                    }
                } catch (e) {
                    // Log error but ensure overlay closes
                    console.error('[Confirm Overlay] Confirm callback error:', e);
                    // Error is logged; overlay already closed, UI remains responsive
                }
            }
        });
    };
    cleanup();
    wire();
    showOverlay(confirmOverlay, false);
    // Escape = Cancel. Handled here and stopped, so the dialog underneath
    // (e.g. the class options the confirm was opened from) stays open.
    if (confirmEscapeHandler) confirmOverlay.removeEventListener('keydown', confirmEscapeHandler);
    confirmEscapeHandler = (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        closeConfirmOverlay();
        if (onCancel) onCancel();
    };
    confirmOverlay.addEventListener('keydown', confirmEscapeHandler);
    // Backdrop click = cancel. This used to be a { once: true } listener: any
    // click inside the dialog (its text, padding) bubbled up and used it up, so
    // the backdrop no longer closed the dialog. Now one listener per open dialog,
    // replaced on the next open and removed on close.
    if (confirmBackdropHandler) confirmOverlay.removeEventListener('click', confirmBackdropHandler);
    confirmBackdropHandler = (e) => {
        if (e.target !== confirmOverlay) return;
        closeConfirmOverlay();
        if (onCancel) onCancel();
    };
    confirmOverlay.addEventListener('click', confirmBackdropHandler);
}

/**
 * Close confirmation overlay
 */
export function closeConfirmOverlay() {
    if (!confirmOverlay) return;
    hideOverlay(confirmOverlay, false);
    if (confirmEscapeHandler) {
        confirmOverlay.removeEventListener('keydown', confirmEscapeHandler);
        confirmEscapeHandler = null;
    }
    if (confirmBackdropHandler) {
        confirmOverlay.removeEventListener('click', confirmBackdropHandler);
        confirmBackdropHandler = null;
    }
}

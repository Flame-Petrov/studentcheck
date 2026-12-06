// Globals that the classic scripts (javascript/shared.js, javascript/students.js)
// put on window for the ES modules. Typed loosely on purpose: shared.js is not
// type-checked itself.
export {};

declare global {
    interface Window {
        i18n?: {
            t(key: string, vars?: Record<string, unknown>): string;
            getLanguage(): 'bg' | 'en';
            setLanguage(lang: 'bg' | 'en'): void;
            [key: string]: unknown;
        };
        PendingAction?: {
            start(button: HTMLElement, label?: string): void;
            stop(button: HTMLElement): void;
        };
        [key: string]: unknown;
    }
}

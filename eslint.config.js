import js from '@eslint/js';
import globals from 'globals';

export default [
    {
        ignores: ['javascript/vendor/**', 'javascript/xlsx.full.min.js', 'node_modules/**', 'test-results/**', 'playwright-report/**'],
    },
    js.configs.recommended,
    {
        rules: {
            // `catch (_) {}` is used on purpose for best-effort calls (storage, camera)
            'no-empty': ['error', { allowEmptyCatch: true }],
            'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
            eqeqeq: ['error', 'smart'],
            'no-var': 'error',
            'prefer-const': 'error',
        },
    },
    {
        // Browser code: native ES modules
        files: ['javascript/**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: { ...globals.browser },
        },
    },
    {
        // Classic (non-module) scripts loaded with a plain <script src>
        files: ['javascript/shared.js', 'javascript/students.js', 'javascript/boot/**/*.js'],
        languageOptions: { sourceType: 'script' },
    },
    {
        // Boot scripts run before anything else on old and new browsers alike
        files: ['javascript/boot/**/*.js'],
        rules: { 'no-var': 'off' },
    },
    {
        // Tooling and tests run in Node
        files: ['scripts/**/*.js', 'tests/**/*.js', '*.config.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: { ...globals.node },
        },
    },
    {
        // Tests also contain code that runs in the page (page.evaluate, addInitScript)
        files: ['tests/**/*.js'],
        languageOptions: { globals: { ...globals.node, ...globals.browser } },
    },
];

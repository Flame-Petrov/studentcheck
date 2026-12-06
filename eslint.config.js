import js from '@eslint/js';
import globals from 'globals';

// Module layers, lowest first. A module may import from its own layer and the
// layers below it, never above (docs/ARCHITECTURE.md explains each layer):
//   config → utils → storage, auth → api → state → data → ui → features → pages
// (features may use each other; only the top-level page scripts sit above them)
const LAYERS = ['config', 'utils', 'storage|auth', 'api', 'state', 'data', 'ui', 'features'];
const layerRules = LAYERS.slice(0, -1).map((layer, index) => {
    const above = LAYERS.slice(index + 1).flatMap((l) => l.split('|'));
    return {
        files: layer.split('|').map((dir) => `javascript/${dir}/**/*.js`),
        rules: {
            'no-restricted-imports': ['error', {
                patterns: [{
                    group: above.map((dir) => `../${dir}/*`),
                    message: `"${layer}" modules may only import from lower layers (see docs/ARCHITECTURE.md).`,
                }],
            }],
        },
    };
});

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
    ...layerRules,
];

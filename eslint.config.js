import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import noUiLiterals from './eslint-rules/no-ui-literals.js';

export default defineConfig([
  globalIgnores(['dist', 'dist-*', 'dev-dist', 'coverage', 'playwright-report', 'test-results', 'node_modules', 'public/pdfjs']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: {
      'react-hooks': reactHooks,
      local: { rules: { 'no-ui-literals': noUiLiterals } },
    },
    rules: {
      ...reactHooks.configs.flat['recommended-latest'].rules,
      'react-hooks/exhaustive-deps': ['error', { additionalHooks: '(useLive)' }],
      // Every user-visible string must come from src/i18n/bg.ts.
      'local/no-ui-literals': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // The one place where UI text lives.
    files: ['src/i18n/**'],
    rules: { 'local/no-ui-literals': 'off' },
  },
  {
    files: ['*.{js,ts}', 'eslint-rules/**', 'e2e/**', 'tests/**', 'scripts/**'],
    languageOptions: { globals: { ...globals.node } },
  },
]);

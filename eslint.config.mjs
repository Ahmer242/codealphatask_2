import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const require = createRequire(import.meta.url);
const nextConfigDir = path.dirname(require.resolve('eslint-config-next'));
const jsxA11y = require(
  require.resolve('eslint-plugin-jsx-a11y', { paths: [nextConfigDir, process.cwd()] }),
);

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    name: 'mivessora/jsx-a11y-recommended',
    files: ['**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // Enforce critical interactive/form a11y rules cleanly with Next.js components
      'jsx-a11y/label-has-associated-control': ['error', { assert: 'either' }],
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
  ]),
]);
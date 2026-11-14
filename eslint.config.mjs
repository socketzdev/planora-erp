import tseslint from 'typescript-eslint';
export default [
  { ignores: ['**/dist/**', '**/node_modules/**', 'apps/web/src/vendor/qrcode-generator.mjs'] },
  ...tseslint.configs.recommended,
];

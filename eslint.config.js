import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', '.cache'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser } } },
  // 画面操作テストは Node で動かす（ページの中で動く部分はブラウザ）
  { files: ['e2e/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
);

/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  // 画面操作テスト用のブラウザ置き場（.cache）は見張らない（展開中のファイルをつかんで失敗する）
  server: { watch: { ignored: ['**/.cache/**', '**/e2e/**'] } },
  // 既定のままだと three などを読み込むテストが「suite が見つからない」で落ちるので、明示する
  test: { pool: 'threads' },
});

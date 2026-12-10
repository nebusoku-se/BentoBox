/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  // 既定のままだと three などを読み込むテストが「suite が見つからない」で落ちるので、明示する
  test: { pool: 'threads' },
});

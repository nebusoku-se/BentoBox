// 画面操作のテスト（ブラウザで実際に遊んでみる）
//   npm run e2e                 … すべて
//   npm run e2e -- undo rice    … 名前に undo / rice を含むテストだけ
//   E2E_FUZZ=300 npm run e2e -- fuzz … ランダム操作の回数を増やす
// 初回はテスト用のブラウザ（chrome-headless-shell）を .cache/ にダウンロードする。
// E2E_CHROME にブラウザのパスを入れると、それを使う。
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import {
  Browser,
  computeExecutablePath,
  detectBrowserPlatform,
  getInstalledBrowsers,
  install,
  resolveBuildId,
} from '@puppeteer/browsers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, '.cache', 'e2e-browser');

async function browserPath() {
  if (process.env.E2E_CHROME) return process.env.E2E_CHROME;
  const browser = Browser.CHROMEHEADLESSSHELL;
  const have = (await getInstalledBrowsers({ cacheDir })).find((b) => b.browser === browser);
  if (have) return have.executablePath;
  const platform = detectBrowserPlatform();
  const buildId = await resolveBuildId(browser, platform, 'stable');
  console.log(`テスト用ブラウザをダウンロード中（${buildId}）…`);
  await install({ browser, buildId, cacheDir });
  return computeExecutablePath({ browser, buildId, cacheDir });
}

const filters = process.argv.slice(2);
const testDir = path.join(root, 'e2e', 'tests');
const files = readdirSync(testDir)
  .filter((f) => f.endsWith('.mjs'))
  .filter((f) => !filters.length || filters.some((k) => f.includes(k)))
  .sort();

const executablePath = await browserPath();
const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: 5299, strictPort: false },
});
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await puppeteer.launch({ executablePath, headless: 'shell' });

let failed = 0;
const t0 = Date.now();
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(testDir, f)).href);
  for (const [name, fn] of Object.entries(mod.tests ?? {})) {
    const label = `${f.replace('.mjs', '')} › ${name}`;
    const s = Date.now();
    try {
      await fn({ browser, base });
      console.log(`  ✓ ${label} (${((Date.now() - s) / 1000).toFixed(1)}s)`);
    } catch (e) {
      failed++;
      console.log(
        `  ✗ ${label}\n      ${String(e?.stack ?? e)
          .split('\n')
          .slice(0, 4)
          .join('\n      ')}`,
      );
    }
  }
}
await browser.close();
await server.close();
console.log(
  failed
    ? `\n${failed} 件失敗（${((Date.now() - t0) / 1000).toFixed(0)}s）`
    : `\nすべて成功（${((Date.now() - t0) / 1000).toFixed(0)}s）`,
);
process.exit(failed ? 1 : 0);

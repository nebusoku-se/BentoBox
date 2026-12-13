// 画面操作テストの道具。ページの中では window.dev（開発用の窓口、src/dev.ts）から内部を見る
import assert from 'node:assert/strict';

export { assert };

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 弁当箱を開いて、おかずの段階から始める（?box=… で自動開始）。
 * 返す page には、ページ内のエラーを集めた page.errors が付く
 */
export async function openBox(browser, base, box = 'pastel', opts = {}) {
  const page = await browser.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.setViewport({
    width: 390,
    height: 844,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    ...opts.viewport,
  });
  if (opts.clearStorage) {
    await page.goto(base);
    await page.evaluate(() => localStorage.clear());
  }
  const q = new URLSearchParams({ box, ...(opts.rice ? { rice: '' } : {}) });
  await page.goto(`${base}?${q}`);
  await page.waitForFunction(() => window.dev?.ready, { timeout: 30000 });
  await wait(300);
  return page;
}

/** ページ内のエラーが無いこと */
export function noErrors(page) {
  assert.deepEqual(page.errors, [], 'ページでエラーが出た');
}

/** 食材を (x, z) に落とす。variant は見た目・大きさの番号 */
export function drop(page, id, x, z, { variant = 0, yaw = 0 } = {}) {
  return page.evaluate(
    async ({ id, x, z, variant, yaw }) => {
      const m = await import('/src/foods/index.ts');
      const def = m.variantOf(m.FOOD_BY_ID.get(id), variant);
      return window.dev.game.dropAt(def, x, z, yaw);
    },
    { id, x, z, variant, yaw },
  );
}

/** トレイのボタンを押して食材を持つ（表示名で探す） */
export function tapFood(page, label) {
  return page.evaluate((label) => {
    const b = [...document.querySelectorAll('.food-btn')].find(
      (e) => e.querySelector('span')?.textContent === label,
    );
    if (!b) throw new Error(`トレイに ${label} が無い`);
    b.click();
  }, label);
}

/** 置いた食材の [id, x, y, z] */
export function placed(page) {
  return page.evaluate(() =>
    window.dev.game.placed.map((q) => {
      const v = q.body.position;
      return [q.def.id, v.x, v.y, v.z];
    }),
  );
}

export const click = (page, id) => page.evaluate((id) => document.getElementById(id).click(), id);

/** 完成して、結果画面が出るまで待つ */
export async function finishAndWait(page) {
  await click(page, 'finish');
  await page.waitForFunction(
    () => !document.getElementById('result').classList.contains('hidden'),
    { timeout: 30000 },
  );
}

/** 画面の座標（ワールド座標 → ピクセル） */
export function toScreen(page, x, y, z) {
  return page.evaluate(
    async (x, y, z) => {
      const THREE = await import('/node_modules/.vite/deps/three.js');
      const v = new THREE.Vector3(x, y, z).project(window.dev.game.stage.camera);
      return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
    },
    x,
    y,
    z,
  );
}

/** 保存データ（図鑑・ベストなど） */
export function saved(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('bentobox.v1') ?? '{}'));
}

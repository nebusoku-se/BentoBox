// 弁当箱ごとに：始められる・置ける・完成できる。タイトルの見本弁当が箱に収まる
import { assert, drop, finishAndWait, noErrors, openBox, wait } from '../lib.mjs';

const BOXES = ['pastel', 'wappa', 'shokado', 'alumi', 'konbini'];

export const tests = {
  async '5 つの箱で、置いて完成まで'({ browser, base }) {
    for (const box of BOXES) {
      const page = await openBox(browser, base, box);
      await drop(page, 'karaage', 3, -2);
      await drop(page, 'tamago', 3, 2.5, { yaw: 2 });
      await drop(page, 'broccoli', 5, 0);
      await wait(1500);
      const n = await page.evaluate(() => window.dev.game.placed.length);
      assert.equal(n, 3, `${box}: 置いた数`);
      await finishAndWait(page);
      const title = await page.evaluate(() => document.getElementById('result-extra') !== null);
      assert.ok(title, `${box}: 結果画面`);
      noErrors(page);
      await page.close();
    }
  },

  async 'タイトルの見本弁当が、どの箱でも箱の中に収まる'({ browser, base }) {
    const page = await browser.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(base);
    await page.waitForFunction(() => window.dev?.ready);
    for (let i = 0; i < BOXES.length; i++) {
      await wait(3000);
      const r = await page.evaluate(() => {
        const g = window.dev.game;
        return {
          id: g.bento.def.id,
          n: g.placed.length,
          want: g.bento.def.sample.length,
          outside: g.placed
            .filter((q) => !g.bento.contains(q.body.position.x, q.body.position.z, 0.2))
            .map((q) => q.def.id),
        };
      });
      assert.equal(r.n, r.want, `${r.id}: 見本の数`);
      assert.deepEqual(r.outside, [], `${r.id}: 箱の外に出た見本`);
      await page.evaluate(() => document.getElementById('next-box').click());
    }
    noErrors(page);
    await page.close();
  },
};

// 戻す・進む・全消し
import { assert, click, drop, noErrors, openBox, placed, wait } from '../lib.mjs';

const near = (a, b, eps = 0.05) => Math.abs(a - b) < eps;

export const tests = {
  async '置いてはじかれた食材も、戻すと元の位置へ'({ browser, base }) {
    const page = await openBox(browser, base);
    await drop(page, 'ume', 3, 0);
    await wait(2000);
    const [, x0, , z0] = (await placed(page))[0];
    await drop(page, 'hamburg', 3.6, 0.3);
    await wait(2500);
    const moved = (await placed(page)).find((p) => p[0] === 'ume');
    assert.ok(
      !near(moved[1], x0) || !near(moved[3], z0),
      '梅干しがはじかれていない（テストの前提）',
    );
    await click(page, 'undo');
    await wait(1000);
    const back = await placed(page);
    assert.equal(back.length, 1);
    assert.ok(near(back[0][1], x0) && near(back[0][3], z0), '梅干しが元の位置に戻らない');
    await click(page, 'redo');
    await wait(500);
    assert.equal((await placed(page)).length, 2, '進むでハンバーグが戻らない');
    noErrors(page);
    await page.close();
  },

  async '全消しは 2 回押しで消え、戻すで元に戻る'({ browser, base }) {
    const page = await openBox(browser, base);
    await drop(page, 'karaage', 3, -2);
    await drop(page, 'tamago', 3, 2);
    await wait(1500);
    await click(page, 'reset');
    assert.equal((await placed(page)).length, 2, '1 回目で消えてしまった');
    await wait(3500); // 読んでから押しても間に合う
    await click(page, 'reset');
    assert.equal((await placed(page)).length, 0, '2 回目で消えない');
    await click(page, 'undo');
    await wait(500);
    assert.equal((await placed(page)).length, 2, '戻すで元に戻らない');
    await click(page, 'redo');
    assert.equal((await placed(page)).length, 0, '進むで、もう一度消えない');
    noErrors(page);
    await page.close();
  },

  async 'カレーの上の食材を戻すと、カレーの形も元に戻る'({ browser, base }) {
    const page = await openBox(browser, base);
    // カレーを注ぐ（押している間そそぐ）
    await page.evaluate(() =>
      import('/src/foods/index.ts').then((m) => window.dev.selectFood(m.FOOD_BY_ID.get('curry'))),
    );
    const fy = await page.evaluate(() => window.dev.game.bento.floorTop);
    const { toScreen } = await import('../lib.mjs');
    const c = await toScreen(page, 3.5, fy, 0);
    await page.touchscreen.touchStart(c.x, c.y);
    await wait(2500);
    await page.touchscreen.touchEnd();
    await page.evaluate(() => window.dev.selectFood(null));
    await wait(1500);
    const shape = () =>
      page.evaluate(() => {
        const parts = window.dev.game.history.decoParts();
        return parts.map((pt) => Array.from(pt.mesh.geometry.attributes.position.array));
      });
    const before = await shape();
    assert.ok(before.length > 0, 'カレーが注げていない');
    await drop(page, 'hamburg', 3.5, 0);
    await wait(3000);
    const pressed = await shape();
    assert.notDeepEqual(pressed, before, 'ハンバーグの下が押しつぶされていない');
    await click(page, 'undo');
    await wait(500);
    const after = await shape();
    assert.deepEqual(after, before, '戻したあと、カレーがくりぬかれたまま');
    noErrors(page);
    await page.close();
  },
};

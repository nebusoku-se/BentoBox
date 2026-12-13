// 遊び方まわり：見た目・大きさの切り替え、回転、完成→つづき、コンボの回数
import {
  assert,
  click,
  drop,
  finishAndWait,
  noErrors,
  openBox,
  saved,
  tapFood,
  wait,
} from '../lib.mjs';

const selected = (page) =>
  page.evaluate(() => {
    const s = window.dev.game.selected;
    return s ? `${s.id}:${s.variant ?? 0}` : null;
  });

export const tests = {
  async '見た目・大きさの切り替えを覚えている'({ browser, base }) {
    const page = await openBox(browser, base, 'pastel', { clearStorage: true });
    await tapFood(page, 'とんかつ');
    assert.equal(await selected(page), 'tonkatsu:0');
    await page.evaluate(() =>
      [...document.querySelectorAll('.variant')]
        .find((b) => b.textContent === 'カットなし')
        .click(),
    );
    assert.equal(await selected(page), 'tonkatsu:1');
    await tapFood(page, '唐揚げ');
    await tapFood(page, 'とんかつ');
    assert.equal(await selected(page), 'tonkatsu:1', '選び直すと元に戻ってしまう');
    await tapFood(page, 'とんかつ');
    assert.equal(await selected(page), null, 'もう一度押しても持つのをやめない');
    noErrors(page);
    await page.close();
  },

  async '別の食材に持ちかえると、回転は 0° に戻る'({ browser, base }) {
    const page = await openBox(browser, base);
    await tapFood(page, 'ブロッコリー');
    await click(page, 'rotate');
    await click(page, 'rotate');
    assert.equal(await page.evaluate(() => window.dev.game.rotationDeg), 90);
    await tapFood(page, '卵焼き');
    assert.equal(await page.evaluate(() => window.dev.game.rotationDeg), 0);
    noErrors(page);
    await page.close();
  },

  async '回転の 0° は弁当箱が基準（カメラを回しても同じ向き）、0°に戻すで戻る'({ browser, base }) {
    const page = await openBox(browser, base);
    await tapFood(page, 'エビフライ');
    await click(page, 'rotate');
    await click(page, 'tilt');
    await click(page, 'tilt');
    const quat = () =>
      page.evaluate(() =>
        window.dev.game
          .ghostQuat()
          .toArray()
          .map((v) => Math.round(v * 1000) / 1000),
      );
    const front = await quat();
    await page.evaluate(() => {
      const g = window.dev.game;
      g.cam.yaw = g.camGoal.yaw = 0.6;
    });
    assert.deepEqual(await quat(), front, 'カメラの向きで食材の向きが変わる');
    const arrow = await page.evaluate(() => window.dev.game.rotArrows.pitch.visible);
    assert.ok(arrow, '縦回転の矢印が出ていない');
    await click(page, 'rot-reset');
    assert.deepEqual(
      await page.evaluate(() => [window.dev.game.rotationDeg, window.dev.game.pitchDeg]),
      [0, 0],
    );
    assert.ok(
      await page.evaluate(() => document.getElementById('rot-reset').disabled),
      '0°なのに「0°に戻す」が押せる',
    );
    noErrors(page);
    await page.close();
  },

  async '完成→つづきで、持っていた食材を持ち直す'({ browser, base }) {
    const page = await openBox(browser, base);
    await drop(page, 'karaage', 3, 0);
    await tapFood(page, 'プチトマト');
    await finishAndWait(page);
    await click(page, 'again');
    await wait(500);
    assert.equal(await selected(page), 'tomato:0');
    const combo = await page.evaluate(() => document.getElementById('combo').textContent);
    assert.equal(combo, '', 'コンボの表示が残っている');
    noErrors(page);
    await page.close();
  },

  async 'コンボの回数は、戻す・進むで増えず、完成ごとに 1 回'({ browser, base }) {
    const page = await openBox(browser, base, 'pastel', { clearStorage: true });
    await drop(page, 'ume', -3.5, 0);
    await wait(1200);
    for (let i = 0; i < 3; i++) {
      await click(page, 'undo');
      await wait(200);
      await click(page, 'redo');
      await wait(200);
    }
    assert.equal((await saved(page)).combos?.['日の丸コンボ'], 1);
    await finishAndWait(page);
    assert.equal((await saved(page)).combos?.['日の丸コンボ'], 1, '1 回目の完成');
    await click(page, 'again');
    await wait(500);
    await finishAndWait(page);
    assert.equal((await saved(page)).combos?.['日の丸コンボ'], 2, '2 回目の完成');
    noErrors(page);
    await page.close();
  },
};

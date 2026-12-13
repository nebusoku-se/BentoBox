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

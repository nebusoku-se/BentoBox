// ごはんの段階
import { assert, click, drop, noErrors, openBox, placed, wait } from '../lib.mjs';

export const tests = {
  async '仕切りのある箱は 1 マスに敷き、寸法も 1 マス分を出す'({ browser, base }) {
    for (const box of ['shokado', 'konbini']) {
      const page = await openBox(browser, base, box, { rice: true });
      const r = await page.evaluate(() => window.dev.game.riceSize);
      const b = await page.evaluate(() => {
        const s = window.dev.game.bento.bounds;
        return { w: s.maxX - s.minX, d: s.maxZ - s.minZ };
      });
      assert.ok(r.x < b.w * 0.55, `${box}: ごはんの横 ${r.x.toFixed(1)}`);
      const label = await page.evaluate(() => document.getElementById('rice-size').textContent);
      assert.ok(label.includes(r.x.toFixed(1)), `${box}: 表示 ${label}`);
      noErrors(page);
      await page.close();
    }
  },

  async 'ごはんなしにすると、ハンドルの案内が消える'({ browser, base }) {
    const page = await openBox(browser, base, 'pastel', { rice: true });
    await click(page, 'rice-none');
    const hint = await page.evaluate(() => document.getElementById('hint').textContent);
    assert.ok(!hint.includes('ハンドル'), `案内：${hint}`);
    noErrors(page);
    await page.close();
  },

  async 'ごはんを広げると、埋まったおかずは上へ持ち上がる'({ browser, base }) {
    const page = await openBox(browser, base);
    await drop(page, 'karaage', 3, -1);
    await wait(2000);
    await page.evaluate(() => {
      const g = window.dev.game;
      g.setPhase('rice');
      const b = g.bento.bounds;
      g.setRice({ x0: b.minX, x1: b.maxX, z0: b.minZ, z1: b.maxZ, h: 3 });
      g.setPhase('okazu');
    });
    await wait(2000);
    const top = await page.evaluate(() => window.dev.game.bento.floorTop + 3);
    const [, , y] = (await placed(page))[0];
    assert.ok(y > top, `唐揚げがごはんの中（y=${y.toFixed(2)}、ごはんの上=${top}）`);
    noErrors(page);
    await page.close();
  },
};

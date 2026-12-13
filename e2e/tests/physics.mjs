// 重なり・沈み込み
import { assert, drop, noErrors, openBox, placed, wait } from '../lib.mjs';

export const tests = {
  async 'のりの上に大きい白身フライを乗せても、のりがごはんに沈まない'({ browser, base }) {
    const page = await openBox(browser, base);
    const r = await page.evaluate(() => {
      const g = window.dev.game;
      const r = g.rice;
      return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, top: g.bento.floorTop + r.h };
    });
    await drop(page, 'nori', r.x, r.z);
    await wait(2000);
    await drop(page, 'fishfry', r.x, r.z, { variant: 1, yaw: 2 });
    await wait(3000);
    const nori = (await placed(page)).find((p) => p[0] === 'nori');
    // 当たり判定の半分の厚み（0.13）より 0.03 以上沈まない
    assert.ok(nori[2] > r.top + 0.1, `のりが沈んだ（中心 ${nori[2].toFixed(3)}）`);
    noErrors(page);
    await page.close();
  },

  async 'アルミカップの中の唐揚げは、カップの底より上'({ browser, base }) {
    const page = await openBox(browser, base);
    await drop(page, 'alucup', 3.6, 0);
    await wait(2000);
    await drop(page, 'karaage', 3.6, 0);
    await wait(2500);
    const [cup, kara] = await placed(page);
    assert.ok(kara[2] > cup[2] - 0.9 + 0.5, '唐揚げがカップの底を抜けた');
    assert.ok(Math.hypot(kara[1] - cup[1], kara[3] - cup[3]) < 1.5, '唐揚げがカップに入らない');
    noErrors(page);
    await page.close();
  },
};

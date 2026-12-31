// 戻す・進む・全消し
import { assert, click, drop, noErrors, openBox, placed, toScreen, wait } from '../lib.mjs';

const near = (a, b, eps = 0.05) => Math.abs(a - b) < eps;

/** ハンバーグの上に卵焼きを乗せる。落ち着いたあとの位置を返す */
async function stack(page) {
  await drop(page, 'hamburg', 3.5, 0);
  await settled(page);
  await drop(page, 'tamago', 3.5, 0);
  await settled(page);
  const s = await byId(page);
  assert.ok(s.tamago[1] > s.hamburg[1] + 1, '卵焼きが上に乗っていない（テストの前提）');
  return s;
}

const settled = (page) =>
  page.waitForFunction(() => window.dev.game.placed.every((q) => q.asleep), { timeout: 20000 });

const byId = async (page) =>
  Object.fromEntries((await placed(page)).map(([id, ...pos]) => [id, pos]));

/** 積んだ形が保たれているか（戻した直後だけでなく、落ち着いたあとも） */
async function assertStack(page, want, msg) {
  await settled(page);
  const now = await byId(page);
  for (const id of ['hamburg', 'tamago']) {
    assert.ok(now[id], `${msg}：${id} が無い`);
    const d = Math.hypot(...now[id].map((v, i) => v - want[id][i]));
    assert.ok(d < 0.3, `${msg}：${id} が ${d.toFixed(2)} ずれた`);
  }
}

/** 下のハンバーグの見えている所を押さえ、卵焼きが落ちるまで待つ。押さえた点を返す */
async function pickHamburg(page, tamagoY) {
  await page.evaluate(() => window.dev.selectFood(null));
  const at = await page.evaluate(() => {
    const g = window.dev.game;
    const body = g.placed.find((q) => q.def.id === 'hamburg').body;
    for (let y = innerHeight - 200; y > 100; y -= 4)
      for (let x = 10; x < innerWidth; x += 4)
        if (g.pointerHit({ clientX: x, clientY: y }) && g.rayResult.body === body)
          return { x: x + 4, y: y - 4 };
    return null;
  });
  assert.ok(at, 'ハンバーグが見えていない（テストの前提）');
  await page.touchscreen.touchStart(at.x, at.y);
  assert.equal(await page.evaluate(() => window.dev.game.held?.p.def.id), 'hamburg');
  await page.waitForFunction(
    (y) => window.dev.game.placed.find((q) => q.def.id === 'tamago').body.position.y < y - 0.5,
    { timeout: 20000 },
    tamagoY,
  );
  return at;
}

async function dragTo(page, from, to) {
  for (let k = 1; k <= 6; k++) {
    await page.touchscreen.touchMove(
      from.x + ((to.x - from.x) * k) / 6,
      from.y + ((to.y - from.y) * k) / 6,
    );
    await wait(40);
  }
}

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

  async '下の食材をつまんで動かしても、戻すと上の食材ごと元の形に戻る'({ browser, base }) {
    const page = await openBox(browser, base);
    const before = await stack(page);
    const at = await pickHamburg(page, before.tamago[1]);
    await dragTo(page, at, await toScreen(page, 3.5, 1, 4));
    await page.touchscreen.touchEnd();
    await settled(page);
    const moved = await byId(page);
    assert.ok(Math.abs(moved.hamburg[2] - before.hamburg[2]) > 1, '動いていない（テストの前提）');
    await click(page, 'undo');
    await assertStack(page, before, '戻す');
    await click(page, 'redo');
    await settled(page);
    assert.ok(near((await byId(page)).hamburg[2], moved.hamburg[2], 0.3), '進むで動かない');
    await click(page, 'undo');
    await assertStack(page, before, 'もう一度戻す');
    noErrors(page);
    await page.close();
  },

  async 'つまむのをやめると、落ちた上の食材も元の形に戻る'({ browser, base }) {
    const page = await openBox(browser, base);
    const before = await stack(page);
    await pickHamburg(page, before.tamago[1]);
    await page.touchscreen.touchEnd(); // 動かさずに離すと、浮いたまま
    await page.keyboard.press('Escape');
    await assertStack(page, before, 'やめる');
    noErrors(page);
    await page.close();
  },

  async 'トレイへ捨てた食材も、戻す・進むができる'({ browser, base }) {
    const page = await openBox(browser, base);
    const before = await stack(page);
    const at = await pickHamburg(page, before.tamago[1]);
    await dragTo(page, at, { x: at.x, y: 800 });
    await page.touchscreen.touchEnd();
    assert.deepEqual(Object.keys(await byId(page)), ['tamago'], '捨てられていない');
    await click(page, 'undo');
    await assertStack(page, before, '戻す');
    // 置く前まで戻して進み直しても（体が作り直されても）、最後は捨てた状態になる
    await click(page, 'undo');
    await click(page, 'undo');
    assert.equal((await placed(page)).length, 0);
    for (let i = 0; i < 3; i++) await click(page, 'redo');
    assert.deepEqual(Object.keys(await byId(page)), ['tamago'], '進むで外れない');
    await click(page, 'undo');
    await assertStack(page, before, '進み直してから戻す');
    noErrors(page);
    await page.close();
  },

  async 'CapsLock 中でも Ctrl+Z は戻す、Ctrl+Shift+Z は進む'({ browser, base }) {
    const page = await openBox(browser, base);
    await drop(page, 'ume', 3, 0);
    const press = (key, shiftKey) =>
      page.evaluate(
        (key, shiftKey) =>
          window.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, ctrlKey: true })),
        key,
        shiftKey,
      );
    for (const [undoKey, redoKey] of [
      ['z', 'Z'],
      ['Z', 'z'], // CapsLock 中は大文字・小文字が逆になる
    ]) {
      await press(undoKey, false);
      assert.equal((await placed(page)).length, 0, `Ctrl+${undoKey} で戻らない`);
      await press(redoKey, true);
      assert.equal((await placed(page)).length, 1, `Ctrl+Shift+${redoKey} で進まない`);
    }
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
    // 落ち着いて眠ったときに押しつぶすので、遅い端末でも待てるように時間では決めない
    await page.waitForFunction(() => window.dev.game.placed[0]?.asleep, { timeout: 20000 });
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

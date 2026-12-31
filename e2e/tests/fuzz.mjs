// ランダムに遊んで、壊れた状態にならないか（回数は E2E_FUZZ、既定 60 手 × 2 箱）
import { assert, click, finishAndWait, openBox, toScreen, wait } from '../lib.mjs';

const STEPS = Number(process.env.E2E_FUZZ ?? 60);

/** 箱の中身・物理・画面がそろっているか。おかしな所を文で返す */
function check(page) {
  return page.evaluate(() => {
    const g = window.dev.game;
    const out = [];
    const bodies = new Set(g.world.bodies);
    for (const q of g.placed) {
      if (!bodies.has(q.body)) out.push(`${q.def.id} の体が世界に無い`);
      if (!q.obj.parent) out.push(`${q.def.id} の見た目が画面に無い`);
      const v = q.body.position;
      if (![v.x, v.y, v.z].every(Number.isFinite)) out.push(`${q.def.id} の位置が NaN`);
      else if (v.y < -3) out.push(`${q.def.id} が床を突き抜けた`);
    }
    if (new Set(g.placed).size !== g.placed.length) out.push('同じ食材が二重に入っている');
    const known = new Set(g.placed.map((q) => q.body));
    if (g.held) known.add(g.held.p.body);
    const rice = g.riceEd?.item?.body;
    for (const b of g.world.bodies) {
      if (b.mass > 0 && !known.has(b) && b !== rice) out.push('どこにも属さない体が残っている');
    }
    // 捨てた食材は「戻す」で戻せるよう、記録に残っていてよい
    const removed = new Set(g.history.actions.filter((a) => a.kind === 'remove').map((a) => a.p));
    for (const a of g.history.actions) {
      if (removed.has(a.p)) continue;
      if ((a.kind === 'food' || a.kind === 'move') && !g.placed.includes(a.p) && g.held?.p !== a.p)
        out.push(`記録が、もう無い ${a.p.def.id} を指している`);
    }
    const live = new Set([...g.placed.map((q) => q.obj), g.bento.group]);
    for (const o of [g.ghost, g.landing, g.riceEd?.obj, g.lidAnim?.obj]) if (o) live.add(o);
    for (const pt of g.history.decoParts()) live.add(pt.mesh);
    for (const c of g.stage.scene.children) {
      if (!window.__base.has(c) && !live.has(c)) out.push(`画面に残った物（${c.type}）`);
    }
    return out;
  });
}

async function run(browser, base, box, seed) {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const page = await openBox(browser, base, box);
  await page.evaluate(() => {
    window.__base = new Set(window.dev.game.stage.scene.children);
  });
  const foods = await page.evaluate(() =>
    import('/src/foods/index.ts').then((m) =>
      m.FOODS.filter((f) => f.id !== 'rice').map((f) => [f.id, f.category]),
    ),
  );
  const fy = await page.evaluate(() => window.dev.game.bento.floorTop);
  const rad = await page.evaluate(() => window.dev.game.bento.radius);
  const log = [];
  for (let i = 0; i < STEPS; i++) {
    const r = rnd();
    let op;
    if (r < 0.4) {
      const [id, cat] = pick(foods);
      op = `${id} を置く`;
      await page.evaluate(
        (id) =>
          import('/src/foods/index.ts').then((m) =>
            window.dev.selectFood(m.variantOf(m.FOOD_BY_ID.get(id), 0)),
          ),
        id,
      );
      const a = await toScreen(
        page,
        (rnd() * 2 - 1) * rad * 0.6,
        fy + 1,
        (rnd() * 2 - 1) * rad * 0.5,
      );
      if (cat === 'ソース') {
        const b = await toScreen(page, (rnd() * 2 - 1) * rad * 0.6, fy + 1, 0);
        await page.touchscreen.touchStart(a.x, a.y);
        for (let k = 1; k <= 6; k++) {
          await page.touchscreen.touchMove(
            a.x + ((b.x - a.x) * k) / 6,
            a.y + ((b.y - a.y) * k) / 6,
          );
          await wait(40);
        }
        await page.touchscreen.touchEnd();
      } else {
        if (rnd() < 0.3) await click(page, 'rotate');
        await page.touchscreen.tap(a.x, a.y);
      }
    } else if (r < 0.52) {
      op = '戻す';
      await click(page, 'undo');
    } else if (r < 0.6) {
      op = '進む';
      await click(page, 'redo');
    } else if (r < 0.72) {
      op = 'つまんで動かす';
      await page.evaluate(() => window.dev.selectFood(null));
      const t = await page.evaluate(() => {
        const g = window.dev.game;
        const q = g.placed[Math.floor(Math.random() * g.placed.length)];
        return q && [q.body.position.x, q.body.position.y, q.body.position.z];
      });
      if (t) {
        const a = await toScreen(page, ...t);
        const toTray = rnd() < 0.2;
        const b = toTray
          ? { x: a.x, y: 800 }
          : await toScreen(page, t[0] + rnd() * 4 - 2, t[1], t[2]);
        await page.touchscreen.touchStart(a.x, a.y);
        await wait(80);
        for (let k = 1; k <= 6; k++) {
          await page.touchscreen.touchMove(
            a.x + ((b.x - a.x) * k) / 6,
            a.y + ((b.y - a.y) * k) / 6,
          );
          await wait(40);
        }
        await page.touchscreen.touchEnd();
        if (toTray) op += '（トレイへ捨てる）';
      }
    } else if (r < 0.75) {
      op = '全消し';
      await click(page, 'reset');
      await click(page, 'reset');
    } else if (r < 0.78) {
      op = '完成→つづき';
      await finishAndWait(page);
      await click(page, 'again');
      await wait(300);
    } else if (r < 0.8) {
      op = 'ごはんを直す';
      await page.evaluate(() => window.dev.game.setPhase('rice'));
      await click(page, 'rice-next');
    } else {
      op = '待つ';
      await wait(600);
    }
    await wait(150 + rnd() * 300);
    log.push(op);
    const bad = await check(page);
    assert.deepEqual(
      bad,
      [],
      `${box}（seed ${seed}）${i} 手目「${op}」のあと\n直前：${log.slice(-5).join(' → ')}`,
    );
    assert.deepEqual(page.errors, [], `${box}（seed ${seed}）${i} 手目「${op}」でエラー`);
  }
  await page.close();
}

export const tests = {
  async 'ランダム操作：定番パステル'({ browser, base }) {
    await run(browser, base, 'pastel', 7);
  },
  async 'ランダム操作：コンビニ弁当'({ browser, base }) {
    await run(browser, base, 'konbini', 11);
  },
};

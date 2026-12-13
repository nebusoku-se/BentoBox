// 開発用 URL スイッチ（本番ビルドには含まれない）
//   ?box=pastel|wappa|shokado|alumi|konbini … その弁当箱で即プレイ開始
//   ?fill=20                          … ランダムに食材を落とす
//   ?foods=tomato,rice                … fill で使う食材を限定
//   ?finish                           … fill 後に自動で完成
//   window.dev から内部状態を操作できる
import { BOXES } from './boxes';
import { FOODS, FOOD_BY_ID } from './foods';
import type { api as Api } from './main';
import { FONT, FONT_DISPLAY, waitFonts } from './fontwait';
import { checkCanvas } from './textures';
import { makeAtlas } from './thumbs';

/** OGP 画像（1200×630）を作る */
async function makeOgp(api: typeof Api): Promise<string> {
  await waitFonts();
  const photo = api.game.photo(760, 600);
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 630;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = ctx.createPattern(
    checkCanvas(240, '#fbf1e4', 'rgba(232,180,140,0.32)'),
    'repeat',
  )!;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = '#e6cdb4';
  ctx.beginPath();
  ctx.roundRect(30, 38, 680, 570, 22);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(30, 30, 680, 570, 22);
  ctx.clip();
  ctx.drawImage(photo, 30 - 40, 30 - 15, 760, 600);
  ctx.restore();
  ctx.fillStyle = '#fbf8f1';
  ctx.beginPath();
  ctx.roundRect(735, 120, 435, 400, 22);
  ctx.fill();
  ctx.textAlign = 'center';
  const cx = 952;
  ctx.font = `400 78px ${FONT_DISPLAY}`;
  ctx.fillStyle = '#e5703f';
  ctx.fillText('ぽこぽこ', cx, 235);
  ctx.fillText('弁当', cx, 325);
  ctx.fillStyle = '#b88866';
  ctx.font = `800 24px ${FONT}`;
  ctx.fillText('B E N T O   B O X !', cx, 372);
  ctx.fillStyle = '#5a3e2b';
  ctx.font = `800 24px ${FONT}`;
  ctx.fillText('ポコポコ詰めて、', cx, 425);
  ctx.fillText('100点満点で採点される', cx, 460);
  ctx.fillText('ミニチュア弁当ゲーム', cx, 495);
  return c.toDataURL('image/png');
}

export function initDev(api: typeof Api): void {
  const { game } = api;
  const q = new URLSearchParams(location.search);

  const randomPoint = () => {
    const b = game.bento;
    for (let i = 0; i < 200; i++) {
      const x = (Math.random() * 2 - 1) * b.radius;
      const z = (Math.random() * 2 - 1) * b.radius;
      if (b.contains(x, z, -1)) return { x, z };
    }
    return { x: 0, z: 0 };
  };

  const fill = async (n: number, ids?: string[]) => {
    const pool = ids?.length
      ? ids.map((id) => FOOD_BY_ID.get(id)!).filter(Boolean)
      : FOODS.filter((f) => f.id !== 'rice' && f.category !== 'ソース');
    for (let i = 0; i < n; i++) {
      const def = pool[Math.floor(Math.random() * pool.length)];
      const { x, z } = randomPoint();
      game.dropAt(def, x, z, Math.floor(Math.random() * 8));
      await new Promise((r) => setTimeout(r, 120));
    }
  };

  const dev = {
    ...api,
    fill,
    score: () => game.evaluate(),
    ogp: () => makeOgp(api),
    atlas: () => makeAtlas(FOODS),
    ready: false,
  };
  (window as unknown as { dev: typeof dev }).dev = dev;

  const boxId = q.get('box');
  if (boxId) {
    const idx = BOXES.findIndex((b) => b.id === boxId);
    if (idx >= 0) game.setBox(idx);
    api.startPlay();
    // ?rice が無ければ、ごはんの段階は飛ばしておかずから（自動テスト用）
    if (!q.has('rice')) game.setPhase('okazu');
    game.snapCamera();
    const n = Number(q.get('fill') ?? 0);
    void (async () => {
      if (n > 0) await fill(n, q.get('foods')?.split(','));
      if (q.has('finish')) {
        await new Promise((r) => setTimeout(r, 2500));
        api.finish();
      }
      dev.ready = true;
    })();
  } else dev.ready = true;
}

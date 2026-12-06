// 開発用 URL スイッチ（本番ビルドには含まれない）
//   ?box=pastel|wappa|shokado|alumi  … その弁当箱で即プレイ開始
//   ?fill=20                          … ランダムに食材を落とす
//   ?foods=tomato,rice                … fill で使う食材を限定
//   ?finish                           … fill 後に自動で完成
//   window.dev から内部状態を操作できる
import { BOXES } from './boxes';
import { FOODS, FOOD_BY_ID } from './foods';
import type { api as Api } from './main';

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
    const pool = ids?.length ? ids.map((id) => FOOD_BY_ID.get(id)!).filter(Boolean) : FOODS;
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
    ready: false,
  };
  (window as unknown as { dev: typeof dev }).dev = dev;

  const boxId = q.get('box');
  if (boxId) {
    const idx = BOXES.findIndex((b) => b.id === boxId);
    if (idx >= 0) game.setBox(idx);
    api.startPlay();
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

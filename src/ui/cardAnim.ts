// 結果カードの演出：バーが伸びて、最後に点数シールが「ペタッ」
import * as sfx from '../audio';
import { buildCard } from '../card';
import type { ScoreResult } from '../scoring';
import { replayClass } from './dom';

export function showCardAnimated(
  wrap: HTMLElement,
  photo: HTMLCanvasElement,
  result: ScoreResult,
  boxName: string,
  theme: { name: string; cleared: boolean; date: string } | null,
  onBlob: (jpeg: Blob | null) => void,
): void {
  const card = buildCard(photo, result, boxName, theme, { bars: 0, label: 0 });
  wrap.innerHTML = '';
  wrap.appendChild(card);
  const t0 = performance.now();
  let stamped = false;
  // requestAnimationFrame は環境によって止まることがあるので setTimeout で進める
  const step = () => {
    const t = (performance.now() - t0) / 1000;
    const bars = Math.min(1, Math.max(0, (t - 0.25) / 0.7));
    const label = Math.min(1, Math.max(0, (t - 1.05) / 0.16));
    buildCard(photo, result, boxName, theme, {
      bars: 1 - Math.pow(1 - bars, 3),
      label,
      canvas: card,
    });
    if (label > 0 && !stamped) {
      stamped = true;
      sfx.stamp();
      replayClass(wrap, 'thud');
    }
    if (label < 1) setTimeout(step, 33);
    else setTimeout(() => card.toBlob((b) => onBlob(b), 'image/jpeg', 0.9), 30);
  };
  setTimeout(step, 33);
}

// 完成時のフタ：降りてきてパタンと閉まり、また開いて去っていく
import type * as THREE from 'three';

export interface LidAnim {
  obj: THREE.Group;
  /** 止まる高さ（はみ出しがあれば食材のてっぺん） */
  rest: number;
  /** フタが浮くか */
  float: boolean;
  shut: boolean;
}

const DOWN = 0.55;
const HOLD = 1.45;
const UP = 2.05;
/** 撮影に入るまでの時間 */
export const LID_TOTAL = 2.3;

/** t 秒目の姿勢にする。閉まった瞬間に一度だけ onShut を呼ぶ */
export function animateLid(s: LidAnim, t: number, onShut: (floating: boolean) => void): void {
  const lid = s.obj;
  if (t < DOWN) {
    const k = t / DOWN;
    lid.position.y = s.rest + 18 * (1 - k * k);
    lid.rotation.set(0, 0, 0);
  } else if (t < HOLD) {
    if (!s.shut) {
      s.shut = true;
      onShut(s.float);
    }
    const u = t - DOWN;
    const bounce = Math.exp(-u * 9) * Math.abs(Math.sin(u * 22)) * 0.35;
    lid.position.y = s.rest + bounce;
    if (s.float) {
      // 浮いたフタがぐらぐら
      const w = Math.exp(-u * 1.5);
      lid.rotation.z = Math.sin(u * 13) * 0.07 * w + 0.04;
      lid.rotation.x = Math.cos(u * 11) * 0.05 * w;
    }
  } else {
    const k = Math.min(1, (t - HOLD) / (UP - HOLD));
    lid.position.y = s.rest + 22 * k * k;
    lid.position.z = -10 * k * k;
    lid.rotation.x = -0.6 * k;
    if (t > UP) lid.visible = false;
  }
}

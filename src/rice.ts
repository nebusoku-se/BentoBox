// 敷き詰めるごはん：指の位置と大きさ（横・奥行き）から、箱の内側に収まる底面を決める
import type { Bento } from './boxes';
import { insetConvex, polyArea, type P2 } from './foods/riceSlab';

/** ごはんの長方形（箱と同じ向き。x0 < x1, z0 < z1）と高さ（cm） */
export interface RiceRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
}

/** 半平面 a·p <= c で多角形を切る（Sutherland–Hodgman の 1 辺分） */
function clipHalf(poly: P2[], ax: number, az: number, c: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const dp = ax * p[0] + az * p[1] - c;
    const dq = ax * q[0] + az * q[1] - c;
    if (dp <= 0) out.push(p);
    if (dp * dq < 0) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** 多角形を凸多角形 clip の内側だけに切り抜く */
export function clipConvex(subject: P2[], clip: P2[]): P2[] {
  const s = Math.sign(polyArea(clip)) || 1;
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const [x1, z1] = clip[i];
    const [x2, z2] = clip[(i + 1) % clip.length];
    // 内側が「左」になる向きにそろえて、外向き法線の側を捨てる
    const nx = (z2 - z1) * s;
    const nz = -(x2 - x1) * s;
    out = clipHalf(out, nx, nz, nx * x1 + nz * z1);
  }
  return out;
}

/** 箱の内側（と仕切りのマス）で切り抜いた、ごはんの底面。小さすぎれば null */
export function riceFootprint(b: Bento, r: RiceRect): P2[] | null {
  let poly: P2[] = [
    [r.x0, r.z0],
    [r.x1, r.z0],
    [r.x1, r.z1],
    [r.x0, r.z1],
  ];
  // 内壁から少しだけ離す（ぴったりだと壁にめり込んで見える）
  const wall = insetConvex(b.inner, 0.04);
  poly = clipConvex(poly, wall.length >= 3 ? wall : b.inner);
  // 仕切り：長方形の中心がある側のマスだけに収める
  const x = (r.x0 + r.x1) / 2;
  const z = (r.z0 + r.z1) / 2;
  // 端から端まで通っていない仕切りもあるので、いまの形がその仕切りの長さの範囲にかかるときだけ切る
  const span = (pts: P2[], k: 0 | 1) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const q of pts) {
      lo = Math.min(lo, q[k]);
      hi = Math.max(hi, q[k]);
    }
    return [lo, hi];
  };
  // 長い仕切りから順に（短い仕切りは、長い仕切りで切ったあとの形で判断する）
  const divs = [...(b.def.dividers ?? [])].sort((p, q) => Math.max(q.w, q.d) - Math.max(p.w, p.d));
  for (const d of divs) {
    const gap = 0.04;
    if (poly.length < 3) break;
    const [xlo, xhi] = span(poly, 0);
    const [zlo, zhi] = span(poly, 1);
    if (d.w > d.d) {
      if (Math.min(xhi, d.x + d.w / 2) - Math.max(xlo, d.x - d.w / 2) < 0.3) continue;
    } else if (Math.min(zhi, d.z + d.d / 2) - Math.max(zlo, d.z - d.d / 2) < 0.3) continue;
    if (d.w > d.d) {
      const edge = d.d / 2 + gap;
      poly = z >= d.z ? clipHalf(poly, 0, -1, -(d.z + edge)) : clipHalf(poly, 0, 1, d.z - edge);
    } else {
      const edge = d.w / 2 + gap;
      poly = x >= d.x ? clipHalf(poly, -1, 0, -(d.x + edge)) : clipHalf(poly, 1, 0, d.x - edge);
    }
  }
  if (poly.length < 3 || Math.abs(polyArea(poly)) < 1) return null;
  return poly;
}

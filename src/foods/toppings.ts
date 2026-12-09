// ソース（なぞってかける）と薬味（パラパラ散らす）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { memo, type FoodDef } from './kit';

export interface ToppingStyle {
  kind: 'sauce' | 'sprinkle';
  color: string;
  /** 粒・しずくの大きさ（cm） */
  r: number;
  roughness: number;
  clearcoat: number;
  /** ソース：しずくを置く間隔。薬味：1 回に散らす数 */
  spacing: number;
  count: number;
  /** ソース：しずくのつぶれ具合（高さ ÷ 幅） */
  flat: number;
  /** 薬味：散らす半径 */
  spread: number;
  shape: 'drop' | 'flake' | 'ring' | 'grain';
  /** ソース：なぞるのではなく、押している間注いで広げる（カレー） */
  pool?: boolean;
}

const S = (o: Partial<ToppingStyle> & Pick<ToppingStyle, 'kind' | 'color' | 'r' | 'shape'>) =>
  ({
    roughness: 0.4,
    clearcoat: 0,
    spacing: 0.14,
    count: 0,
    flat: 0.45,
    spread: 1.2,
    ...o,
  }) as ToppingStyle;

export const TOPPING_STYLE: Record<string, ToppingStyle> = {
  worcester: S({
    kind: 'sauce',
    color: '#2b1309',
    r: 0.16,
    flat: 0.32,
    roughness: 0.06,
    spacing: 0.12,
    shape: 'drop',
  }),
  ketchup: S({
    kind: 'sauce',
    color: '#b3170f',
    r: 0.22,
    flat: 0.42,
    roughness: 0.08,
    spacing: 0.13,
    shape: 'drop',
  }),
  mayo: S({
    kind: 'sauce',
    color: '#fbefcb',
    r: 0.22,
    flat: 0.5,
    roughness: 0.22,
    spacing: 0.13,
    shape: 'drop',
  }),
  curry: S({
    kind: 'sauce',
    color: '#7c4613',
    r: 0.85,
    flat: 0.22,
    roughness: 0.1,
    spacing: 0.22,
    shape: 'drop',
    pool: true,
  }),
  katsuobushi: S({
    kind: 'sprinkle',
    color: '#d9a06a',
    r: 0.3,
    roughness: 0.7,
    count: 16,
    spread: 1.3,
    shape: 'flake',
  }),
  negi: S({
    kind: 'sprinkle',
    color: '#5fae3a',
    r: 0.13,
    roughness: 0.5,
    count: 18,
    spread: 1.2,
    shape: 'ring',
  }),
  aonori: S({
    kind: 'sprinkle',
    color: '#2f5a1d',
    r: 0.07,
    roughness: 0.8,
    count: 70,
    spread: 1.3,
    shape: 'grain',
  }),
  cheese: S({
    kind: 'sprinkle',
    color: '#f5eccb',
    r: 0.065,
    roughness: 0.8,
    count: 70,
    spread: 1.3,
    shape: 'grain',
  }),
};

export function toppingMaterial(id: string): THREE.Material {
  const s = TOPPING_STYLE[id];
  return memo(`m.top_${id}`, () => {
    if (s.kind === 'sauce') {
      // 濡れたつや：表面はつるっと、くっきりした映り込み
      return new THREE.MeshPhysicalMaterial({
        color: s.color,
        roughness: s.roughness,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        specularIntensity: 1,
        envMapIntensity: 1.6,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: s.color,
      roughness: s.roughness,
      metalness: 0,
      clearcoat: s.clearcoat,
      clearcoatRoughness: 0.2,
      side: s.shape === 'flake' ? THREE.DoubleSide : THREE.FrontSide,
    });
  });
}

/** しずく・粒 1 つ分の形（原点中心、+Y が表面の外向き） */
export function toppingPiece(id: string, variant = 0): THREE.BufferGeometry {
  const s = TOPPING_STYLE[id];
  return memo(`g.top_${id}_${variant % 4}`, () => {
    let g: THREE.BufferGeometry;
    switch (s.shape) {
      case 'drop':
        g = new THREE.SphereGeometry(s.r, 12, 8);
        g.scale(1, s.flat, 1);
        break;
      case 'flake': {
        // 薄く削った、ふちの不ぞろいな片
        const sh = new THREE.Shape();
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = s.r * (0.6 + 0.4 * Math.abs(Math.sin(a * (2 + variant) + variant)));
          const x = Math.cos(a) * rr * 1.3;
          const y = Math.sin(a) * rr * 0.8;
          if (i === 0) sh.moveTo(x, y);
          else sh.lineTo(x, y);
        }
        g = new THREE.ShapeGeometry(sh);
        g.rotateX(-Math.PI / 2);
        // 少し反らせる
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getX(i) ** 2 * 0.6);
        g.computeVertexNormals();
        break;
      }
      case 'ring':
        g = new THREE.TorusGeometry(s.r, s.r * 0.35, 6, 12);
        g.rotateX(Math.PI / 2);
        break;
      case 'grain':
        g = new THREE.IcosahedronGeometry(s.r * (0.8 + (variant % 3) * 0.2), 0);
        g.scale(1.3, 0.6, 1);
        break;
    }
    return g;
  });
}

/** トレイのアイコン用：ソースは小さな線、薬味は小さな山 */
function previewObject(id: string): THREE.Group {
  const s = TOPPING_STYLE[id];
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  if (s.kind === 'sauce') {
    const pts: THREE.Vector3[] = [];
    const ns: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      pts.push(
        new THREE.Vector3(
          (t - 0.5) * (id === 'curry' ? 2.4 : 2.6),
          0,
          Math.sin(t * Math.PI * (id === 'curry' ? 1.5 : 3)) * 0.5,
        ),
      );
      ns.push(new THREE.Vector3(0, 1, 0));
    }
    parts.push(sauceRibbon(id, pts, ns, 1));
  } else {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = Math.min(s.count, 40);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 1.0;
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rnd() - 0.5) * 0.8, rnd() * Math.PI, (rnd() - 0.5) * 0.8),
      );
      m.compose(
        new THREE.Vector3(Math.cos(a) * r, (1 - r) * 0.5 + rnd() * 0.1, Math.sin(a) * r),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      parts.push(toppingPiece(id, i).clone().applyMatrix4(m));
    }
  }
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(
    mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p))),
    toppingMaterial(id),
  );
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

const T = (
  id: string,
  name: string,
  colors: FoodDef['colors'],
  pitch: number,
  short?: string,
): FoodDef => ({
  id,
  name,
  short,
  category: 'ソース',
  nutri: {},
  colors,
  amount: 0.15,
  edible: true,
  mass: 0,
  pitch,
  shapes: () => [],
  build: () => previewObject(id),
});

export const TOPPINGS: FoodDef[] = [
  T('worcester', 'ウスターソース', { brown: 1 }, 0.9, 'ソース'),
  T('ketchup', 'ケチャップ', { red: 1 }, 1.0),
  T('mayo', 'マヨネーズ', { white: 0.7, yellow: 0.3 }, 1.1, 'マヨ'),
  T('curry', 'カレー', { brown: 0.6, yellow: 0.4 }, 0.8),
  T('katsuobushi', 'かつおぶし', { brown: 1 }, 1.3, 'かつお節'),
  T('negi', '刻みねぎ', { green: 1 }, 1.3, 'ねぎ'),
  T('aonori', '青のり', { green: 1 }, 1.4),
  T('cheese', '粉チーズ', { white: 0.6, yellow: 0.4 }, 1.4, 'チーズ'),
];

/**
 * なぞった道に沿った、なめらかなソースの帯。
 * pts / normals は、くっつく物の座標での表面の点と外向き法線。
 * 断面は上がふっくら・下が平たい楕円。太さは少しゆらぎ、両端は細くなって丸く終わる。
 */
export function sauceRibbon(
  id: string,
  pts: THREE.Vector3[],
  normals: THREE.Vector3[],
  seed = 0,
): THREE.BufferGeometry {
  const s = TOPPING_STYLE[id];
  if (s.pool) {
    const [sp, sn] = pts.length > 1 ? smoothPath(pts, normals, s.r * 0.5, 0) : [pts, normals];
    return saucePool(id, sp, sn, seed);
  }
  if (pts.length === 1) {
    // タップだけ：ぽてっとしたひとしずく
    const g = new THREE.SphereGeometry(s.r * 1.6, 20, 12);
    g.scale(1, s.flat * 0.85, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      normals[0].clone().normalize(),
    );
    g.applyQuaternion(q);
    g.translate(pts[0].x, pts[0].y, pts[0].z);
    g.translate(
      ...normals[0]
        .clone()
        .multiplyScalar(s.r * s.flat * 0.35)
        .toArray(),
    );
    return g;
  }
  // 手ブレのギザギザをならす：間引いてから角を丸める
  const [sp, sn] = smoothPath(pts, normals, s.r * 0.9);
  if (sp.length === 1) return sauceRibbon(id, sp, sn, seed);
  const curve = new THREE.CatmullRomCurve3(sp, false, 'centripetal');
  const len = Math.max(0.01, curve.getLength());
  const segs = Math.max(10, Math.ceil(len / 0.04));
  const K = 18;
  const pos: number[] = [];
  const idx: number[] = [];
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const endR = Math.min(s.r * 1.1, len / 2);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const P = curve.getPointAt(t);
    const T = curve.getTangentAt(t);
    // 表面の法線をなめらかに補間し、進む向きと直交させる
    const f = t * (sn.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(sn.length - 1, i0 + 1);
    N.copy(sn[i0]).lerp(sn[i1], f - i0);
    N.addScaledVector(T, -N.dot(T)).normalize();
    B.crossVectors(T, N).normalize();
    // 両端は半球のように丸く閉じ、途中はゆるくふくらんだりやせたり
    const d = t * len;
    const e = Math.min(1, Math.min(d, len - d) / endR);
    const round = Math.sqrt(Math.max(0, 1 - (1 - e) * (1 - e)));
    const wobble = 1 + 0.12 * Math.sin(d * 3.1 + seed) + 0.06 * Math.sin(d * 7.7 + seed * 2);
    const w = s.r * round * wobble;
    const h = s.r * s.flat * 2 * round * (0.85 + 0.15 * wobble);
    for (let k = 0; k < K; k++) {
      const a = (k / K) * Math.PI * 2;
      const c = Math.cos(a);
      const sv = Math.sin(a);
      // 上半分は表面張力でふっくら、下半分は表面にぺたっと
      const up = sv > 0 ? Math.pow(sv, 0.6) * h : sv * h * 0.1;
      const lift = h * 0.08;
      pos.push(
        P.x + B.x * c * w + N.x * (up + lift),
        P.y + B.y * c * w + N.y * (up + lift),
        P.z + B.z * c * w + N.z * (up + lift),
      );
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let k = 0; k < K; k++) {
      const a = i * K + k;
      const b = i * K + ((k + 1) % K);
      const c = a + K;
      const d = b + K;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // 頂点を共有したまま法線を出す → 角ばらず、つるっとした面になる
  g.computeVertexNormals();
  return g;
}

/** 点を一定間隔に間引き、チャイキン法で角を落とす */
function smoothPath(
  pts: THREE.Vector3[],
  ns: THREE.Vector3[],
  minGap: number,
  rounds = 3,
): [THREE.Vector3[], THREE.Vector3[]] {
  let p: THREE.Vector3[] = [pts[0]];
  let n: THREE.Vector3[] = [ns[0]];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].distanceTo(p[p.length - 1]) >= minGap || i === pts.length - 1) {
      if (
        i === pts.length - 1 &&
        p.length > 1 &&
        pts[i].distanceTo(p[p.length - 1]) < minGap * 0.5
      ) {
        p[p.length - 1] = pts[i];
        n[n.length - 1] = ns[i];
      } else {
        p.push(pts[i]);
        n.push(ns[i]);
      }
    }
  }
  if (p.length === 2 && p[0].distanceTo(p[1]) < minGap * 0.5) return [[p[0]], [n[0]]];
  for (let it = 0; it < rounds && p.length > 2; it++) {
    const q: THREE.Vector3[] = [p[0]];
    const m: THREE.Vector3[] = [n[0]];
    for (let i = 0; i < p.length - 1; i++) {
      q.push(p[i].clone().lerp(p[i + 1], 0.25), p[i].clone().lerp(p[i + 1], 0.75));
      m.push(
        n[i]
          .clone()
          .lerp(n[i + 1], 0.25)
          .normalize(),
        n[i]
          .clone()
          .lerp(n[i + 1], 0.75)
          .normalize(),
      );
    }
    q.push(p[p.length - 1]);
    m.push(n[n.length - 1]);
    p = q;
    n = m;
  }
  return [p, n];
}

/**
 * 注いで広がるソース（カレー）の水たまり。
 * 注いだ点ごとの広がり（半径）から高さの場を作り、重なったところは 1 つにつながる。
 * 場の外の点はふちの線まで引き寄せて、表面の少し下に沈める。
 */
export function saucePool(
  id: string,
  pts: THREE.Vector3[],
  normals: THREE.Vector3[],
  seed: number,
  radii?: number[],
): THREE.BufferGeometry {
  const s = TOPPING_STYLE[id];
  const rad = radii ?? pts.map(() => s.r);
  // 平均の法線を「上」とした平面に写す
  const n = new THREE.Vector3();
  for (const v of normals) n.add(v);
  if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
  n.normalize();
  const U = new THREE.Vector3(1, 0, 0);
  if (Math.abs(U.dot(n)) > 0.9) U.set(0, 0, 1);
  U.addScaledVector(n, -U.dot(n)).normalize();
  const V = new THREE.Vector3().crossVectors(n, U);
  const o = pts[0];
  const q = pts.map((p, i) => {
    const d = p.clone().sub(o);
    return [d.dot(U), d.dot(V), d.dot(n), Math.max(0.05, rad[i])] as const;
  });
  // 深さ：広がるほど少しずつ浅く（でも薄くなりすぎない）
  const H0 = s.r * s.flat * 2;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const [u, v, , r] of q) {
    minU = Math.min(minU, u - r * 1.2);
    maxU = Math.max(maxU, u + r * 1.2);
    minV = Math.min(minV, v - r * 1.2);
    maxV = Math.max(maxV, v + r * 1.2);
  }
  const cell = Math.max(0.06, Math.sqrt(((maxU - minU) * (maxV - minV)) / 2500));
  const nu = Math.ceil((maxU - minU) / cell);
  const nv = Math.ceil((maxV - minV) / cell);
  const pos: number[] = [];
  const live: boolean[] = [];
  const segN = Math.max(1, q.length - 1);
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = minU + i * cell;
      const v = minV + j * cell;
      // ふちのゆらぎ（型抜きっぽさを消す）
      const wob =
        1 +
        0.07 * Math.sin(u * 2.3 + seed) * Math.cos(v * 1.9 - seed) +
        0.04 * Math.sin(u * 5.1 - v * 4.3 + seed * 2);
      // いちばん「中」にいる線分（点どうしは半径を補間してつなぐ）
      let bestF = -Infinity;
      let hB = 0;
      let cu = 0;
      let cv = 0;
      let rB = 1;
      let dB = 0;
      for (let a = 0; a < segN; a++) {
        const A = q[a];
        const B = q[Math.min(q.length - 1, a + 1)];
        const du = B[0] - A[0];
        const dv = B[1] - A[1];
        const l2 = du * du + dv * dv;
        const t =
          l2 > 1e-9 ? Math.max(0, Math.min(1, ((u - A[0]) * du + (v - A[1]) * dv) / l2)) : 0;
        const px = A[0] + du * t;
        const py = A[1] + dv * t;
        const d = Math.hypot(u - px, v - py);
        const r = (A[3] + (B[3] - A[3]) * t) * wob;
        const f = 1 - (d / r) ** 2;
        if (f > bestF) {
          bestF = f;
          hB = A[2] + (B[2] - A[2]) * t;
          cu = px;
          cv = py;
          rB = r;
          dB = d;
        }
      }
      const H = H0 * Math.min(1, 0.45 + rB / (s.r * 2.2)) * Math.min(1, rB / (s.r * 0.8));
      const isLive = bestF > 0;
      live.push(isLive);
      const h = hB + (isLive ? H * Math.pow(bestF, 0.3) + H * 0.04 : -0.012);
      let pu = u;
      let pv = v;
      if (!isLive && dB > 1e-6) {
        pu = cu + ((u - cu) / dB) * rB;
        pv = cv + ((v - cv) / dB) * rB;
      }
      pos.push(
        o.x + U.x * pu + V.x * pv + n.x * h,
        o.y + U.y * pu + V.y * pv + n.y * h,
        o.z + U.z * pu + V.z * pv + n.z * h,
      );
    }
  }
  const idx: number[] = [];
  const W = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * W + i;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      if (!(live[a] || live[b] || live[c] || live[d])) continue;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

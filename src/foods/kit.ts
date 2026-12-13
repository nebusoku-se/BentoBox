// 食材づくりの共通の道具と型
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noriTexture, riceTexture } from '../textures';

// 単位はおおよそ cm。原点は物理ボディの中心と一致させる。

export type ColorTag = 'white' | 'brown' | 'yellow' | 'red' | 'green';
export type NutriTag = 'staple' | 'main' | 'veg';
type V3 = [number, number, number];

export type ShapeSpec =
  | { kind: 'box'; half: V3; pos?: V3; rot?: V3 }
  | { kind: 'sphere'; r: number; pos?: V3 }
  | { kind: 'cyl'; rt: number; rb: number; h: number; seg?: number; pos?: V3; rot?: V3 }
  | { kind: 'prism'; pts: [number, number][]; depth: number; pos?: V3; rot?: V3 };

export interface FoodDef {
  id: string;
  name: string;
  category: '主食' | '主菜' | '副菜' | 'アクセント' | 'ソース';
  nutri: Partial<Record<NutriTag, number>>;
  colors: Partial<Record<ColorTag, number>>;
  /** 見た目の量（色合いの重み） */
  amount: number;
  edible: boolean;
  mass: number;
  round?: boolean;
  /** 倒れない（縦軸まわりにしか回らない）。バランなど */
  upright?: boolean;
  /** 落下音の高さ */
  pitch: number;
  /** トレイ用の短い名前 */
  short?: string;
  shapes: () => ShapeSpec[];
  build: () => THREE.Object3D;
  /** 選べる見た目・大きさ（先頭がふだんの形）。選んでも同じ食材として数える */
  variants?: FoodVariant[];
  /** variants のうち、どれを選んだ形か（無ければ先頭） */
  variant?: number;
}

/** 食材の別の見た目・大きさ */
export interface FoodVariant {
  label: string;
  /** 大きさの倍率（見た目・当たり判定・重さ・色合いの量も合わせる） */
  scale?: number;
  /** 別の形のときの量の倍率（重さ・色合いの量・栄養）。scale では自動で合わせる */
  weight?: number;
  /** 別の形（無ければ元の形） */
  shapes?: () => ShapeSpec[];
  build?: () => THREE.Object3D;
}

/** よくある「ふつう／小さめ（大きめ）」の 2 択 */
export function sizes(label: '小さめ' | '大きめ', scale: number): FoodVariant[] {
  return [{ label: 'ふつう' }, { label, scale }];
}

// ---------- 小道具 ----------

const cache = new Map<string, unknown>();
export function memo<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

export function std(
  color: string,
  roughness: number,
  extra: THREE.MeshStandardMaterialParameters = {},
) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05, ...extra });
}

export function glossy(color: string, roughness: number, clearcoat = 0.8) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0,
    clearcoat,
    clearcoatRoughness: 0.15,
  });
}

export function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

function n3(x: number, y: number, z: number, s: number): number {
  return (
    Math.sin(x * 1.7 + s) * Math.sin(y * 1.9 + s * 1.3 + 1.1) * Math.sin(z * 2.1 + s * 0.7 + 2.3) +
    0.5 * Math.sin(x * 3.1 + y * 2.3 + s * 1.9) * Math.sin(z * 3.7 - y * 1.3 + s * 2.9) +
    0.25 * Math.sin(x * 6.3 - z * 5.1 + s) * Math.sin(y * 5.7 + x * 1.3 + s * 3.1)
  );
}

function hash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

/** 頂点を法線方向にでこぼこさせる（粘土・衣・米粒っぽさ） */
export function bumpify(
  src: THREE.BufferGeometry,
  amp: number,
  freq: number,
  jitter = 0,
  seed = 0,
): THREE.BufferGeometry {
  const g0 = src.clone();
  for (const k of Object.keys(g0.attributes)) if (k !== 'position') g0.deleteAttribute(k);
  const g = mergeVertices(g0, 1e-3);
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const d = amp * n3(x * freq, y * freq, z * freq, seed) + jitter * (hash(x, y, z) - 0.5) * 2;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  return g;
}

export function roundedPolyShape(pts: [number, number][], r: number): THREE.Shape {
  const s = new THREE.Shape();
  const n = pts.length;
  const toward = (a: [number, number], b: [number, number]): [number, number] => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    return [a[0] + (dx / l) * r, a[1] + (dy / l) * r];
  };
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n];
    const v = pts[i];
    const q = pts[(i + 1) % n];
    const a = toward(v, p);
    const b = toward(v, q);
    if (i === 0) s.moveTo(a[0], a[1]);
    else s.lineTo(a[0], a[1]);
    s.quadraticCurveTo(v[0], v[1], b[0], b[1]);
  }
  s.closePath();
  return s;
}

export function ellipsePts(rx: number, ry: number, n: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return pts;
}

/** 細かく分割した角丸ボックス（でこぼこさせる用） */
export function denseRoundedBox(w: number, h: number, d: number, r: number, step: number) {
  const g = new THREE.BoxGeometry(
    w,
    h,
    d,
    Math.ceil(w / step),
    Math.ceil(h / step),
    Math.ceil(d / step),
  );
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(
      THREE.MathUtils.clamp(v.x, -inner.x, inner.x),
      THREE.MathUtils.clamp(v.y, -inner.y, inner.y),
      THREE.MathUtils.clamp(v.z, -inner.z, inner.z),
    );
    v.sub(c).setLength(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function starShape(n: number, ro: number, ri: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? ro : ri;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

/** 凸凹させたジオメトリに継ぎ目の目立たない3軸投影 UV を張る */
export function boxUV(src: THREE.BufferGeometry, scale = 0.25): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src;
  const p = g.attributes.position;
  const uvs = new Float32Array(p.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const fn = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    fn.crossVectors(ab, ac);
    const ax = Math.abs(fn.x);
    const ay = Math.abs(fn.y);
    const az = Math.abs(fn.z);
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const x = p.getX(idx);
      const y = p.getY(idx);
      const z = p.getZ(idx);
      if (ay >= ax && ay >= az) {
        uvs[idx * 2] = x * scale + 0.5;
        uvs[idx * 2 + 1] = z * scale + 0.5;
      } else if (ax >= az) {
        uvs[idx * 2] = z * scale + 0.5;
        uvs[idx * 2 + 1] = y * scale + 0.5;
      } else {
        uvs[idx * 2] = x * scale + 0.5;
        uvs[idx * 2 + 1] = y * scale + 0.5;
      }
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

export const riceMat = () =>
  memo('m.rice', () => {
    const t = riceTexture();
    t.repeat.set(1.2, 1.2);
    return std('#ffffff', 0.5, {
      map: t,
      bumpMap: t,
      bumpScale: 0.9,
      vertexColors: true,
    });
  });

export const noriMat = (doubleSide = false) =>
  memo(doubleSide ? 'm.nori2' : 'm.nori', () => {
    const map = noriTexture();
    map.repeat.set(1.5, 1.5);
    return std('#ffffff', 0.5, {
      map,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  });

/** 上面にも頂点が並ぶ角丸の円柱（でこぼこさせても上がのっぺりしない） */
export function puckGeo(r: number, h: number, e = 0.25, seg = 52): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg / 2));
  // 極（頂点が集まる所）を横に向けて、上面にしわが出ないようにする
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const yy = Math.sign(y) * Math.pow(Math.abs(y), e);
    p.setXYZ(i, p.getX(i) * r, (yy * h) / 2, p.getZ(i) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** 白米に米粒っぽい淡い陰影と UV を付ける */
export function shadeRice(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = boxUV(src, 0.28);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const hi = new THREE.Color('#ffffff');
  const lo = new THREE.Color('#efe7d8');
  const c = new THREE.Color();
  const cols: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const grain = 0.5 + 0.5 * Math.sin(x * 7.2 + y * 5.8) * Math.cos(z * 7.5 - x * 4.1);
    const up = Math.max(0, n.getY(i)) * 0.25;
    c.copy(lo).lerp(hi, THREE.MathUtils.clamp(0.45 + grain * 0.35 + up, 0, 1));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

/** 米粒っぽいでこぼこ＋淡い陰影 */
export function riceify(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return shadeRice(bumpify(bumpify(g, 0.07, 2.4, 0.05, 1), 0.045, 6.5, 0.03, 4));
}

export const RX: [number, number, number] = [-Math.PI / 2, 0, 0];
export const RZ: [number, number, number] = [0, 0, Math.PI / 2];

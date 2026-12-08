import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { salmonTexture, spiralTexture } from './textures';
import { MORE_FOODS, RICE_VARIANTS } from './foods2';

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
  category: '主食' | '主菜' | '副菜' | 'アクセント';
  nutri: Partial<Record<NutriTag, number>>;
  colors: Partial<Record<ColorTag, number>>;
  /** 見た目の量（色合いの重み） */
  amount: number;
  edible: boolean;
  mass: number;
  round?: boolean;
  /** 落下音の高さ */
  pitch: number;
  /** トレイ用の短い名前 */
  short?: string;
  shapes: () => ShapeSpec[];
  build: () => THREE.Object3D;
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

function roundedPolyShape(pts: [number, number][], r: number): THREE.Shape {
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

// ---------- 物理 ----------

/** XY 平面の凸多角形を Z 方向に押し出した凸多面体 */
export function prism(pts: [number, number][], depth: number): CANNON.ConvexPolyhedron {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const p = area < 0 ? [...pts].reverse() : pts;
  const n = p.length;
  const h = depth / 2;
  const vertices = [
    ...p.map(([x, y]) => new CANNON.Vec3(x, y, h)),
    ...p.map(([x, y]) => new CANNON.Vec3(x, y, -h)),
  ];
  const faces: number[][] = [];
  faces.push(p.map((_, i) => i));
  faces.push(p.map((_, i) => 2 * n - 1 - i));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, n + i, n + j, j]);
  }
  return new CANNON.ConvexPolyhedron({ vertices, faces });
}

function addShapes(body: CANNON.Body, def: FoodDef, k: number): void {
  for (const s of def.shapes()) {
    let shape: CANNON.Shape;
    switch (s.kind) {
      case 'box':
        shape = new CANNON.Box(new CANNON.Vec3(s.half[0] * k, s.half[1] * k, s.half[2] * k));
        break;
      case 'sphere':
        shape = new CANNON.Sphere(s.r * k);
        break;
      case 'cyl':
        shape = new CANNON.Cylinder(s.rt * k, s.rb * k, s.h * k, s.seg ?? 10);
        break;
      case 'prism':
        shape = prism(
          s.pts.map(([x, y]) => [x * k, y * k]),
          s.depth * k,
        );
        break;
    }
    const pos = s.pos ? new CANNON.Vec3(s.pos[0] * k, s.pos[1] * k, s.pos[2] * k) : undefined;
    let q: CANNON.Quaternion | undefined;
    if ('rot' in s && s.rot) {
      q = new CANNON.Quaternion();
      q.setFromEuler(...s.rot);
    }
    body.addShape(shape, pos, q);
  }
}

/** 当たり判定の大きさを変える（押し込みで縮める・戻す） */
export function setBodyScale(body: CANNON.Body, def: FoodDef, k: number): void {
  while (body.shapes.length) body.removeShape(body.shapes[0]);
  addShapes(body, def, k);
  body.updateMassProperties();
}

export function makeBody(def: FoodDef, material: CANNON.Material): CANNON.Body {
  const body = new CANNON.Body({
    mass: def.mass,
    material,
    linearDamping: 0.08,
    angularDamping: def.round ? 0.3 : 0.55,
  });
  addShapes(body, def, 1);
  body.allowSleep = true;
  body.sleepSpeedLimit = 0.3;
  body.sleepTimeLimit = 0.5;
  return body;
}

// ---------- 個別の形 ----------

const ONI_TRI: [number, number][] = [
  [0, 2.5],
  [-2.7, -1.9],
  [2.7, -1.9],
];
const oniGeo = () =>
  memo('g.oni', () => {
    const geo = new THREE.ExtrudeGeometry(roundedPolyShape(ONI_TRI, 1.0), {
      depth: 1.8,
      bevelEnabled: true,
      bevelThickness: 0.4,
      bevelSize: 0.35,
      bevelSegments: 4,
      curveSegments: 10,
    });
    geo.translate(0, 0, -0.9);
    geo.computeBoundingBox();
    const cy = (geo.boundingBox!.min.y + geo.boundingBox!.max.y) / 2;
    geo.translate(0, -cy, 0);
    return { geo: bumpify(geo, 0.05, 3, 0.035, 2), cy, bottom: geo.boundingBox!.min.y - cy };
  });

function ebiGeo(): THREE.BufferGeometry {
  return memo('g.ebi', () => {
    const pts: THREE.Vector2[] = [];
    const N = 30;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const r = Math.pow(Math.sin(Math.PI * (0.02 + 0.96 * t)), 0.55) * (1 - 0.4 * t) * 1.0;
      pts.push(new THREE.Vector2(Math.max(r, 0.001), -3 + 6 * t));
    }
    let g: THREE.BufferGeometry = new THREE.LatheGeometry(pts, 28);
    g = bumpify(g, 0.1, 4.5, 0.06, 5);
    const R = 8;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const th = y / R;
      p.setXY(i, R - (R - x) * Math.cos(th), (R - x) * Math.sin(th));
    }
    g.rotateZ(-Math.PI / 2);
    g.rotateX(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
}

function lettuceGeo(): THREE.BufferGeometry {
  return memo('g.lettuce', () => {
    const rings = 14;
    const segs = 72;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const inner = new THREE.Color('#e2f4b4');
    const outer = new THREE.Color('#5fb236');
    const c = new THREE.Color();
    pos.push(0, 0.1, 0);
    c.copy(inner);
    col.push(c.r, c.g, c.b);
    for (let r = 1; r <= rings; r++) {
      const s = r / rings;
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const edge = 1 + 0.07 * Math.sin(a * 9) + 0.04 * Math.sin(a * 23);
        const x = Math.cos(a) * 3.0 * s * edge;
        const z = Math.sin(a) * 2.1 * s * edge;
        const y = 0.1 + 0.35 * Math.pow(s, 3) * Math.sin(a * 15) + 0.28 * s * s;
        pos.push(x, y, z);
        c.copy(inner).lerp(outer, Math.pow(s, 1.4));
        col.push(c.r, c.g, c.b);
      }
    }
    const at = (r: number, k: number) => (r === 0 ? 0 : 1 + (r - 1) * segs + (k % segs));
    for (let k = 0; k < segs; k++) idx.push(0, at(1, k + 1), at(1, k));
    for (let r = 1; r < rings; r++) {
      for (let k = 0; k < segs; k++) {
        const a = at(r, k);
        const b = at(r, k + 1);
        const cc = at(r + 1, k);
        const d = at(r + 1, k + 1);
        idx.push(a, b, d, a, d, cc);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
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

/** 紙のおかずカップ（コーンやきんぴらで使う） */
export function cupGeometry(): THREE.BufferGeometry {
  return memo('g.cup', () => {
    const c = new THREE.CylinderGeometry(1.75, 1.35, 1.7, 72, 1, true);
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + 0.035 * Math.cos(a * 24);
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    c.computeVertexNormals();
    const bottom = new THREE.CircleGeometry(1.36, 32);
    bottom.rotateX(Math.PI / 2);
    bottom.translate(0, -0.85, 0);
    return mergeGeometries([c.toNonIndexed(), bottom.toNonIndexed()]);
  });
}

export const riceMat = () => memo('m.rice', () => std('#fbf9f2', 0.62));

// ---------- 食材定義 ----------

const BASE_FOODS: FoodDef[] = [
  {
    id: 'rice',
    name: '白米（大）',
    short: '白米',
    category: '主食',
    nutri: { staple: 1.5 },
    colors: { white: 1 },
    amount: 1.6,
    edible: true,
    mass: 3,
    pitch: 0.7,
    shapes: () => [{ kind: 'box', half: [2.95, 1.45, 2.15] }],
    build: () => {
      const g = memo('g.rice', () =>
        bumpify(
          bumpify(denseRoundedBox(6, 3, 4.4, 0.8, 0.24), 0.07, 2.4, 0.05, 1),
          0.045,
          6.5,
          0.03,
          4,
        ),
      );
      return group(
        mesh(
          g,
          memo('m.rice', () => std('#fbf9f2', 0.62)),
        ),
      );
    },
  },
  {
    id: 'onigiri',
    name: 'おにぎり',
    category: '主食',
    nutri: { staple: 1.3 },
    colors: { white: 1 },
    amount: 1.4,
    edible: true,
    mass: 2.6,
    pitch: 0.75,
    shapes: () => {
      const { cy } = oniGeo();
      const c = (2.5 - 1.9 - 1.9) / 3;
      const pts = ONI_TRI.map(([x, y]) => [x * 0.9, c + (y - c) * 0.9 - cy] as [number, number]);
      return [{ kind: 'prism', pts, depth: 2.5 }];
    },
    build: () => {
      const { geo, bottom } = oniGeo();
      const rice = mesh(
        geo,
        memo('m.rice', () => std('#fbf9f2', 0.62)),
      );
      const noriGeo = memo('g.nori', () => new RoundedBoxGeometry(2.6, 1.9, 2.72, 2, 0.08));
      const nori = mesh(
        noriGeo,
        memo('m.nori', () => std('#1f2a22', 0.55)),
      );
      nori.position.y = bottom + 0.9;
      return group(rice, nori);
    },
  },
  {
    id: 'karaage',
    name: '唐揚げ',
    category: '主菜',
    nutri: { main: 0.6 },
    colors: { brown: 1 },
    amount: 0.6,
    edible: true,
    mass: 1,
    pitch: 1.0,
    shapes: () => [
      { kind: 'sphere', r: 1.05, pos: [-0.6, -0.05, 0.3] },
      { kind: 'sphere', r: 1.05, pos: [0.6, -0.05, 0.3] },
      { kind: 'sphere', r: 1.05, pos: [0, 0.05, -0.45] },
    ],
    build: () => {
      const g = memo('g.karaage', () => {
        const b = bumpify(new THREE.IcosahedronGeometry(1.5, 3), 0.26, 1.5, 0.06, 3);
        b.scale(1.15, 0.85, 1);
        return b;
      });
      return group(
        mesh(
          g,
          memo('m.karaage', () => std('#bd6d2c', 0.72)),
        ),
      );
    },
  },
  {
    id: 'hamburg',
    name: 'ハンバーグ',
    category: '主菜',
    nutri: { main: 1.1 },
    colors: { brown: 1 },
    amount: 1.1,
    edible: true,
    mass: 2,
    pitch: 0.8,
    shapes: () => [
      { kind: 'prism', pts: ellipsePts(2.5, 2.2, 12), depth: 1.45, rot: [-Math.PI / 2, 0, 0] },
    ],
    build: () => {
      const g = memo('g.hamburg', () => {
        const pts: THREE.Vector2[] = [];
        for (let i = 0; i <= 24; i++) {
          const t = -Math.PI / 2 + (i / 24) * Math.PI;
          pts.push(
            new THREE.Vector2(2.2 * Math.pow(Math.cos(t), 0.35) + 0.001, 0.68 * Math.sin(t)),
          );
        }
        const b = bumpify(new THREE.LatheGeometry(pts, 48), 0.07, 2.5, 0.03, 4);
        b.scale(1.15, 1, 1);
        return b;
      });
      const sg = memo('g.sauce', () => {
        const b = bumpify(
          new THREE.SphereGeometry(1.75, 40, 12, 0, Math.PI * 2, 0, 0.9),
          0.05,
          2,
          0,
          9,
        );
        b.scale(1.15, 0.3, 1);
        return b;
      });
      const sauce = mesh(
        sg,
        memo('m.sauce', () => glossy('#4e1c10', 0.2, 1)),
      );
      sauce.position.y = 0.38;
      return group(
        mesh(
          g,
          memo('m.hamburg', () => std('#7b4527', 0.7)),
        ),
        sauce,
      );
    },
  },
  {
    id: 'ebi',
    name: 'エビフライ',
    category: '主菜',
    nutri: { main: 0.8 },
    colors: { brown: 0.8, red: 0.2 },
    amount: 0.8,
    edible: true,
    mass: 1.3,
    pitch: 1.05,
    shapes: () => [{ kind: 'box', half: [3.3, 0.85, 0.95], pos: [0, 0, -0.3] }],
    build: () => {
      const body = mesh(
        ebiGeo(),
        memo('m.koromo', () => std('#e3a24a', 0.78)),
      );
      const tailGeo = memo('g.tail', () => {
        const s = new THREE.SphereGeometry(0.5, 16, 10);
        s.scale(1.4, 0.25, 0.7);
        s.translate(0.6, 0, 0);
        return s;
      });
      const tailMat = memo('m.tail', () => glossy('#ea5a34', 0.35, 0.5));
      const g = group(body);
      for (const side of [-1, 1]) {
        const t = mesh(tailGeo, tailMat);
        t.position.set(2.85, 0.1, -0.56);
        t.rotation.set(0, side * 0.45, 0.45);
        g.add(t);
      }
      return g;
    },
  },
  {
    id: 'salmon',
    name: '焼き鮭',
    category: '主菜',
    nutri: { main: 0.9 },
    colors: { brown: 0.4, red: 0.6 },
    amount: 0.9,
    edible: true,
    mass: 1.8,
    pitch: 0.85,
    shapes: () => [{ kind: 'box', half: [3.1, 0.8, 1.4] }],
    build: () => {
      const g = memo('g.salmon', () => {
        const shape = roundedPolyShape(
          [
            [-3, -1.15],
            [3, -0.95],
            [2.6, 1.15],
            [-2.8, 1.25],
          ],
          0.45,
        );
        const b = new THREE.ExtrudeGeometry(shape, {
          depth: 1.0,
          bevelEnabled: true,
          bevelThickness: 0.25,
          bevelSize: 0.2,
          bevelSegments: 3,
        });
        b.rotateX(-Math.PI / 2);
        b.center();
        return b;
      });
      const mat = memo('m.salmon', () => {
        const t = salmonTexture();
        t.repeat.set(0.18, 0.18);
        return std('#ffffff', 0.55, { map: t });
      });
      const skinGeo = memo('g.skin', () => new RoundedBoxGeometry(5.4, 1.2, 0.2, 2, 0.08));
      const skin = mesh(
        skinGeo,
        memo('m.skin', () => std('#77706c', 0.45, { metalness: 0.15 })),
      );
      skin.position.set(-0.1, 0, -1.38);
      return group(mesh(g, mat), skin);
    },
  },
  {
    id: 'meatball',
    name: 'ミートボール',
    category: '主菜',
    nutri: { main: 0.45 },
    colors: { brown: 1 },
    amount: 0.4,
    edible: true,
    mass: 0.6,
    round: true,
    pitch: 1.2,
    shapes: () => [{ kind: 'sphere', r: 1.15 }],
    build: () => {
      const g = memo('g.meatball', () =>
        bumpify(new THREE.SphereGeometry(1.15, 24, 16), 0.06, 3, 0.02, 6),
      );
      return group(
        mesh(
          g,
          memo('m.meatball', () => glossy('#6b3420', 0.35, 0.9)),
        ),
      );
    },
  },
  {
    id: 'tamago',
    name: '卵焼き',
    category: '副菜',
    nutri: { main: 0.5, veg: 0.3 },
    colors: { yellow: 1 },
    amount: 0.8,
    edible: true,
    mass: 1.4,
    pitch: 0.95,
    shapes: () => [{ kind: 'box', half: [1.3, 1.25, 1.7] }],
    build: () => {
      const g = memo('g.tamago', () => new RoundedBoxGeometry(2.6, 2.5, 3.4, 4, 0.55));
      const mats = memo('m.tamago', () => {
        const side = std('#ffffff', 0.45, { map: spiralTexture() });
        const plain = std('#f9d659', 0.45);
        return [plain, plain, plain, plain, side, side];
      });
      return group(mesh(g, mats));
    },
  },
  {
    id: 'tako',
    name: 'タコさんウインナー',
    short: 'タコさん',
    category: '主菜',
    nutri: { main: 0.5 },
    colors: { red: 1 },
    amount: 0.5,
    edible: true,
    mass: 0.8,
    pitch: 1.15,
    shapes: () => [{ kind: 'cyl', rt: 0.8, rb: 1.55, h: 2.95, seg: 8, pos: [0, 0.36, 0] }],
    build: () => {
      const g = memo('g.tako', () => {
        const parts: THREE.BufferGeometry[] = [];
        const body = new THREE.CapsuleGeometry(0.75, 1.1, 8, 20);
        body.translate(0, 0.55, 0);
        parts.push(body);
        for (let i = 0; i < 8; i++) {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.4, 0.05, 0),
            new THREE.Vector3(0.75, -0.55, 0),
            new THREE.Vector3(1.15, -0.88, 0),
            new THREE.Vector3(1.5, -0.75, 0),
          ]);
          const leg = new THREE.TubeGeometry(curve, 14, 0.22, 8, false);
          const tip = new THREE.SphereGeometry(0.22, 10, 8);
          tip.translate(1.5, -0.75, 0);
          for (const p of [leg, tip]) {
            p.rotateY((i / 8) * Math.PI * 2 + Math.PI / 8);
            parts.push(p);
          }
        }
        return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
      });
      const eyeGeo = memo('g.eye', () => new THREE.SphereGeometry(0.1, 10, 8));
      const eyeMat = memo('m.eye', () => std('#2a1a16', 0.3));
      const mouthGeo = memo('g.mouth', () => new THREE.TorusGeometry(0.12, 0.055, 8, 16));
      const grp = group(
        mesh(
          g,
          memo('m.tako', () => glossy('#e8553e', 0.4, 0.6)),
        ),
      );
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(eyeGeo, eyeMat);
        e.position.set(s * 0.28, 1.05, 0.69);
        grp.add(e);
      }
      const m = new THREE.Mesh(
        mouthGeo,
        memo('m.mouth', () => std('#a82a22', 0.4)),
      );
      m.position.set(0, 0.72, 0.74);
      grp.add(m);
      return grp;
    },
  },
  {
    id: 'broccoli',
    name: 'ブロッコリー',
    category: '副菜',
    nutri: { veg: 0.6 },
    colors: { green: 1 },
    amount: 0.6,
    edible: true,
    mass: 0.7,
    pitch: 1.1,
    shapes: () => [
      { kind: 'sphere', r: 1.2, pos: [0, 0.4, 0] },
      { kind: 'box', half: [0.38, 0.5, 0.38], pos: [0, -0.75, 0] },
    ],
    build: () => {
      const g = memo('g.floret', () => {
        const parts: THREE.BufferGeometry[] = [];
        const top = bumpify(new THREE.IcosahedronGeometry(0.7, 3), 0.1, 4.5, 0.03, 1);
        top.translate(0, 0.65, 0);
        parts.push(top);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const f = bumpify(new THREE.IcosahedronGeometry(0.58, 3), 0.09, 4.5, 0.03, i + 2);
          f.translate(Math.cos(a) * 0.72, 0.3, Math.sin(a) * 0.72);
          parts.push(f);
        }
        return mergeGeometries(parts);
      });
      const stemGeo = memo('g.stem', () => {
        const s = new THREE.CylinderGeometry(0.32, 0.45, 1.3, 14);
        s.translate(0, -0.55, 0);
        return s;
      });
      return group(
        mesh(
          g,
          memo('m.floret', () => std('#2f8a3a', 0.7)),
        ),
        mesh(
          stemGeo,
          memo('m.stem', () => std('#a8cc6b', 0.55)),
        ),
      );
    },
  },
  {
    id: 'tomato',
    name: 'プチトマト',
    category: '副菜',
    nutri: { veg: 0.4 },
    colors: { red: 1 },
    amount: 0.4,
    edible: true,
    mass: 0.5,
    round: true,
    pitch: 1.3,
    shapes: () => [{ kind: 'sphere', r: 1.08 }],
    build: () => {
      const g = memo('g.tomato', () => {
        const s = new THREE.SphereGeometry(1.15, 32, 24);
        s.scale(1, 0.88, 1);
        return s;
      });
      const calyxGeo = memo('g.calyx', () => {
        const s = new THREE.ExtrudeGeometry(starShape(5, 0.62, 0.16), {
          depth: 0.06,
          bevelEnabled: false,
        });
        s.rotateX(-Math.PI / 2);
        return s;
      });
      const stemGeo = memo('g.tstem', () => new THREE.CylinderGeometry(0.06, 0.08, 0.32, 8));
      const green = memo('m.calyx', () => std('#2e8b3e', 0.45));
      const calyx = mesh(calyxGeo, green);
      calyx.position.y = 0.96;
      const stem = mesh(stemGeo, green);
      stem.position.y = 1.15;
      return group(
        mesh(
          g,
          memo('m.tomato', () => glossy('#e3342b', 0.25, 1)),
        ),
        calyx,
        stem,
      );
    },
  },
  {
    id: 'lettuce',
    name: 'レタス',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { green: 1 },
    amount: 0.7,
    edible: true,
    mass: 0.4,
    pitch: 0.9,
    shapes: () => [{ kind: 'box', half: [2.9, 0.3, 2.0], pos: [0, 0.2, 0] }],
    build: () =>
      group(
        mesh(
          lettuceGeo(),
          memo('m.lettuce', () =>
            std('#ffffff', 0.5, { vertexColors: true, side: THREE.DoubleSide }),
          ),
        ),
      ),
  },
  {
    id: 'corn',
    name: 'コーンカップ',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { yellow: 1 },
    amount: 0.6,
    edible: true,
    mass: 1,
    pitch: 1.0,
    shapes: () => [{ kind: 'cyl', rt: 1.75, rb: 1.35, h: 1.8, seg: 10 }],
    build: () => {
      const cornGeo = memo('g.corn', () => {
        const parts: THREE.BufferGeometry[] = [];
        const fill = new THREE.CircleGeometry(1.68, 32);
        fill.rotateX(-Math.PI / 2);
        fill.translate(0, 0.55, 0);
        parts.push(fill.toNonIndexed());
        let seed = 1;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let r = 0; r < 1.45; r += 0.42) {
          const n = Math.max(1, Math.round((r * Math.PI * 2) / 0.42));
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + r;
            const s = new THREE.SphereGeometry(0.24, 8, 6);
            s.scale(1, 0.8, 0.85);
            s.translate(Math.cos(a) * r, 0.7 + rnd() * 0.15 - r * 0.05, Math.sin(a) * r);
            parts.push(s.toNonIndexed());
          }
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          cupGeometry(),
          memo('m.cup', () => std('#f6c6d2', 0.6, { side: THREE.DoubleSide })),
        ),
        mesh(
          cornGeo,
          memo('m.corn', () => glossy('#f5c518', 0.35, 0.5)),
        ),
      );
    },
  },
  {
    id: 'ume',
    name: '梅干し',
    category: 'アクセント',
    nutri: {},
    colors: { red: 1 },
    amount: 0.15,
    edible: true,
    mass: 0.2,
    round: true,
    pitch: 1.5,
    shapes: () => [{ kind: 'sphere', r: 0.72 }],
    build: () => {
      const g = memo('g.ume', () => {
        const s = bumpify(new THREE.SphereGeometry(0.8, 24, 16), 0.045, 5, 0.01, 7);
        s.scale(1, 0.85, 1);
        return s;
      });
      return group(
        mesh(
          g,
          memo('m.ume', () => glossy('#c0362f', 0.55, 0.4)),
        ),
      );
    },
  },
  {
    id: 'baran',
    name: 'バラン',
    category: 'アクセント',
    nutri: {},
    colors: { green: 0.5 },
    amount: 0.3,
    edible: false,
    mass: 0.3,
    pitch: 1.4,
    shapes: () => [
      { kind: 'box', half: [3, 1.5, 0.12] },
      { kind: 'box', half: [2.6, 0.12, 0.7], pos: [0, -1.38, 0] },
    ],
    build: () => {
      const g = memo('g.baran', () => {
        const s = new THREE.Shape();
        s.moveTo(-3, -1.5);
        s.lineTo(3, -1.5);
        const teeth = 8;
        for (let i = teeth; i >= 0; i--) {
          const x = -3 + (i / teeth) * 6;
          s.lineTo(x, i % 2 === 0 ? 1.5 : -0.1);
        }
        s.closePath();
        const e = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
        e.translate(0, 0, -0.04);
        return e;
      });
      return group(
        mesh(
          g,
          memo('m.baran', () => glossy('#1fae4b', 0.25, 1)),
        ),
      );
    },
  },
];

/** トレイに並ぶ順：ごはんの仲間は白米の後ろ、おかずは各カテゴリの後ろ */
export const FOODS: FoodDef[] = [
  ...BASE_FOODS.slice(0, 1),
  ...RICE_VARIANTS,
  ...BASE_FOODS.slice(1),
  ...MORE_FOODS,
];

export const FOOD_BY_ID = new Map(FOODS.map((f) => [f.id, f]));

/** ごはん類の id（コンボやお題の判定用） */
export const RICE_IDS = ['rice', 'rice_s', 'rice_round', 'rice_oval', 'onigiri', 'tawara'];

import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { prism } from './foods';
import { woodBandTexture } from './textures';

type Pt = [number, number];

export interface BoxDef {
  id: string;
  name: string;
  desc: string;
  depth: number;
  wall: number;
  /** 内側の輪郭（x, z）。inset だけ内側に縮めた形を返す。負の値で外側へ広げる */
  outline: (inset: number) => Pt[];
  material: () => THREE.Material;
  dividers?: { x: number; z: number; w: number; d: number }[];
  /** はじめにごはんを敷く所：左端から x1 まで、奥は z0 から手前まで（無ければ左半分） */
  rice?: { x1: number; z0?: number };
  /** フタが透明なプラスチック（つまみ無し） */
  clearLid?: boolean;
  /** タイトルの見本弁当：[食材 id, x, z, 横回転の段数]（ごはんは rice の場所に敷く） */
  sample: [string, number, number, number][];
}

const FLOOR = 0.6;
const BEVEL = 0.13;

function rrect(w: number, d: number, r: number, seg = 20): Pt[] {
  const pts: Pt[] = [];
  const hw = w / 2 - r;
  const hd = d / 2 - r;
  const corners: [number, number, number][] = [
    [hw, hd, 0],
    [-hw, hd, Math.PI / 2],
    [-hw, -hd, Math.PI],
    [hw, -hd, (Math.PI * 3) / 2],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return pts;
}

function ellipse(rx: number, rz: number, n = 64): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, Math.sin(a) * rz]);
  }
  return pts;
}

export const BOXES: BoxDef[] = [
  {
    id: 'pastel',
    name: '定番パステル長方形',
    desc: 'いちばん自由に詰められる、はじめての1箱に。',
    depth: 4.7,
    wall: 0.38,
    outline: (i) => rrect(16 - 2 * i, 11 - 2 * i, Math.max(2.1 - i, 0.2)),
    sample: [
      // 定番パステル長方形
      ['ume', -4.8, 0.0, 0],
      ['karaage', 2.2, -3.1, 1],
      ['karaage', 5.7, -2.9, 3],
      ['tamago', 2.0, 2.9, 2],
      ['broccoli', 5.3, 2.9, 0],
      ['tomato', 7.5, 0.2, 0],
      ['tako', 4.2, 0.1, 1],
    ],
    material: () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f3c2b0',
        roughness: 0.42,
        metalness: 0,
        clearcoat: 0.25,
        clearcoatRoughness: 0.3,
      }),
  },
  {
    id: 'wappa',
    name: '丸型わっぱ',
    desc: '木のぬくもり。角がないので丸い食材がころころ。',
    depth: 4.4,
    wall: 0.32,
    outline: (i) => ellipse(7.1 - i, 7.1 - i),
    sample: [
      ['ume', -3.5, 0.0, 0],
      ['karaage', 2.6, -3.3, 1],
      ['karaage', 4.8, -1.3, 3],
      ['tamago', 1.8, 1.5, 2],
      ['broccoli', 4.4, 2.0, 0],
      ['tomato', 2.2, 4.4, 0],
      ['tako', 0.9, -4.6, 1],
    ],
    material: () => {
      const t = woodBandTexture();
      t.repeat.set(0.12, 0.12);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0 });
    },
  },
  {
    id: 'shokado',
    name: '仕切り付き松花堂',
    desc: '4マスに分かれていて、きれいに詰めやすい。',
    depth: 4.5,
    wall: 0.42,
    outline: (i) => rrect(15.4 - 2 * i, 15.4 - 2 * i, Math.max(1.2 - i, 0.2)),
    sample: [
      // 左下：ごはん＋梅干し
      ['ume', -4.0, 4.0, 0],
      // 左上：焼き鮭＋卵焼き
      ['salmon', -4.2, -5.1, 0],
      ['tamago', -4.0, -2.0, 2],
      // 右上：唐揚げ2個＋ブロッコリー
      ['karaage', 2.6, -5.3, 1],
      ['karaage', 5.5, -4.6, 3],
      ['broccoli', 4.0, -2.0, 0],
      // 右下：タコさん＋プチトマト2個
      ['tako', 2.9, 4.0, 1],
      ['tomato', 5.7, 2.6, 0],
      ['tomato', 5.7, 5.3, 0],
    ],
    material: () =>
      new THREE.MeshPhysicalMaterial({
        color: '#a8322a',
        roughness: 0.3,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      }),
    dividers: [
      { x: 0, z: 0, w: 14.8, d: 0.35 },
      { x: 0, z: 0, w: 0.35, d: 14.8 },
    ],
    rice: { x1: 0, z0: 0 },
  },
  {
    id: 'alumi',
    name: '小判型アルミ',
    desc: 'レトロな細長い楕円。バランスよく並べるのは少し難しい。',
    depth: 4.3,
    wall: 0.22,
    outline: (i) => ellipse(9.4 - i, 5.5 - i),
    sample: [
      ['ume', -4.6, 0.0, 0],
      ['tamago', 1.3, -2.0, 2],
      ['karaage', 4.6, -2.0, 1],
      ['broccoli', 1.5, 2.0, 0],
      ['tako', 4.8, 1.8, 1],
      ['tomato', 7.5, 0.0, 0],
    ],
    material: () =>
      new THREE.MeshStandardMaterial({ color: '#e6e9ed', roughness: 0.32, metalness: 0.55 }),
  },
  {
    id: 'konbini',
    name: 'コンビニ弁当',
    desc: '黒いプラ容器。ごはんの横に、おかずの小部屋が3つ。',
    depth: 3.8,
    wall: 0.16,
    outline: (i) => rrect(19 - 2 * i, 13.5 - 2 * i, Math.max(0.9 - i, 0.15)),
    sample: [
      // 左：ごはん＋梅干し・たくあん
      ['ume', -5.2, 1.5, 0],
      ['takuan', -5.0, 4.0, 1],
      // 右奥：焼き鮭＋唐揚げ
      ['salmon', 1.9, -3.2, 0],
      ['karaage', 6.6, -3.0, 1],
      // 右手前の小部屋：卵焼き／ナポリタン
      ['tamago', 1.0, 3.6, 2],
      ['napolitan', 6.1, 3.6, 0],
    ],
    material: () =>
      new THREE.MeshPhysicalMaterial({
        color: '#1d1d20',
        roughness: 0.32,
        metalness: 0,
        clearcoat: 0.7,
        clearcoatRoughness: 0.2,
      }),
    // 左：ごはん（横 7.5cm）／右：奥に横長の主菜、手前に小さな副菜 2 つ
    dividers: [
      { x: -1.6, z: 0, w: 0.3, d: 13.3 },
      { x: 3.65, z: 0.6, w: 10.5, d: 0.3 },
      { x: 3.6, z: 3.65, w: 0.3, d: 6.1 },
    ],
    rice: { x1: -1.6 },
    clearLid: true,
  },
];

export interface Bento {
  def: BoxDef;
  group: THREE.Group;
  bodies: CANNON.Body[];
  dividerBodies: Set<CANNON.Body>;
  floorTop: number;
  rimY: number;
  /** 物理上の内壁 */
  inner: Pt[];
  /** 内壁を囲む長方形 */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  radius: number;
  contains: (x: number, z: number, margin?: number) => boolean;
}

function toShape(pts: Pt[]): THREE.Shape {
  // ExtrudeGeometry を rotateX(-90°) するので z は反転して渡す
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
}

export function pointInPoly(pts: Pt[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function buildBento(def: BoxDef, world: CANNON.World, boxMat: CANNON.Material): Bento {
  const group = new THREE.Group();
  const mat = def.material();
  const rimY = FLOOR + def.depth;

  // 側壁（外形 − 内形）
  const outer = def.outline(-def.wall);
  const wallShape = toShape(outer);
  wallShape.holes.push(new THREE.Path(toShape(def.outline(0)).getPoints().reverse()));
  const rawWallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: rimY - BEVEL * 2,
    bevelEnabled: true,
    bevelThickness: BEVEL,
    bevelSize: BEVEL,
    bevelSegments: 5,
    curveSegments: 20,
  });
  rawWallGeo.rotateX(-Math.PI / 2);
  rawWallGeo.translate(0, BEVEL, 0);
  const wallGeo = toCreasedNormals(rawWallGeo, Math.PI / 5);
  rawWallGeo.dispose();
  const wall = new THREE.Mesh(wallGeo, mat);
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);

  const floorGeo = new THREE.ExtrudeGeometry(toShape(def.outline(0)), {
    depth: FLOOR,
    bevelEnabled: false,
  });
  floorGeo.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, mat);
  floor.receiveShadow = true;
  group.add(floor);

  const bodies: CANNON.Body[] = [];
  const dividerBodies = new Set<CANNON.Body>();

  // 物理：床（外形の凸多面体）
  const floorBody = new CANNON.Body({ mass: 0, material: boxMat });
  floorBody.addShape(
    prism(
      outer.map(([x, z]) => [x, -z]),
      FLOOR,
    ),
    new CANNON.Vec3(0, FLOOR / 2, 0),
    new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0),
  );
  bodies.push(floorBody);

  // 物理：壁（内壁の各辺に薄い箱）
  const inner = def.outline(BEVEL);
  const wallBody = new CANNON.Body({ mass: 0, material: boxMat });
  const wt = def.wall + 0.7;
  for (let i = 0; i < inner.length; i++) {
    const [ax, az] = inner[i];
    const [bx, bz] = inner[(i + 1) % inner.length];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    let nx = dz / len;
    let nz = -dx / len;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const q = new CANNON.Quaternion().setFromAxisAngle(
      new CANNON.Vec3(0, 1, 0),
      Math.atan2(-dz, dx),
    );
    wallBody.addShape(
      new CANNON.Box(new CANNON.Vec3(len / 2 + 0.12, rimY / 2, wt / 2)),
      new CANNON.Vec3(mx + (nx * wt) / 2, rimY / 2, mz + (nz * wt) / 2),
      q,
    );
  }
  bodies.push(wallBody);

  // 仕切り
  for (const d of def.dividers ?? []) {
    const h = def.depth * 0.82;
    const g = new RoundedBoxGeometry(d.w, h, d.d, 2, 0.12);
    const m = new THREE.Mesh(g, mat);
    m.position.set(d.x, FLOOR + h / 2, d.z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    const b = new CANNON.Body({ mass: 0, material: boxMat });
    b.addShape(new CANNON.Box(new CANNON.Vec3(d.w / 2, h / 2, d.d / 2 + 0.05)));
    b.position.set(d.x, FLOOR + h / 2, d.z);
    bodies.push(b);
    dividerBodies.add(b);
  }

  for (const b of bodies) world.addBody(b);

  let radius = 0;
  for (const [x, z] of outer) radius = Math.max(radius, Math.hypot(x, z));
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [x, z] of inner) {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minZ = Math.min(bounds.minZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, z);
  }

  return {
    def,
    group,
    bodies,
    dividerBodies,
    floorTop: FLOOR,
    rimY,
    inner,
    bounds,
    radius,
    contains: (x, z, margin = 0) => pointInPoly(def.outline(BEVEL - margin), x, z),
  };
}

export function disposeBento(b: Bento, world: CANNON.World): void {
  for (const body of b.bodies) world.removeBody(body);
  b.group.removeFromParent();
  b.group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
    }
  });
}

/** フタ（底面が y=0） */
export function buildLid(def: BoxDef): THREE.Group {
  const g = new THREE.Group();
  // コンビニ弁当は透明なフタ（中身が透けて見える）
  const mat = def.clearLid
    ? new THREE.MeshPhysicalMaterial({
        color: '#f4f8fb',
        roughness: 0.08,
        metalness: 0,
        clearcoat: 1,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    : def.material();
  const rawGeo = new THREE.ExtrudeGeometry(toShape(def.outline(-def.wall - 0.12)), {
    depth: 0.5,
    bevelEnabled: true,
    bevelThickness: 0.3,
    bevelSize: 0.3,
    bevelSegments: 5,
    curveSegments: 20,
  });
  rawGeo.rotateX(-Math.PI / 2);
  rawGeo.translate(0, 0.3, 0);
  const geo = toCreasedNormals(rawGeo, Math.PI / 5);
  rawGeo.dispose();
  const lid = new THREE.Mesh(geo, mat);
  lid.castShadow = lid.receiveShadow = !def.clearLid;
  g.add(lid);
  if (def.clearLid) return g;
  const knob = new THREE.Mesh(
    new RoundedBoxGeometry(3.2, 0.5, 1.4, 2, 0.24),
    new THREE.MeshStandardMaterial({ color: '#fff7ef', roughness: 0.4, metalness: 0 }),
  );
  knob.position.y = 1.3;
  knob.castShadow = true;
  g.add(knob);
  return g;
}

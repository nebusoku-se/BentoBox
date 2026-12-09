// 敷き詰めるごはん：多角形の底面から、角の丸い板を作る
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { riceTexture } from '../textures';
import { memo, roundedPolyShape, std } from './kit';
import { prism } from './body';

/** 平面上の点（x, z） */
export type P2 = [number, number];

export function polyArea(p: P2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i];
    const [x2, z2] = p[(i + 1) % p.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

export function polyCentroid(p: P2[]): P2 {
  let cx = 0;
  let cz = 0;
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i];
    const [x2, z2] = p[(i + 1) % p.length];
    const k = x1 * z2 - x2 * z1;
    a += k;
    cx += (x1 + x2) * k;
    cz += (z1 + z2) * k;
  }
  if (Math.abs(a) < 1e-9) return p[0];
  return [cx / (3 * a), cz / (3 * a)];
}

/** 凸多角形を内側へ d だけ縮める（各辺を平行に動かして交点を取る） */
export function insetConvex(p: P2[], d: number): P2[] {
  const n = p.length;
  if (n < 3) return [];
  const s = Math.sign(polyArea(p)) || 1;
  const lines: { px: number; pz: number; dx: number; dz: number }[] = [];
  for (let i = 0; i < n; i++) {
    const [x1, z1] = p[i];
    const [x2, z2] = p[(i + 1) % n];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    // 反時計回りなら内向きの法線は (-dz, dx)
    const nx = (-dz / l) * s;
    const nz = (dx / l) * s;
    lines.push({ px: x1 + nx * d, pz: z1 + nz * d, dx, dz });
  }
  const out: P2[] = [];
  for (let i = 0; i < lines.length; i++) {
    const a = lines[(i + lines.length - 1) % lines.length];
    const b = lines[i];
    const den = a.dx * b.dz - a.dz * b.dx;
    if (Math.abs(den) < 1e-9) {
      out.push([b.px, b.pz]);
      continue;
    }
    const t = ((b.px - a.px) * b.dz - (b.pz - a.pz) * b.dx) / den;
    out.push([a.px + a.dx * t, a.pz + a.dz * t]);
  }
  return Math.sign(polyArea(out)) === s && Math.abs(polyArea(out)) > 0.05 ? out : [];
}

let riceMatCache: THREE.MeshStandardMaterial | null = null;
/** ごはんの板の材質（米粒模様） */
export function riceSlabMat(): THREE.MeshStandardMaterial {
  return (riceMatCache ??= memo('m.riceSlab', () => {
    const t = riceTexture();
    t.repeat.set(1 / 3, 1 / 3); // 模様 1 枚 = 3cm 角
    return std('#ffffff', 0.62, { map: t, bumpMap: t, bumpScale: 2 });
  }));
}

/**
 * 底面の多角形（重心を原点にした座標）と高さから、角が丸く上のふちに丸みのある板を作る。
 * 板の高さ方向の中心が原点。
 */
export function riceSlabGeometry(local: P2[], h: number): THREE.BufferGeometry {
  const bev = Math.min(0.32, h * 0.3);
  const core = insetConvex(local, bev + 0.02);
  const base = core.length >= 3 ? core : local;
  let minEdge = Infinity;
  for (let i = 0; i < base.length; i++) {
    const [x1, z1] = base[i];
    const [x2, z2] = base[(i + 1) % base.length];
    minEdge = Math.min(minEdge, Math.hypot(x2 - x1, z2 - z1));
  }
  const r = Math.max(0.02, Math.min(0.5, minEdge * 0.45));
  // Shape は (x, -z) で作り、rotateX(-90°) で元の (x, z) に戻す
  const shape = roundedPolyShape(
    base.map(([x, z]) => [x, -z]),
    r,
  );
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, h - bev * 2),
    bevelEnabled: true,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments: 3,
    curveSegments: 4,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bev - h / 2, 0);
  return g;
}

/** 敷いたごはんの当たり判定（動かない土台） */
export function riceSlabBody(
  local: P2[],
  h: number,
  pos: { x: number; y: number; z: number },
  material: CANNON.Material,
): CANNON.Body {
  const body = new CANNON.Body({ mass: 0, material });
  body.addShape(
    prism(
      local.map(([x, z]) => [x, -z]),
      h,
    ),
    undefined,
    new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0),
  );
  body.position.set(pos.x, pos.y, pos.z);
  return body;
}

/** トレイのアイコンなどに使う、標準サイズ（6 × 2.5 × 4.4cm）のごはん */
export function defaultRiceObject(): THREE.Group {
  const g = new THREE.Group();
  const geo = memo('g.riceSlabDefault', () =>
    riceSlabGeometry(
      [
        [-3, -2.2],
        [3, -2.2],
        [3, 2.2],
        [-3, 2.2],
      ],
      2.5,
    ),
  );
  const m = new THREE.Mesh(geo, riceSlabMat());
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return g;
}

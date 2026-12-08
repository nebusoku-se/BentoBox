// 食材の物理ボディ
import * as CANNON from 'cannon-es';
import type { FoodDef } from './kit';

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

export interface Scale3 {
  x: number;
  y: number;
  z: number;
}

const isRotX = (r?: [number, number, number]) =>
  !!r && Math.abs(r[0] + Math.PI / 2) < 1e-6 && r[1] === 0 && r[2] === 0;

/**
 * 形をボディの座標軸ごとに拡大して足す。
 * 軸ごとに変えられるのは「回転なしの箱・円柱」と「X 軸 -90° の押し出し」だけ。
 * それ以外は 3 軸の最小値でそろえて拡大する（押し込みでは 3 軸同じなので問題ない）
 */
function addShapes(body: CANNON.Body, def: FoodDef, k: Scale3): void {
  const u = Math.min(k.x, k.y, k.z);
  for (const s of def.shapes()) {
    let shape: CANNON.Shape;
    const rot = 'rot' in s ? s.rot : undefined;
    switch (s.kind) {
      case 'box':
        shape = rot
          ? new CANNON.Box(new CANNON.Vec3(s.half[0] * u, s.half[1] * u, s.half[2] * u))
          : new CANNON.Box(new CANNON.Vec3(s.half[0] * k.x, s.half[1] * k.y, s.half[2] * k.z));
        break;
      case 'sphere':
        shape = new CANNON.Sphere(s.r * u);
        break;
      case 'cyl': {
        const r = rot ? u : Math.min(k.x, k.z);
        shape = new CANNON.Cylinder(s.rt * r, s.rb * r, s.h * (rot ? u : k.y), s.seg ?? 10);
        break;
      }
      case 'prism':
        shape = isRotX(rot)
          ? prism(
              s.pts.map(([x, y]) => [x * k.x, y * k.z]),
              s.depth * k.y,
            )
          : prism(
              s.pts.map(([x, y]) => [x * u, y * u]),
              s.depth * u,
            );
        break;
    }
    const pos = s.pos ? new CANNON.Vec3(s.pos[0] * k.x, s.pos[1] * k.y, s.pos[2] * k.z) : undefined;
    let q: CANNON.Quaternion | undefined;
    if (rot) {
      q = new CANNON.Quaternion();
      q.setFromEuler(...rot);
    }
    body.addShape(shape, pos, q);
  }
}

/** 当たり判定の大きさを変える（押し込みで縮める・戻す、ごはんを箱に合わせて広げる） */
export function setBodyScale(body: CANNON.Body, def: FoodDef, k: number | Scale3): void {
  while (body.shapes.length) body.removeShape(body.shapes[0]);
  addShapes(body, def, typeof k === 'number' ? { x: k, y: k, z: k } : k);
  body.updateMassProperties();
}

export function makeBody(def: FoodDef, material: CANNON.Material): CANNON.Body {
  const body = new CANNON.Body({
    mass: def.mass,
    material,
    linearDamping: 0.08,
    angularDamping: def.round ? 0.3 : 0.55,
  });
  addShapes(body, def, { x: 1, y: 1, z: 1 });
  body.allowSleep = true;
  body.sleepSpeedLimit = 0.3;
  body.sleepTimeLimit = 0.5;
  return body;
}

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
  if (def.upright) body.angularFactor.set(0, 1, 0);
  body.allowSleep = true;
  body.sleepSpeedLimit = 0.3;
  body.sleepTimeLimit = 0.5;
  return body;
}

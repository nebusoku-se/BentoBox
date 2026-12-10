// 食材を、ソース・薬味の上に置いたとき：下じきになった所を食材の底の下まで押しつぶす。
// ソース・薬味は見た目だけで当たり判定がないので、そのままだと食材を突き抜けて見える。
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { DecoPart } from './deco';

/** 押しつぶした所を、食材の底からどれだけ下げるか */
const GAP = 0.02;

const ray = new CANNON.Ray();
const result = new CANNON.RaycastResult();
const v = new THREE.Vector3();
const inv = new THREE.Matrix4();

/** 食材の底の高さ（(x, z) の真下から当てる。無ければ null） */
function bottomAt(body: CANNON.Body, x: number, z: number, y0: number, y1: number): number | null {
  ray.from.set(x, y0, z);
  ray.to.set(x, y1, z);
  ray.mode = CANNON.Ray.CLOSEST;
  ray.skipBackfaces = true;
  ray.checkCollisionResponse = false;
  result.reset();
  ray.hasHit = false;
  ray.intersectBody(body, result);
  return result.hasHit ? result.hitPointWorld.y : null;
}

/** food の下にあるソース・薬味を押しつぶす。形が変わったら true */
export function pressUnder(body: CANNON.Body, food: THREE.Object3D, parts: DecoPart[]): boolean {
  food.updateMatrixWorld(true);
  const fb = new THREE.Box3().setFromObject(food);
  body.updateAABB();
  fb.union(
    new THREE.Box3(
      new THREE.Vector3(body.aabb.lowerBound.x, body.aabb.lowerBound.y, body.aabb.lowerBound.z),
      new THREE.Vector3(body.aabb.upperBound.x, body.aabb.upperBound.y, body.aabb.upperBound.z),
    ),
  );
  let changed = false;
  for (const { mesh } of parts) {
    // 食材そのものにかけたソースは、そのまま
    let o: THREE.Object3D | null = mesh.parent;
    while (o && o !== food) o = o.parent;
    if (o === food || !mesh.parent) continue;
    mesh.updateMatrixWorld(true);
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const mb = g.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    if (!mb.intersectsBox(fb)) continue;
    inv.copy(mesh.matrixWorld).invert();
    const pos = g.attributes.position as THREE.BufferAttribute;
    let hit = false;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.x < fb.min.x || v.x > fb.max.x || v.z < fb.min.z || v.z > fb.max.z) continue;
      if (v.y < fb.min.y - GAP) continue;
      const y = bottomAt(body, v.x, v.z, fb.min.y - 1, v.y + 0.5);
      if (y === null || v.y <= y - GAP) continue;
      v.y = y - GAP;
      v.applyMatrix4(inv);
      pos.setXYZ(i, v.x, v.y, v.z);
      hit = true;
    }
    if (hit) {
      pos.needsUpdate = true;
      g.computeBoundingBox();
      g.computeBoundingSphere();
      changed = true;
    }
  }
  return changed;
}

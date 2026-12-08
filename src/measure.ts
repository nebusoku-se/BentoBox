// 採点のための計測：食材が箱の中か・はみ出しか・こぼれたか、と詰まり具合
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from './config';
import type { Bento } from './boxes';
import type { FoodDef } from './foods';
import type { ItemState, ScoreInput } from './scoring';

interface PlacedLike {
  def: FoodDef;
  obj: THREE.Object3D;
  body: CANNON.Body;
}

export function measureBento(world: CANNON.World, b: Bento, placed: PlacedLike[]): ScoreInput {
  const ray = new CANNON.RaycastResult();
  const items = placed.map((p) => {
    const c = p.body.position;
    const bb = new THREE.Box3().setFromObject(p.obj);
    const inside = b.contains(c.x, c.z, 0.3) && c.y > b.floorTop - 0.3;
    const state: ItemState = !inside
      ? 'out'
      : bb.max.y > b.rimY + CONFIG.overflowMargin
        ? 'over'
        : 'in';
    return { def: p.def, state };
  });

  // 上から光線を落として、どの高さまで埋まっているかを格子状に調べる
  const bodies = new Set(placed.map((p) => p.body));
  const { minX, maxX, minZ, maxZ } = b.bounds;
  const depth = b.rimY - b.floorTop;
  let sum = 0;
  let n = 0;
  const st = CONFIG.fillStep;
  for (let x = minX + st / 2; x < maxX; x += st) {
    for (let z = minZ + st / 2; z < maxZ; z += st) {
      if (!b.contains(x, z, -0.3)) continue;
      const hit = world.raycastClosest(
        new CANNON.Vec3(x, b.rimY + 40, z),
        new CANNON.Vec3(x, b.floorTop - 0.2, z),
        { skipBackfaces: true },
        ray,
      );
      if (hit && b.dividerBodies.has(ray.body!)) continue;
      n++;
      if (hit && bodies.has(ray.body!)) {
        // 箱の深さの 55% まで埋まっていれば「ぎっしり」とみなす
        sum += THREE.MathUtils.clamp((ray.hitPointWorld.y - b.floorTop) / (depth * 0.55), 0, 1);
      }
    }
  }
  return { items, fill: n ? sum / n : 0 };
}

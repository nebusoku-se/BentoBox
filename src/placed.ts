// 箱に入っている食材 1 つ分（見た目と物理の組）
import type * as THREE from 'three';
import type * as CANNON from 'cannon-es';
import type { FoodDef } from './foods';

export interface Placed {
  def: FoodDef;
  obj: THREE.Object3D;
  body: CANNON.Body;
  lastSound: number;
  lastRoll: number;
  /** ほぼ静止している時間（細かい震えが続く食材を眠らせるため） */
  still: number;
  /** 前のフレームで眠っていたか（落ち着いた瞬間を知るため） */
  asleep: boolean;
}

/** 物理の当たりを持つ、置いた食材の記録を作る */
export function placedOf(def: FoodDef, obj: THREE.Object3D, body: CANNON.Body): Placed {
  return { def, obj, body, lastSound: -1, lastRoll: 0, still: 0, asleep: false };
}

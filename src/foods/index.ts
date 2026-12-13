// 食材の一覧。単位はおおよそ cm。
import * as THREE from 'three';
import type { FoodDef, ShapeSpec } from './kit';
import { STAPLE } from './staple';
import { OKAZU } from './okazu';
import { SIDE } from './side';
import { EXTRA } from './extra';
import { TOPPINGS } from './toppings';
import { CUPS } from './cups';
import { BENTOYA } from './bentoya/index';

export * from './kit';
export * from './body';
export * from './riceSlab';

/**
 * 大きさの調整（本物のお弁当のおかずと比べて小さすぎたもの）。
 * 見た目と当たり判定を同じ倍率で拡大し、重さは体積に合わせる。点数の重みはそのまま。
 */
const SIZE: Record<string, number> = {
  usagi: 1.05,
  ichigo: 1.35,
  shumai: 1.15,
  sausage: 1.3,
  egg: 1.3,
  ume: 0.88,
  meatball: 1.05,
  tawara: 1.2,
  broccoli: 1.15,
  ninjin: 1.1,
  karaage: 1.12,
  tomato: 0.95,
  hourenso: 1.3,
  potesara: 1.05,
  takuan: 1.05,
  edamame: 1.35,
  tako: 1.08,
};

function scaleShape(s: ShapeSpec, k: number): ShapeSpec {
  const pos = s.pos ? (s.pos.map((v) => v * k) as [number, number, number]) : undefined;
  switch (s.kind) {
    case 'box':
      return { ...s, half: s.half.map((v) => v * k) as [number, number, number], pos };
    case 'sphere':
      return { ...s, r: s.r * k, pos };
    case 'cyl':
      return { ...s, rt: s.rt * k, rb: s.rb * k, h: s.h * k, pos };
    case 'prism':
      return { ...s, pts: s.pts.map(([x, y]) => [x * k, y * k]), depth: s.depth * k, pos };
  }
}

/** 見た目と当たり判定を k 倍にした食材 */
function scaled(def: FoodDef, k: number): FoodDef {
  return {
    ...def,
    mass: def.mass * k ** 3,
    shapes: () => def.shapes().map((s) => scaleShape(s, k)),
    build: () => {
      // 外側の入れ物は位置・向きの同期に使うので、中身だけ拡大する
      const outer = new THREE.Group();
      const inner = def.build();
      inner.scale.multiplyScalar(k);
      outer.add(inner);
      return outer;
    },
  };
}

function sized(def: FoodDef): FoodDef {
  const k = SIZE[def.id];
  return k ? scaled(def, k) : def;
}

const RAW: FoodDef[] = [...STAPLE, ...OKAZU, ...SIDE, ...EXTRA, ...BENTOYA, ...CUPS, ...TOPPINGS];
const RAW_BY_ID = new Map(RAW.map((f) => [f.id, f]));

/** トレイに並ぶ順（タブの中ではこの順） */
export const FOODS: FoodDef[] = RAW.map(sized);

const variantCache = new Map<string, FoodDef>();
/**
 * 選んだ見た目・大きさの食材（i = 0 はふだんの形）。id はそのままなので、
 * 点数やコンボでは同じ食材として数える
 */
export function variantOf(def: FoodDef, i: number): FoodDef {
  const raw = RAW_BY_ID.get(def.id);
  const v = raw?.variants?.[i];
  if (!raw || !v || i === 0) return FOOD_BY_ID.get(def.id) ?? def;
  const key = `${def.id}:${i}`;
  let d = variantCache.get(key);
  if (!d) {
    d = sized({ ...raw, variant: i, shapes: v.shapes ?? raw.shapes, build: v.build ?? raw.build });
    if (v.scale) d = { ...scaled(d, v.scale), amount: d.amount * v.scale ** 2 };
    if (v.weight) {
      const w = v.weight;
      const nutri = Object.fromEntries(
        Object.entries(d.nutri).map(([k, n]) => [k, (n ?? 0) * w]),
      ) as FoodDef['nutri'];
      d = { ...d, mass: d.mass * w, amount: d.amount * w, nutri };
    }
    variantCache.set(key, d);
  }
  return d;
}

export const FOOD_BY_ID = new Map(FOODS.map((f) => [f.id, f]));

/** ごはん類の id（コンボの判定用） */
export const RICE_IDS = ['rice', 'onigiri', 'tawara'];

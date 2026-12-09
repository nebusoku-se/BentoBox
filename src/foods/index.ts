// 食材の一覧。単位はおおよそ cm。
import type { FoodDef } from './kit';
import { STAPLE } from './staple';
import { OKAZU } from './okazu';
import { SIDE } from './side';
import { EXTRA } from './extra';

export * from './kit';
export * from './body';
export * from './riceSlab';

/** トレイに並ぶ順（タブの中ではこの順） */
export const FOODS: FoodDef[] = [...STAPLE, ...OKAZU, ...SIDE, ...EXTRA];

export const FOOD_BY_ID = new Map(FOODS.map((f) => [f.id, f]));

/** ごはん類の id（コンボやお題の判定用） */
export const RICE_IDS = ['rice', 'onigiri', 'tawara'];

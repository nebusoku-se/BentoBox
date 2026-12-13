// お弁当屋さんの定番：のり弁・揚げ物・肉のおかずなど
import type { FoodDef } from '../kit';
import { FRIED } from './fried';
import { MEAT } from './meat';
import { SIDES } from './sides';

/** トレイに並ぶ順 */
const ORDER = [
  'nori',
  'fishfry',
  'chikuwaten',
  'yakiniku',
  'shogayaki',
  'tonkatsu',
  'menchi',
  'nanban',
  'teriyaki',
  'harumaki',
  'gyoza',
  'napolitan',
  'kamaboko',
  'cabbage',
  'satoimo',
  'ganmo',
  'benishoga',
  'shibazuke',
  'fukujin',
  'kombu',
];

const ALL = [...FRIED, ...MEAT, ...SIDES];
const BY_ID = new Map(ALL.map((f) => [f.id, f]));
/** 並び順の一覧に書き忘れた食材も消えないよう、最後に足す */
export const BENTOYA: FoodDef[] = [
  ...ORDER.map((id) => BY_ID.get(id)).filter((f): f is FoodDef => !!f),
  ...ALL.filter((f) => !ORDER.includes(f.id)),
];

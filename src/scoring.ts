import type { ColorTag, FoodDef, NutriTag } from './foods';

export type ItemState = 'in' | 'over' | 'out';

export interface ScoreInput {
  items: { def: FoodDef; state: ItemState }[];
  /** 弁当箱内の充填率 0..1 */
  fill: number;
}

export interface ScoreResult {
  nutrition: number;
  taste: number;
  color: number;
  packing: number;
  total: number;
  title: string;
  comment: string;
  combos: string[];
  fill: number;
  overflow: number;
  spilled: number;
  count: number;
  /** 箱に残った食材の数（id ごと） */
  counts: Map<string, number>;
  shares: Record<ColorTag, number>;
  nut: Record<NutriTag, number>;
}

export const COLORS: ColorTag[] = ['white', 'brown', 'yellow', 'red', 'green'];

const COMBOS: { name: string; need: string[][] }[] = [
  { name: '日の丸コンボ', need: [['rice', 'onigiri'], ['ume']] },
  { name: 'さっぱり揚げ物', need: [['karaage'], ['lettuce']] },
  { name: '和定食', need: [['rice', 'onigiri'], ['salmon']] },
  { name: 'ハンバーグ定食', need: [['rice'], ['hamburg']] },
  { name: '洋食屋さん', need: [['ebi'], ['lettuce', 'tomato']] },
  { name: '遠足の王道', need: [['onigiri'], ['karaage']] },
  { name: '運動会の三種の神器', need: [['tako'], ['karaage'], ['tamago']] },
  { name: 'イタリアン気分', need: [['meatball'], ['tomato']] },
  { name: '彩り野菜', need: [['broccoli'], ['corn', 'tomato']] },
];

/** 成立しているコンボ名 */
export function findCombos(counts: Map<string, number>): string[] {
  const has = (id: string) => (counts.get(id) ?? 0) > 0;
  return COMBOS.filter((c) => c.need.every((alts) => alts.some(has))).map((c) => c.name);
}

/** 食材リストの色の割合 */
export function colorShares(defs: FoodDef[]): Record<ColorTag, number> {
  const col: Record<ColorTag, number> = { white: 0, brown: 0, yellow: 0, red: 0, green: 0 };
  for (const d of defs)
    for (const c of Object.keys(d.colors) as ColorTag[]) col[c] += (d.colors[c] ?? 0) * d.amount;
  const t = COLORS.reduce((a, c) => a + col[c], 0);
  if (t > 0) for (const c of COLORS) col[c] /= t;
  return col;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function scoreBento(input: ScoreInput): ScoreResult {
  const kept = input.items.filter((i) => i.state !== 'out');
  const edible = kept.filter((i) => i.def.edible);
  const overflow = input.items.filter((i) => i.state === 'over').length;
  const spilled = input.items.filter((i) => i.state === 'out').length;
  const counts = new Map<string, number>();
  for (const i of kept) counts.set(i.def.id, (counts.get(i.def.id) ?? 0) + 1);

  // ① 栄養
  const nut: Record<NutriTag, number> = { staple: 0, main: 0, veg: 0 };
  for (const i of edible)
    for (const k of Object.keys(i.def.nutri) as NutriTag[]) nut[k] += i.def.nutri[k] ?? 0;
  const nt = nut.staple + nut.main + nut.veg;
  let nutrition = 0;
  if (nt > 0) {
    const share = { staple: nut.staple / nt, main: nut.main / nt, veg: nut.veg / nt };
    const dist =
      Math.abs(share.staple - 3 / 7) + Math.abs(share.main - 2 / 7) + Math.abs(share.veg - 2 / 7);
    nutrition = 25 * (1 - dist / 1.1);
    if (nut.veg === 0) nutrition -= 8;
    if (nut.staple === 0) nutrition -= 8;
    if (nut.main === 0) nutrition -= 5;
    nutrition *= Math.min(1, edible.length / 4);
  }
  nutrition = clamp(nutrition, 0, 25);

  // ② おいしさ
  const kinds = new Set(edible.map((i) => i.def.id)).size;
  const combos = findCombos(counts);
  let taste = Math.min(15, kinds * 2.5) + Math.min(10, combos.length * 3.5);
  if (edible.length >= 6) {
    let maxShare = 0;
    for (const [id, n] of counts)
      if (id !== 'baran') maxShare = Math.max(maxShare, n / edible.length);
    if (maxShare > 0.45) taste -= (maxShare - 0.45) * 26;
  }
  taste = clamp(taste, 0, 25);

  // ③ 色合い
  const shares = colorShares(kept.map((i) => i.def));
  let color = 0;
  if (kept.length > 0) {
    const present = COLORS.filter((c) => shares[c] >= 0.05).length;
    color = [0, 4, 9, 15, 20, 25][present];
    const maxShare = Math.max(...COLORS.map((c) => shares[c]));
    if (maxShare > 0.55) color -= (maxShare - 0.55) * 25;
  }
  color = clamp(color, 0, 25);

  // ④ 詰込み度
  const f = input.fill;
  let packing = f < 0.7 ? 25 * Math.pow(f / 0.7, 1.3) : f <= 0.92 ? 25 : 25 - (f - 0.92) * 40;
  packing -= Math.min(12, overflow * 3);
  packing -= Math.min(10, spilled * 2);
  packing = clamp(packing, 0, 25);

  const r = {
    nutrition: Math.round(nutrition),
    taste: Math.round(taste),
    color: Math.round(color),
    packing: Math.round(packing),
  };
  const total = r.nutrition + r.taste + r.color + r.packing;

  const [title, comment] = nameBento({
    total,
    r,
    shares,
    counts,
    edibleCount: edible.length,
    kinds,
    overflow,
    spilled,
    fill: f,
    combos,
    nut,
  });

  return {
    ...r,
    total,
    title,
    comment,
    combos,
    fill: f,
    overflow,
    spilled,
    count: input.items.length,
    counts,
    shares,
    nut,
  };
}

interface NameCtx {
  total: number;
  r: { nutrition: number; taste: number; color: number; packing: number };
  shares: Record<ColorTag, number>;
  counts: Map<string, number>;
  edibleCount: number;
  kinds: number;
  overflow: number;
  spilled: number;
  fill: number;
  combos: string[];
  nut: Record<NutriTag, number>;
}

const NAMES: Record<string, string> = {
  rice: '白米',
  onigiri: 'おにぎり',
  karaage: '唐揚げ',
  hamburg: 'ハンバーグ',
  ebi: 'エビフライ',
  salmon: '焼き鮭',
  meatball: 'ミートボール',
  tamago: '卵焼き',
  tako: 'タコさん',
  broccoli: 'ブロッコリー',
  tomato: 'プチトマト',
  lettuce: 'レタス',
  corn: 'コーン',
  ume: '梅干し',
  baran: 'バラン',
};

function nameBento(c: NameCtx): [string, string] {
  const n = (id: string) => c.counts.get(id) ?? 0;
  const nt = c.nut.staple + c.nut.main + c.nut.veg;
  const all = Math.min(c.r.nutrition, c.r.taste, c.r.color, c.r.packing);

  if (c.edibleCount === 0 && n('baran') > 0)
    return ['バランだけ弁当', '食べられるものが、ひとつもありません。'];
  if (c.edibleCount === 0) return ['からっぽ弁当', 'お弁当箱を持ってきただけ。'];
  if (c.spilled >= 3) return ['テーブルにも盛り付け弁当', 'お弁当箱の外まで料理があふれています。'];
  if (c.overflow >= 3) return ['フタが閉まらない山盛り弁当', '欲張りすぎてフタが浮いています。'];
  if (n('tomato') >= 10) return ['プチトマトの海', 'もはやトマト狩り。転がり落ちないように注意。'];
  if (c.kinds === 1 && c.edibleCount >= 3) {
    const id = [...c.counts.keys()].find((k) => k !== 'baran')!;
    return [`${NAMES[id]}だけ弁当`, '潔い。一点突破の構え。'];
  }
  if (c.shares.brown >= 0.85) return ['茶色い暴力弁当', 'わんぱくすぎる！野菜の存在を忘れている。'];
  if (all >= 20) return ['料亭も嫉妬する黄金比弁当', '見た目も栄養も完璧な芸術品！'];
  if (n('baran') >= 4) return ['バラン職人の弁当', '仕切りへのこだわりが、すごい。'];
  if (n('tako') >= 5) return ['タコさん大行進', '箱の中がにぎやかな水族館に。'];
  if (nt > 0 && c.nut.staple / nt >= 0.7) return ['炭水化物の要塞', 'お米の国からやってきた。'];
  if (c.shares.green >= 0.6) return ['草食系ヘルシー弁当', '体には良さそう。お腹は空きそう。'];
  if (c.fill < 0.35) return ['余白の美弁当', '余白の美学…と言い張りたい。'];
  if (c.combos.includes('日の丸コンボ') && c.kinds <= 2)
    return ['日の丸弁当', '質実剛健。昭和の香り。'];
  if (c.total >= 85) return ['お手本のような模範弁当', 'このままお料理の本に載せられそう。'];
  if (c.total >= 70) return ['ちゃんとしたお弁当', '毎朝これなら尊敬します。'];
  if (c.total >= 50) return ['がんばった手作り弁当', '愛情はしっかり詰まっています。'];
  return ['自由すぎる前衛弁当', '時代がまだ追いついていない。'];
}

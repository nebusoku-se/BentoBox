import { FOOD_BY_ID, RICE_IDS, type ColorTag, type FoodDef, type NutriTag } from './foods';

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
  /** 点が伸びなかった理由（項目ごとに一言） */
  tips: { cat: string; text: string }[];
}

const COLOR_NAMES: Record<ColorTag, string> = {
  white: '白',
  brown: '茶',
  yellow: '黄',
  red: '赤',
  green: '緑',
};

export const COLORS: ColorTag[] = ['white', 'brown', 'yellow', 'red', 'green'];

const COMBOS: { name: string; need: string[][] }[] = [
  { name: '日の丸コンボ', need: [RICE_IDS, ['ume']] },
  { name: 'さっぱり揚げ物', need: [['karaage'], ['lettuce']] },
  { name: '和定食', need: [RICE_IDS, ['salmon']] },
  { name: 'ハンバーグ定食', need: [['rice', 'rice_s', 'rice_round', 'rice_oval'], ['hamburg']] },
  { name: '洋食屋さん', need: [['ebi'], ['lettuce', 'tomato']] },
  { name: '遠足の王道', need: [['onigiri', 'tawara'], ['karaage']] },
  { name: '運動会の三種の神器', need: [['tako'], ['karaage'], ['tamago']] },
  { name: 'イタリアン気分', need: [['meatball'], ['tomato']] },
  { name: '彩り野菜', need: [['broccoli'], ['corn', 'tomato']] },
  { name: '居酒屋メニュー', need: [['edamame'], ['karaage', 'sausage']] },
  { name: 'おふくろの味', need: [['hourenso'], ['tamago', 'salmon']] },
  { name: 'イモづくし', need: [['korokke'], ['potesara']] },
  { name: '中華弁当', need: [RICE_IDS, ['shumai']] },
  { name: 'キャラ弁', need: [['usagi'], ['tako']] },
  { name: 'お花畑', need: [['ninjin'], ['broccoli', 'hourenso']] },
  { name: 'デザート付き', need: [['usagi', 'ichigo']] },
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

  // なぜその点数か
  const tips: { cat: string; text: string }[] = [];
  if (r.nutrition < 23 && nt > 0) {
    const sh = { staple: nut.staple / nt, main: nut.main / nt, veg: nut.veg / nt };
    let t: string;
    if (nut.veg === 0) t = '野菜がゼロ';
    else if (nut.staple === 0) t = 'ごはんがない';
    else if (nut.main === 0) t = 'メインのおかずがない';
    else if (edible.length < 4) t = '品数が少ない';
    else if (sh.staple > 3 / 7 + 0.12) t = 'ごはんが多め';
    else if (sh.main > 2 / 7 + 0.12) t = 'おかずが多め';
    else if (sh.veg < 2 / 7 - 0.1) t = '野菜が少なめ';
    else t = 'ごはん3：おかず2：野菜2 が理想';
    tips.push({ cat: '栄養', text: t });
  }
  if (r.taste < 23 && edible.length > 0) {
    let maxShare = 0;
    for (const [id, c] of counts)
      if (id !== 'baran') maxShare = Math.max(maxShare, c / edible.length);
    let t = '';
    if (edible.length >= 6 && maxShare > 0.45) t = '同じ食材ばかりで飽きる';
    else if (kinds < 6) t = `種類を増やそう（今 ${kinds} 種）`;
    else if (combos.length < 3) t = '相性のいい組み合わせ（コンボ）を探そう';
    tips.push({ cat: 'おいしさ', text: t || 'あと少し' });
  }
  if (r.color < 23 && kept.length > 0) {
    const missing = COLORS.filter((c) => shares[c] < 0.05);
    const top = COLORS.reduce((a, c) => (shares[c] > shares[a] ? c : a), COLORS[0]);
    const t = missing.length
      ? `足りない色：${missing.map((c) => COLOR_NAMES[c]).join('・')}`
      : `${COLOR_NAMES[top]}が多すぎ`;
    tips.push({ cat: '色合い', text: t });
  }
  if (r.packing < 23) {
    let t: string;
    if (spilled > 0) t = `箱の外にこぼれた（${spilled}個）`;
    else if (overflow > 0) t = `フチからはみ出し（${overflow}個）`;
    else if (f < 0.7) t = `すき間が多い（${Math.round(f * 100)}%）。「ぎゅっ」で詰めよう`;
    else t = '詰め込みすぎ';
    tips.push({ cat: '詰込み度', text: t });
  }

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
    tips,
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
  if (n('usagi') + n('ichigo') >= 5) return ['デザートが本体弁当', 'ごはんより先に食べたくなる。'];
  if (c.kinds === 1 && c.edibleCount >= 3) {
    const id = [...c.counts.keys()].find((k) => k !== 'baran')!;
    return [`${FOOD_BY_ID.get(id)?.name ?? id}だけ弁当`, '潔い。一点突破の構え。'];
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

/** 通り名図鑑（キー、表示名、未発見のときのヒント） */
export const BOOK: { key: string; hint: string }[] = [
  { key: '料亭も嫉妬する黄金比弁当', hint: '4項目すべて高得点' },
  { key: 'お手本のような模範弁当', hint: '総合85点以上' },
  { key: 'ちゃんとしたお弁当', hint: '総合70点以上' },
  { key: 'がんばった手作り弁当', hint: '総合50点以上' },
  { key: '自由すぎる前衛弁当', hint: '点数は気にしない' },
  { key: '茶色い暴力弁当', hint: 'ほぼ茶色' },
  { key: '草食系ヘルシー弁当', hint: 'ほぼ緑' },
  { key: '炭水化物の要塞', hint: 'ごはんだらけ' },
  { key: '日の丸弁当', hint: '白と赤だけ' },
  { key: 'プチトマトの海', hint: '赤くて丸いものを大量に' },
  { key: 'タコさん大行進', hint: 'タコさんをたくさん' },
  { key: 'デザートが本体弁当', hint: '甘いものだらけ' },
  { key: 'バラン職人の弁当', hint: '仕切りにこだわる' },
  { key: '〇〇だけ弁当', hint: '1種類だけで勝負' },
  { key: 'フタが閉まらない山盛り弁当', hint: '盛りすぎる' },
  { key: 'テーブルにも盛り付け弁当', hint: '箱の外にも' },
  { key: '余白の美弁当', hint: 'スカスカ' },
  { key: 'からっぽ弁当', hint: 'なにも入れない' },
  { key: 'バランだけ弁当', hint: '食べられるものがない' },
];

/** 通り名から図鑑のキーへ（「〇〇だけ弁当」はまとめる） */
export function bookKey(title: string): string {
  if (title !== 'バランだけ弁当' && title.endsWith('だけ弁当')) return '〇〇だけ弁当';
  return title;
}

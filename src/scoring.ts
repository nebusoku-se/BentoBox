import { FOOD_BY_ID, RICE_IDS, type ColorTag, type FoodDef, type NutriTag } from './foods';

export type ItemState = 'in' | 'over' | 'out';

export interface ScoreInput {
  items: { def: FoodDef; state: ItemState }[];
  /** 弁当箱内の充填率 0..1 */
  fill: number;
  /** 高さのそろい具合 0..1（省略時は 1） */
  evenness?: number;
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

export const COMBOS: { name: string; hint: string; need: string[][]; minDistinct?: number }[] = [
  { name: '日の丸コンボ', hint: 'ごはんと赤い定番', need: [RICE_IDS, ['ume']] },
  { name: 'さっぱり揚げ物', hint: '唐揚げに緑の葉を添える', need: [['karaage'], ['lettuce']] },
  { name: '和定食', hint: 'ごはんと焼き魚', need: [RICE_IDS, ['salmon']] },
  {
    name: 'ハンバーグ定食',
    hint: 'ごはんと洋食の王様',
    need: [['rice'], ['hamburg']],
  },
  { name: '洋食屋さん', hint: 'エビフライに野菜を添える', need: [['ebi'], ['lettuce', 'tomato']] },
  { name: '遠足の王道', hint: 'おにぎりと唐揚げ', need: [['onigiri', 'tawara'], ['karaage']] },
  {
    name: '運動会の三種の神器',
    hint: 'タコさん・唐揚げ・卵焼き',
    need: [['tako'], ['karaage'], ['tamago']],
  },
  { name: 'イタリアン気分', hint: 'ミートボールと赤い実', need: [['meatball'], ['tomato']] },
  {
    name: '彩り野菜',
    hint: 'ブロッコリーと赤い野菜',
    need: [['broccoli'], ['tomato', 'ninjin']],
  },
  {
    name: '居酒屋メニュー',
    hint: '枝豆とおつまみおかず',
    need: [['edamame'], ['karaage', 'sausage']],
  },
  {
    name: 'おふくろの味',
    hint: 'ほうれん草と定番おかず',
    need: [['hourenso'], ['tamago', 'salmon']],
  },
  { name: 'イモづくし', hint: 'じゃがいも系おかずを2種', need: [['korokke'], ['potesara']] },
  { name: '中華弁当', hint: 'ごはんと中華点心', need: [RICE_IDS, ['shumai']] },
  { name: 'キャラ弁', hint: 'うさぎとタコさん', need: [['usagi'], ['tako']] },
  { name: 'お花畑', hint: '花にんじんと緑の野菜', need: [['ninjin'], ['broccoli', 'hourenso']] },
  { name: 'デザート付き', hint: 'フルーツを入れる', need: [['usagi', 'ichigo']] },
  { name: 'カレーライス', hint: 'ごはんに、とろっと茶色いもの', need: [RICE_IDS, ['curry']] },
  { name: 'ソースコロッケ', hint: 'コロッケに黒いソース', need: [['korokke'], ['worcester']] },
  { name: 'おかかごはん', hint: 'ごはんに削り節', need: [RICE_IDS, ['katsuobushi']] },
  {
    name: 'ケチャップ洋食',
    hint: '洋食おかずに赤いソース',
    need: [['hamburg', 'ebi', 'sausage', 'meatball'], ['ketchup']],
  },
  {
    name: 'チーズ焼き風',
    hint: 'おかずに粉をパラパラ',
    need: [['hamburg', 'meatball', 'broccoli', 'potesara'], ['cheese']],
  },
  { name: 'ねぎだく', hint: '揚げ物に緑の薬味', need: [['karaage', 'korokke'], ['negi']] },
  {
    name: '磯の香り',
    hint: '海の香りの粉を散らす',
    need: [['aonori'], ['potesara', 'chikuwa', 'tamago', 'chikuwaten']],
  },
  // ---------- お弁当屋さんの定番 ----------
  {
    name: 'のり弁',
    hint: 'ごはんにのり、白身フライかちくわ天',
    need: [RICE_IDS, ['nori'], ['fishfry', 'chikuwaten']],
  },
  { name: '焼肉弁当', hint: 'ごはんに焼肉', need: [RICE_IDS, ['yakiniku']] },
  {
    name: 'しょうが焼き定食',
    hint: 'しょうが焼きにキャベツを添える',
    need: [['shogayaki'], ['cabbage']],
  },
  {
    name: 'とんかつ屋さん',
    hint: 'カツに千切りキャベツ',
    need: [['tonkatsu', 'menchi'], ['cabbage']],
  },
  {
    name: 'タルタル南蛮',
    hint: '揚げ物にタルタル',
    need: [['nanban', 'fishfry', 'ebi', 'karaage'], ['tartar']],
  },
  { name: '照り焼きチキン', hint: 'ごはんと照り焼き', need: [RICE_IDS, ['teriyaki']] },
  {
    name: '点心セット',
    hint: '中華点心を 2 種類以上',
    need: [['shumai', 'gyoza', 'harumaki']],
    minDistinct: 2,
  },
  {
    name: 'おしょうゆ添え',
    hint: '点心にしょうゆ入れ',
    need: [['shoyu'], ['gyoza', 'shumai', 'harumaki']],
  },
  {
    name: 'ふりかけごはん',
    hint: 'ごはんにふりかけ',
    need: [RICE_IDS, ['furikake', 'gomashio', 'shake', 'soboro']],
  },
  { name: 'ごはんのお供', hint: 'ごはんと漬物・佃煮', need: [RICE_IDS, ['shibazuke', 'kombu']] },
  { name: '本格カレー', hint: 'カレーに赤い漬物', need: [['curry'], ['fukujin']] },
  {
    name: 'おめでた紅白',
    hint: 'かまぼこと赤いもの',
    need: [['kamaboko'], ['ume', 'benishoga']],
  },
  { name: '喫茶店の味', hint: 'ナポリタンに粉チーズ', need: [['napolitan'], ['cheese']] },
  {
    name: 'カップ盛り',
    hint: 'アルミカップにおかず',
    need: [
      ['alucup', 'alucup_red', 'alucup_green', 'alucup_yellow', 'alucup_sq'],
      ['napolitan', 'potesara'],
    ],
  },
  {
    name: 'お子様ランチ',
    hint: '旗を立てた洋食',
    need: [['pick_flag'], ['hamburg', 'ebi', 'napolitan']],
  },
  { name: 'おばんざい', hint: '煮物を 2 種', need: [['satoimo'], ['ganmo']] },
];

/** 成立しているコンボ名 */
export function findCombos(counts: Map<string, number>): string[] {
  const has = (id: string) => (counts.get(id) ?? 0) > 0;
  return COMBOS.filter((c) => {
    if (c.minDistinct) {
      const ids = new Set(c.need.flat());
      let hit = 0;
      for (const id of ids) if (has(id)) hit++;
      return hit >= c.minDistinct;
    }
    return c.need.every((alts) => alts.some(has));
  }).map((c) => c.name);
}

/** 現在の食材から、あと1品で成立するコンボのヒントを探す */
function suggestComboHint(counts: Map<string, number>): string {
  const has = (id: string) => (counts.get(id) ?? 0) > 0;
  const label = (alts: string[]) => {
    if (alts === RICE_IDS || alts[0] === 'rice') return 'ごはん';
    return FOOD_BY_ID.get(alts[0])?.name ?? alts[0];
  };
  // 既に1つ持っていて、あと1つ足りないコンボを優先
  for (const c of COMBOS) {
    if (c.minDistinct) continue;
    const missing = c.need.filter((alts) => !alts.some(has));
    const matched = c.need.filter((alts) => alts.some(has));
    if (missing.length === 1 && matched.length >= 1) {
      return `「${label(matched[0])}」に「${label(missing[0])}」を足すとコンボ！`;
    }
  }
  return '「唐揚げ」と「レタス」など相性のいい組み合わせを探そう';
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

/** 色合いスコア（0..25）。5色そろえるだけでなく、差し色のバランスも見る */
export function calcColorScore(shares: Record<ColorTag, number>, count: number): number {
  if (count <= 0) return 0;
  const present = COLORS.filter((c) => shares[c] >= 0.05).length;
  // 5色そろってもベースは 21 点。残りの 4 点は配色バランスで決まる
  let color = [0, 4, 9, 14, 18, 21][present];
  const maxShare = Math.max(...COLORS.map((c) => shares[c]));
  const vivid = shares.red + shares.yellow + shares.green;
  if (present >= 4) {
    // 1色に偏りすぎず、赤・黄・緑の差し色がしっかり映えていれば加点
    const evenBonus = clamp((0.52 - maxShare) / 0.14, 0, 1) * 2;
    const vividBonus = clamp((vivid - 0.14) / 0.18, 0, 1) * 2;
    color += evenBonus + vividBonus;
  }
  if (maxShare > 0.52) color -= (maxShare - 0.52) * 28;
  return clamp(color, 0, 25);
}

const FRIED_IDS = new Set([
  'karaage',
  'ebi',
  'korokke',
  'fishfry',
  'chikuwaten',
  'tonkatsu',
  'menchi',
  'nanban',
  'harumaki',
]);
const WA_MAIN = new Set([
  'salmon',
  'teriyaki',
  'shogayaki',
  'fishfry',
  'chikuwaten',
  'satoimo',
  'ganmo',
  'karaage',
  'tonkatsu',
  'nanban',
  'yakiniku',
]);
const YO_MAIN = new Set([
  'hamburg',
  'ebi',
  'napolitan',
  'curry',
  'meatball',
  'korokke',
  'menchi',
  'sausage',
  'tako',
]);
const CHU_MAIN = new Set(['shumai', 'gyoza', 'harumaki']);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function scoreBento(input: ScoreInput): ScoreResult {
  const kept = input.items.filter((i) => i.state !== 'out');
  const edible = kept.filter((i) => i.def.edible);
  const solids = edible.filter((i) => i.def.category !== 'ソース');
  const sauces = edible.filter((i) => i.def.category === 'ソース');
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
  // 揚げ物ばかり：揚げ物が 3 種類以上か、ごはん以外の半分以上が揚げ物（唐揚げ 3 個の唐揚げ弁当は対象外）
  const fried = solids.filter((i) => FRIED_IDS.has(i.def.id));
  const friedCount = fried.length;
  const friedKinds = new Set(fried.map((i) => i.def.id)).size;
  const nonRice = solids.filter((i) => !RICE_IDS.includes(i.def.id)).length;
  const heavyFried =
    friedKinds >= 3 || (friedCount >= 4 && friedCount / Math.max(1, nonRice) >= 0.5);
  if (nt > 0) {
    const share = { staple: nut.staple / nt, main: nut.main / nt, veg: nut.veg / nt };
    const dist =
      Math.abs(share.staple - 3 / 7) + Math.abs(share.main - 2 / 7) + Math.abs(share.veg - 2 / 7);
    nutrition = 25 * (1 - dist / 0.88);
    if (nut.veg === 0) nutrition -= 8;
    if (nut.staple === 0) nutrition -= 8;
    if (nut.main === 0) nutrition -= 5;
    if (heavyFried) nutrition -= Math.min(5, (friedCount - 2) * 1.5);
    nutrition *= Math.min(1, solids.length / 4);
  }
  nutrition = clamp(nutrition, 0, 25);

  // ② おいしさ（品数は 5〜8 種がベスト。闇鍋・ソースかけすぎは減点、まとまりは加点）
  const solidKinds = new Set(solids.map((i) => i.def.id)).size;
  // 詰めすぎの判定は、ごはん・漬物などの添え物を除いたおかずの種類で見る（幕の内は品数が多くて当然）
  const dishKinds = new Set(
    solids
      .filter((i) => !RICE_IDS.includes(i.def.id) && i.def.category !== 'アクセント')
      .map((i) => i.def.id),
  ).size;
  const sauceKinds = new Set(sauces.map((i) => i.def.id)).size;
  const combos = findCombos(counts);
  const kindsScore = Math.min(12, solidKinds * 2.4);
  const comboScore = Math.min(10, combos.length * 3);

  // ジャンルのまとまり（和・洋・中の主菜が3系統すべて混ざると味がケンカする）
  const hasWa = solids.some((i) => WA_MAIN.has(i.def.id));
  const hasYo = solids.some((i) => YO_MAIN.has(i.def.id));
  const hasChu = solids.some((i) => CHU_MAIN.has(i.def.id));
  const genres = Number(hasWa) + Number(hasYo) + Number(hasChu);
  let harmony = 0;
  if (genres === 1 && solidKinds >= 4) harmony = 3;
  else if (genres === 2 && solidKinds >= 4) harmony = 1.5;
  else if (genres >= 3) harmony = -3;

  let taste = kindsScore + comboScore + harmony;
  // 種類を詰め込みすぎると味がごちゃごちゃ
  const cluttered = dishKinds >= 10;
  if (cluttered) taste -= Math.min(9, (dishKinds - 9) * 2.2);
  // ソース・薬味をかけすぎると味が渋滞
  const sauceOverload = sauceKinds >= 4;
  if (sauceOverload) taste -= Math.min(8, (sauceKinds - 3) * 2.5);
  // 同じ食材ばかり
  let repeatShare = 0;
  if (solids.length >= 6) {
    for (const [id, n] of counts) {
      const def = FOOD_BY_ID.get(id);
      if (def && def.edible && def.category !== 'ソース') {
        repeatShare = Math.max(repeatShare, n / solids.length);
      }
    }
    if (repeatShare > 0.45) taste -= (repeatShare - 0.45) * 26;
  }
  taste = clamp(taste, 0, 25);

  // ③ 色合い
  const shares = colorShares(kept.map((i) => i.def));
  const color = calcColorScore(shares, kept.length);

  // ④ 詰込み度（充填率＋高さのそろい具合）
  const f = input.fill;
  const evenness = input.evenness ?? 1;
  let packing = f < 0.76 ? 25 * Math.pow(f / 0.76, 1.35) : f <= 0.92 ? 25 : 25 - (f - 0.92) * 45;
  const unevenPenalty = solids.length >= 4 && evenness < 0.7 ? (0.7 - evenness) * 6 : 0;
  packing -= unevenPenalty;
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
    else if (nut.main === 0) t = 'おかずがない';
    else if (solids.length < 4) t = '品数が少ない';
    else if (heavyFried) t = '揚げ物ばかりで少し重たいかも';
    else if (sh.staple > 3 / 7 + 0.1) t = 'ごはんが多め';
    else if (sh.main > 2 / 7 + 0.1) t = 'おかずが多め';
    else if (sh.veg < 2 / 7 - 0.08) t = '野菜が少なめ';
    else t = 'ごはん3：おかず2：野菜2 が理想';
    tips.push({ cat: '栄養', text: t });
  }
  if (r.taste < 23 && edible.length > 0) {
    let t: string;
    if (sauceOverload) t = `かけるものが多すぎて味が渋滞（${sauceKinds}種）`;
    else if (cluttered) t = `おかずが多すぎてごちゃごちゃ（${dishKinds}種）`;
    else if (genres >= 3) t = '和・洋・中が混ざりすぎ。系統をそろえると◎';
    else if (solids.length >= 6 && repeatShare > 0.45) t = '同じ食材ばかりで飽きるかも';
    else if (solidKinds < 5) t = `おかずの種類をもう少し増やそう（今 ${solidKinds} 種）`;
    else if (combos.length < 3 || genres === 0) t = suggestComboHint(counts);
    else t = '和・洋・中のまとまりを意識するとさらに◎';
    tips.push({ cat: 'おいしさ', text: t });
  }
  if (r.color < 23 && kept.length > 0) {
    const missing = COLORS.filter((c) => shares[c] < 0.05);
    const top = COLORS.reduce((a, c) => (shares[c] > shares[a] ? c : a), COLORS[0]);
    const vivid = shares.red + shares.yellow + shares.green;
    const t = missing.length
      ? `足りない色：${missing.map((c) => COLOR_NAMES[c]).join('・')}`
      : shares[top] > 0.45
        ? `${COLOR_NAMES[top]}が多め`
        : vivid < 0.25
          ? '赤・黄・緑の差し色をもう少し足そう'
          : '5色のバランスをあと少し整えよう';
    tips.push({ cat: '色合い', text: t });
  }
  if (r.packing < 23) {
    let t: string;
    if (spilled > 0) t = `箱の外にこぼれた（${spilled}個）`;
    else if (overflow > 0) t = `フチからはみ出し（${overflow}個）`;
    else if (f < 0.76)
      t = `すき間が多い（埋まっているのは箱の${Math.round(f * 100)}%）。もう少し詰めよう`;
    else if (unevenPenalty >= 1.5) t = '高さがデコボコ。向きや高さをそろえよう';
    else t = '盛りすぎで少し窮屈そう';
    tips.push({ cat: '詰込み度', text: t });
  }

  const [title, comment] = nameBento({
    total,
    r,
    shares,
    counts,
    edibleCount: solids.length,
    kinds: solidKinds,
    dishKinds,
    sauceKinds,
    friedCount,
    genres,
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
  dishKinds: number;
  sauceKinds: number;
  friedCount: number;
  genres: number;
  overflow: number;
  spilled: number;
  fill: number;
  combos: string[];
  nut: Record<NutriTag, number>;
}

function pick(list: string[]): string {
  return list[Math.floor(Math.random() * list.length)];
}

function nameBento(c: NameCtx): [string, string] {
  const n = (id: string) => c.counts.get(id) ?? 0;
  const nt = c.nut.staple + c.nut.main + c.nut.veg;
  const all = Math.min(c.r.nutrition, c.r.taste, c.r.color, c.r.packing);

  if (c.edibleCount === 0 && n('baran') > 0)
    return [
      'バランだけ弁当',
      pick([
        '食べられるものが、ひとつもありません。',
        '仕切りだけは完璧。あとはおかずを入れるだけ。',
      ]),
    ];
  if (c.edibleCount === 0)
    return [
      'からっぽ弁当',
      pick(['お弁当箱を持ってきただけ。', 'これから詰めるんですよね…？', '潔いほどの虚無。']),
    ];
  if (c.spilled >= 3)
    return [
      'テーブルにも盛り付け弁当',
      pick(['お弁当箱の外まで料理があふれています。', 'テーブルごと食べるスタイル。豪快すぎる。']),
    ];
  if (c.overflow >= 3)
    return [
      'フタが閉まらない山盛り弁当',
      pick(['欲張りすぎてフタが浮いています。', 'フタは飾り。あふれる愛情が止まらない。']),
    ];
  if (n('tomato') >= 10)
    return [
      'プチトマトの海',
      pick([
        'もはやトマト狩り。転がり落ちないように注意。',
        '真っ赤な宝石箱。リコピンだけは満点です。',
      ]),
    ];
  if (n('usagi') + n('ichigo') >= 5)
    return [
      'デザートが本体弁当',
      pick(['ごはんより先に食べたくなる。', 'これはお弁当というよりフルーツ盛り合わせ。']),
    ];
  if (c.kinds === 1 && c.edibleCount >= 3) {
    const id = [...c.counts.keys()].find((k) => k !== 'baran')!;
    return [
      `${FOOD_BY_ID.get(id)?.name ?? id}だけ弁当`,
      pick(['潔い。一点突破の構え。', '好きなものだけ食べる、大人の特権。']),
    ];
  }
  if (c.sauceKinds >= 4)
    return [
      'ソース大渋滞弁当',
      pick([
        '味が何重にも渋滞中。口の中が大パニック。',
        'かけるものが主役。おかずの味が迷子です。',
      ]),
    ];
  if (c.dishKinds >= 11 || (c.dishKinds >= 9 && c.genres >= 3))
    return [
      '欲張り闇鍋弁当',
      pick(['あれもこれも詰めすぎ！テーマが迷子です。', '和洋中ぜんぶ入りのカオスなひと箱。']),
    ];
  if (c.friedCount >= 5)
    return [
      '揚げ物パラダイス弁当',
      pick(['サクサク天国！胃もたれ覚悟のわんぱく仕様。', 'カロリーは気にするな。茶色は正義だ。']),
    ];
  if (c.shares.brown >= 0.85)
    return [
      '茶色い暴力弁当',
      pick(['わんぱくすぎる！野菜の存在を忘れている。', '茶色はおいしいの法則を信じ抜いた結果。']),
    ];
  if (all >= 22 && c.total >= 92)
    return [
      '料亭も嫉妬する黄金比弁当',
      pick([
        '見た目も栄養も完璧な芸術品！',
        'フタを開けた瞬間、拍手が起きるレベル。',
        '文句のつけようがない、伝説のひと箱。',
      ]),
    ];
  if (n('baran') >= 4)
    return [
      'バラン職人の弁当',
      pick(['仕切りへのこだわりが、すごい。', '区画整理の才能が開花しています。']),
    ];
  if (n('tako') >= 5)
    return [
      'タコさん大行進',
      pick(['箱の中がにぎやかな水族館に。', '赤い足がいっぱい。楽しそうなひと箱。']),
    ];
  // ごはんと梅干しだけ：炭水化物の要塞より先に見る（そうしないと出ない）
  if (c.combos.includes('日の丸コンボ') && c.kinds <= 2)
    return ['日の丸弁当', pick(['質実剛健。昭和の香り。', 'シンプル・イズ・ベストの極み。'])];
  if (nt > 0 && c.nut.staple / nt >= 0.7)
    return [
      '炭水化物の要塞',
      pick(['お米の国からやってきた。', '午後の眠気と引き換えに得る圧倒的満腹感。']),
    ];
  if (c.shares.green >= 0.6)
    return [
      '草食系ヘルシー弁当',
      pick(['体には良さそう。お腹は空きそう。', '森のような爽やかさ。健康診断も安心。']),
    ];
  if (c.fill < 0.35)
    return [
      '余白の美弁当',
      pick(['余白の美学…と言い張りたい。', '持ち運ぶと中で大移動が起きそう。']),
    ];
  if (c.total >= 85)
    return [
      'お手本のような模範弁当',
      pick(['このままお料理の本に載せられそう。', 'バランス抜群！誰に見せても誇れるお弁当。']),
    ];
  if (c.total >= 70)
    return [
      'ちゃんとしたお弁当',
      pick(['毎朝これなら尊敬します。', 'お昼が楽しみになる、ちょうどいいひと箱。']),
    ];
  if (c.total >= 50)
    return [
      'がんばった手作り弁当',
      pick(['愛情はしっかり詰まっています。', 'ちょっと個性的だけど、そこがまたいい。']),
    ];
  return [
    '自由すぎる前衛弁当',
    pick(['時代がまだ追いついていない。', '既成概念を打ち破るアート作品。']),
  ];
}

/** 通り名図鑑（キー、表示名、未発見のときのヒント） */
export const BOOK: { key: string; hint: string }[] = [
  { key: '料亭も嫉妬する黄金比弁当', hint: '4項目すべて高得点' },
  { key: 'お手本のような模範弁当', hint: '総合85点以上' },
  { key: 'ちゃんとしたお弁当', hint: '総合70点以上' },
  { key: 'がんばった手作り弁当', hint: '総合50点以上' },
  { key: '自由すぎる前衛弁当', hint: '点数は気にしない' },
  { key: '茶色い暴力弁当', hint: 'ほぼ茶色' },
  { key: '揚げ物パラダイス弁当', hint: '揚げ物をたっぷり' },
  { key: '欲張り闇鍋弁当', hint: 'いろんなおかずを詰めすぎ' },
  { key: 'ソース大渋滞弁当', hint: 'かけるものを何種類も' },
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

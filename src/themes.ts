import { colorShares, COLORS, type ScoreResult } from './scoring';
import { RICE_IDS, type FoodDef } from './foods';

export interface Theme {
  id: string;
  name: string;
  /** 詰めている間に見せるヒント */
  hint: string;
  judge: (r: ScoreResult) => boolean;
  /** 詰めている間のリアルタイム進捗 */
  progress: (defs: FoodDef[], overflow: number) => { done: boolean; text: string };
}

const n = (r: ScoreResult, id: string) => r.counts.get(id) ?? 0;
const nutShare = (r: ScoreResult, k: 'staple' | 'main' | 'veg') => {
  const t = r.nut.staple + r.nut.main + r.nut.veg;
  return t > 0 ? r.nut[k] / t : 0;
};

function countMap(defs: FoodDef[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of defs) m.set(d.id, (m.get(d.id) ?? 0) + 1);
  return m;
}

function quickColorScore(defs: FoodDef[]): number {
  if (!defs.length) return 0;
  const shares = colorShares(defs);
  const present = COLORS.filter((c) => shares[c] >= 0.05).length;
  let score = [0, 4, 9, 15, 20, 25][present];
  const maxShare = Math.max(...COLORS.map((c) => shares[c]));
  if (maxShare > 0.55) score -= (maxShare - 0.55) * 25;
  return Math.round(Math.min(25, Math.max(0, score)));
}

function quickNutShares(defs: FoodDef[]) {
  const nut = { staple: 0, main: 0, veg: 0 };
  for (const d of defs) {
    if (!d.edible) continue;
    nut.staple += d.nutri.staple ?? 0;
    nut.main += d.nutri.main ?? 0;
    nut.veg += d.nutri.veg ?? 0;
  }
  const t = nut.staple + nut.main + nut.veg;
  return t > 0
    ? { staple: nut.staple / t, main: nut.main / t, veg: nut.veg / t }
    : { staple: 0, main: 0, veg: 0 };
}

export const THEMES: Theme[] = [
  {
    id: 'undokai',
    name: '運動会のお弁当',
    hint: 'タコさん・唐揚げ・おにぎり（俵でもOK）は必須！',
    judge: (r) =>
      n(r, 'tako') >= 2 && n(r, 'karaage') >= 2 && n(r, 'onigiri') + n(r, 'tawara') >= 1,
    progress: (defs) => {
      const m = countMap(defs);
      const t = m.get('tako') ?? 0;
      const k = m.get('karaage') ?? 0;
      const o = (m.get('onigiri') ?? 0) + (m.get('tawara') ?? 0);
      const done = t >= 2 && k >= 2 && o >= 1;
      return {
        done,
        text: done
          ? '条件クリア！このまま完成OK'
          : `タコさん ${t}/2・唐揚げ ${k}/2・おにぎり ${o}/1`,
      };
    },
  },
  {
    id: 'brown',
    name: 'とにかく茶色く',
    hint: '茶色を8割以上に。野菜は忘れていい',
    judge: (r) => r.shares.brown >= 0.8 && r.count >= 6,
    progress: (defs) => {
      const pct = Math.round(colorShares(defs).brown * 100);
      const done = pct >= 80 && defs.length >= 6;
      return {
        done,
        text: done ? '条件クリア！茶色い正義！' : `茶色 ${pct}%/80%（${defs.length}/6個）`,
      };
    },
  },
  {
    id: 'irodori',
    name: '彩り美人弁当',
    hint: '色合い 22点以上をめざそう',
    judge: (r) => r.color >= 22,
    progress: (defs) => {
      const pts = quickColorScore(defs);
      const done = pts >= 22;
      return { done, text: done ? `色合い ${pts}点！条件クリア` : `今の色合い目安：${pts}/22点` };
    },
  },
  {
    id: 'diet',
    name: 'ダイエット中のあの人へ',
    hint: '野菜を半分以上、ごはんは控えめに',
    judge: (r) => nutShare(r, 'veg') >= 0.5 && nutShare(r, 'staple') <= 0.25 && r.count >= 5,
    progress: (defs) => {
      const sh = quickNutShares(defs);
      const v = Math.round(sh.veg * 100);
      const s = Math.round(sh.staple * 100);
      const done = sh.veg >= 0.5 && sh.staple <= 0.25 && defs.length >= 5;
      return {
        done,
        text: done ? '条件クリア！ヘルシー！' : `野菜 ${v}%/50%・ごはん ${s}%/25%以下`,
      };
    },
  },
  {
    id: 'hinomaru',
    name: '日の丸リスペクト',
    hint: 'ごはんと梅干しだけで勝負',
    judge: (r) =>
      n(r, 'ume') >= 1 &&
      RICE_IDS.some((id) => n(r, id) >= 1) &&
      [...r.counts.keys()].every((id) => [...RICE_IDS, 'ume', 'baran'].includes(id)),
    progress: (defs) => {
      const m = countMap(defs);
      const hasRice = RICE_IDS.some((id) => (m.get(id) ?? 0) >= 1);
      const hasUme = (m.get('ume') ?? 0) >= 1;
      const other = [...m.keys()].some((id) => ![...RICE_IDS, 'ume', 'baran'].includes(id));
      const done = hasRice && hasUme && !other;
      if (other) return { done: false, text: 'ごはんと梅干し以外が入っているよ' };
      return {
        done,
        text: done
          ? '条件クリア！これぞ日の丸'
          : `ごはん ${hasRice ? '○' : '×'}・梅干し ${hasUme ? '○' : '×'}`,
      };
    },
  },
  {
    id: 'yama',
    name: 'フタが閉まらない山盛り',
    hint: 'フタが浮くくらい盛ってみよう',
    judge: (r) => r.overflow >= 3,
    progress: (_defs, overflow) => {
      const done = overflow >= 3;
      return { done, text: done ? '条件クリア！フタが浮くよ！' : `はみ出し ${overflow}/3個` };
    },
  },
  {
    id: 'gisshiri',
    name: 'ぎっしり職人',
    hint: '詰込み度 23点以上。すき間を埋めよう',
    judge: (r) => r.packing >= 23,
    progress: () => ({ done: false, text: 'つまんで置き直して、すき間を埋めよう' }),
  },
  {
    id: 'tomato',
    name: 'プチトマト祭り',
    hint: 'プチトマトを8個以上',
    judge: (r) => n(r, 'tomato') >= 8,
    progress: (defs) => {
      const t = defs.filter((d) => d.id === 'tomato').length;
      const done = t >= 8;
      return { done, text: done ? `プチトマト ${t}個！条件クリア` : `プチトマト ${t}/8個` };
    },
  },
  {
    id: 'yoshoku',
    name: '洋食屋さんのお弁当',
    hint: 'ハンバーグ・エビフライ・レタスをそろえる',
    judge: (r) => n(r, 'hamburg') >= 1 && n(r, 'ebi') >= 1 && n(r, 'lettuce') >= 1,
    progress: (defs) => {
      const m = countMap(defs);
      const h = (m.get('hamburg') ?? 0) >= 1;
      const e = (m.get('ebi') ?? 0) >= 1;
      const l = (m.get('lettuce') ?? 0) >= 1;
      const done = h && e && l;
      return {
        done,
        text: done
          ? '条件クリア！洋食セット完成'
          : `ハンバーグ ${h ? '○' : '×'}・エビフライ ${e ? '○' : '×'}・レタス ${l ? '○' : '×'}`,
      };
    },
  },
  {
    id: 'kanpeki',
    name: '80点の壁',
    hint: '総合80点以上をめざそう',
    judge: (r) => r.total >= 80,
    progress: () => ({ done: false, text: '4項目をバランスよく（80点以上）' }),
  },
];

/** 日付ごとに全員同じお題になる（日本時間） */
export function todaysTheme(date = new Date()): Theme {
  const jst = new Date(date.getTime() + 9 * 3600 * 1000);
  const day = Math.floor(jst.getTime() / 86400000);
  const i = (((day * 7 + 3) % THEMES.length) + THEMES.length) % THEMES.length;
  return THEMES[i];
}

export function todayLabel(date = new Date()): string {
  const jst = new Date(date.getTime() + 9 * 3600 * 1000);
  return `${jst.getUTCMonth() + 1}/${jst.getUTCDate()}`;
}

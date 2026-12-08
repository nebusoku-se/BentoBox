import type { ScoreResult } from './scoring';
import { RICE_IDS } from './foods';

export interface Theme {
  id: string;
  name: string;
  /** 詰めている間に見せるヒント */
  hint: string;
  judge: (r: ScoreResult) => boolean;
}

const n = (r: ScoreResult, id: string) => r.counts.get(id) ?? 0;
const nutShare = (r: ScoreResult, k: 'staple' | 'main' | 'veg') => {
  const t = r.nut.staple + r.nut.main + r.nut.veg;
  return t > 0 ? r.nut[k] / t : 0;
};

export const THEMES: Theme[] = [
  {
    id: 'undokai',
    name: '運動会のお弁当',
    hint: 'タコさん・唐揚げ・おにぎり（俵でもOK）は必須！',
    judge: (r) =>
      n(r, 'tako') >= 2 && n(r, 'karaage') >= 2 && n(r, 'onigiri') + n(r, 'tawara') >= 1,
  },
  {
    id: 'brown',
    name: 'とにかく茶色く',
    hint: '茶色を8割以上に。野菜は忘れていい',
    judge: (r) => r.shares.brown >= 0.8 && r.count >= 6,
  },
  {
    id: 'irodori',
    name: '彩り美人弁当',
    hint: '色合い 22点以上をめざそう',
    judge: (r) => r.color >= 22,
  },
  {
    id: 'diet',
    name: 'ダイエット中のあの人へ',
    hint: '野菜を半分以上、主食は控えめに',
    judge: (r) => nutShare(r, 'veg') >= 0.5 && nutShare(r, 'staple') <= 0.25 && r.count >= 5,
  },
  {
    id: 'hinomaru',
    name: '日の丸リスペクト',
    hint: '白米と梅干しだけで勝負',
    judge: (r) =>
      n(r, 'ume') >= 1 &&
      RICE_IDS.some((id) => n(r, id) >= 1) &&
      [...r.counts.keys()].every((id) => [...RICE_IDS, 'ume', 'baran'].includes(id)),
  },
  {
    id: 'yama',
    name: 'フタが閉まらない山盛り',
    hint: 'フタが浮くくらい盛ってみよう',
    judge: (r) => r.overflow >= 3,
  },
  {
    id: 'gisshiri',
    name: 'ぎっしり職人',
    hint: '詰込み度 23点以上。ぎゅっと押し込もう',
    judge: (r) => r.packing >= 23,
  },
  {
    id: 'tomato',
    name: 'プチトマト祭り',
    hint: 'プチトマトを8個以上',
    judge: (r) => n(r, 'tomato') >= 8,
  },
  {
    id: 'yoshoku',
    name: '洋食屋さんのお弁当',
    hint: 'ハンバーグ・エビフライ・レタスをそろえる',
    judge: (r) => n(r, 'hamburg') >= 1 && n(r, 'ebi') >= 1 && n(r, 'lettuce') >= 1,
  },
  {
    id: 'kanpeki',
    name: '80点の壁',
    hint: '総合80点以上をめざそう',
    judge: (r) => r.total >= 80,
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

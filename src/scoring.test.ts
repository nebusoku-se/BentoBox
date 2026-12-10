// 採点のテスト：典型的なお弁当の点数と、通り名・コンボ・助言が狙いどおりに出るか
import { describe, expect, test } from 'vitest';
import { FOOD_BY_ID, type FoodDef } from './foods';
import { BOOK, bookKey, findCombos, scoreBento, type ItemState, type ScoreResult } from './scoring';

/** 敷いたごはん（k = 標準 6 × 2.5 × 4.4cm の何倍の量か。ゲームの最初の量はおよそ 2） */
function rice(k: number): FoodDef {
  const d = FOOD_BY_ID.get('rice')!;
  return { ...d, nutri: { staple: 1.5 * k }, amount: 1.6 * k };
}

function food(id: string): FoodDef {
  const d = FOOD_BY_ID.get(id);
  if (!d) throw new Error(`unknown food: ${id}`);
  return d;
}

interface Opt {
  /** ごはんの量（0 でごはんなし） */
  rice?: number;
  fill?: number;
  evenness?: number;
  /** はみ出した数・こぼれた数（その分だけ食材の状態を変える） */
  over?: number;
  out?: number;
}

/** 'karaage*3 tomato' のような書き方で中身を並べて採点する */
function score(spec: string, o: Opt = {}): ScoreResult {
  const defs: FoodDef[] = (o.rice ?? 2) > 0 ? [rice(o.rice ?? 2)] : [];
  for (const part of spec.split(/\s+/).filter(Boolean)) {
    const [id, n] = part.split('*');
    for (let i = 0; i < Number(n ?? 1); i++) defs.push(food(id));
  }
  const items = defs.map((def, i) => {
    let state: ItemState = 'in';
    if (i >= defs.length - (o.out ?? 0)) state = 'out';
    else if (i >= defs.length - (o.out ?? 0) - (o.over ?? 0)) state = 'over';
    return { def, state };
  });
  return scoreBento({ items, fill: o.fill ?? 0.85, evenness: o.evenness ?? 0.85 });
}

const tipOf = (r: ScoreResult, cat: string) => r.tips.find((t) => t.cat === cat)?.text ?? '';

describe('典型的なお弁当（詰め方が上手なら高得点）', () => {
  const cases: [string, string][] = [
    ['唐揚げ弁当', 'karaage*3 lettuce tamago tomato broccoli ume'],
    ['幕の内', 'ume salmon tamago kamaboko satoimo ninjin hourenso takuan'],
    ['ハンバーグ弁当', 'hamburg ebi broccoli tomato potesara napolitan tamago'],
    ['お子様ランチ', 'hamburg tako ebi tomato broccoli usagi potesara tamago'],
    ['中華弁当', 'shumai*2 gyoza harumaki broccoli tomato tamago edamame'],
    ['焼肉弁当', 'yakiniku lettuce tamago tomato broccoli edamame'],
    ['鮭弁', 'salmon tamago hourenso ninjin tomato ume takuan'],
    ['照り焼き弁当', 'teriyaki tamago broccoli tomato ninjin edamame'],
  ];
  test.each(cases)('%s は 85 点以上', (_, spec) => {
    expect(score(spec).total).toBeGreaterThanOrEqual(85);
  });

  test('ごはんの量を変えても大崩れしない（ふつうの量の 0.7〜1.3 倍で 80 点以上）', () => {
    for (const [, spec] of cases) {
      for (const k of [1.4, 2, 2.6])
        expect(score(spec, { rice: k }).total).toBeGreaterThanOrEqual(80);
    }
  });

  test('野菜のないのり弁は栄養で大きく減点', () => {
    const r = score('nori fishfry chikuwaten kombu takuan');
    expect(r.nutrition).toBeLessThan(10);
    expect(tipOf(r, '栄養')).toBe('野菜がゼロ');
  });

  test('すき間だらけだと詰込み度が下がる', () => {
    const spec = 'karaage*3 lettuce tamago tomato broccoli ume';
    expect(score(spec, { fill: 0.4 }).packing).toBeLessThan(score(spec, { fill: 0.85 }).packing);
    expect(tipOf(score(spec, { fill: 0.4 }), '詰込み度')).toContain('すき間が多い');
  });
});

describe('減点のしくみ', () => {
  test('唐揚げ 3 個の唐揚げ弁当は「揚げ物ばかり」にならない', () => {
    expect(tipOf(score('karaage*3 lettuce tamago tomato broccoli ume'), '栄養')).not.toContain(
      '揚げ物',
    );
  });

  test('揚げ物を 3 種類以上入れると「揚げ物ばかり」', () => {
    const r = score('karaage tonkatsu ebi korokke tomato broccoli', { rice: 2 });
    expect(tipOf(r, '栄養')).toContain('揚げ物ばかり');
  });

  test('幕の内（添え物を含めて品数が多い）は「ごちゃごちゃ」にならない', () => {
    const r = score('ume salmon tamago kamaboko satoimo ninjin hourenso takuan tomato broccoli');
    expect(tipOf(r, 'おいしさ')).not.toContain('ごちゃごちゃ');
    expect(r.title).not.toBe('欲張り闇鍋弁当');
  });

  test('おかずを 10 種類以上詰めると「ごちゃごちゃ」', () => {
    const r = score(
      'karaage salmon hamburg tamago broccoli tomato potesara hourenso ninjin kamaboko satoimo',
    );
    expect(tipOf(r, 'おいしさ')).toContain('ごちゃごちゃ');
  });

  test('和・洋・中が全部混ざると、まとまりの助言', () => {
    const r = score('salmon hamburg shumai tomato broccoli');
    expect(tipOf(r, 'おいしさ')).toContain('和・洋・中');
  });

  test('かけるものを 4 種類以上', () => {
    // 3 種類までは減点なし。4 種類目から減点（この中身ではコンボが増えないタルタルを足して比べる）
    const three = score('hamburg tamago broccoli tomato worcester ketchup mayo');
    const four = score('hamburg tamago broccoli tomato worcester ketchup mayo tartar');
    expect(four.combos).toEqual(three.combos);
    expect(four.taste).toBeLessThan(three.taste);
    const r = score('hamburg tamago broccoli tomato worcester ketchup mayo katsuobushi');
    expect(r.title).toBe('ソース大渋滞弁当');
  });

  test('高さがデコボコだと詰込み度が下がる', () => {
    const spec = 'karaage*3 lettuce tamago tomato broccoli ume';
    expect(score(spec, { evenness: 0.2 }).packing).toBeLessThan(
      score(spec, { evenness: 1 }).packing,
    );
  });

  test('はみ出し・こぼれは詰込み度の減点と助言', () => {
    const spec = 'karaage*3 lettuce tamago tomato broccoli ume';
    const ok = score(spec).packing;
    expect(score(spec, { over: 2 }).packing).toBeLessThan(ok);
    expect(score(spec, { out: 2 }).packing).toBeLessThan(ok);
    expect(tipOf(score(spec, { over: 2 }), '詰込み度')).toContain('はみ出し');
    expect(tipOf(score(spec, { out: 2 }), '詰込み度')).toContain('こぼれた');
  });

  test('点数は 0〜100、各項目は 0〜25', () => {
    for (const spec of [
      '',
      'baran',
      'tomato*30',
      'karaage*20',
      'worcester ketchup mayo tartar curry',
    ]) {
      const r = score(spec, { fill: 1, evenness: 0 });
      for (const v of [r.nutrition, r.taste, r.color, r.packing]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(25);
      }
    }
  });
});

describe('コンボ', () => {
  const combos = (spec: string) => {
    const counts = new Map<string, number>();
    for (const id of spec.split(' ')) counts.set(id, (counts.get(id) ?? 0) + 1);
    return findCombos(counts);
  };
  test('日の丸コンボ', () => expect(combos('rice ume')).toContain('日の丸コンボ'));
  test('点心セットは中華点心 2 種類以上', () => {
    expect(combos('shumai gyoza')).toContain('点心セット');
    expect(combos('shumai shumai')).not.toContain('点心セット');
  });
  test('選んだ見た目（とんかつのカットなし等）も同じ食材として数える', () => {
    // 見た目違いは id が同じなので、数え方は変わらない
    const r = score('tonkatsu cabbage');
    expect(r.counts.get('tonkatsu')).toBe(1);
  });
});

describe('通り名はどれも出せる', () => {
  // 図鑑のすべての通り名に、それが出る中身を 1 つずつ用意する
  const cases: [string, string, Opt][] = [
    ['料亭も嫉妬する黄金比弁当', 'salmon tamago karaage broccoli tomato ninjin hourenso ume', {}],
    ['お手本のような模範弁当', 'hamburg tako ebi tomato broccoli usagi potesara tamago', {}],
    ['ちゃんとしたお弁当', 'karaage*2 tamago broccoli tomato', { fill: 0.62 }],
    ['がんばった手作り弁当', 'nori fishfry chikuwaten kombu takuan', {}],
    ['自由すぎる前衛弁当', 'karaage tamago', { rice: 0.6, fill: 0.4 }],
    ['茶色い暴力弁当', 'karaage*2 hamburg', { rice: 0 }],
    ['揚げ物パラダイス弁当', 'karaage*3 ebi korokke tomato broccoli', {}],
    [
      '欲張り闇鍋弁当',
      'karaage salmon hamburg tamago broccoli tomato potesara hourenso ninjin kamaboko satoimo',
      {},
    ],
    ['ソース大渋滞弁当', 'hamburg tamago broccoli tomato worcester ketchup mayo katsuobushi', {}],
    ['草食系ヘルシー弁当', 'broccoli*4 hourenso*2 edamame', { rice: 0 }],
    ['炭水化物の要塞', 'onigiri tawara', { rice: 3 }],
    ['日の丸弁当', 'ume', { rice: 1 }],
    ['プチトマトの海', 'tomato*10', {}],
    ['タコさん大行進', 'tako*5 tamago broccoli', {}],
    ['デザートが本体弁当', 'usagi*3 ichigo*2', {}],
    ['バラン職人の弁当', 'baran*4 karaage*2 tamago broccoli tomato', {}],
    ['〇〇だけ弁当', 'karaage*3', { rice: 0 }],
    ['フタが閉まらない山盛り弁当', 'karaage*3 tamago broccoli tomato', { over: 3 }],
    ['テーブルにも盛り付け弁当', 'karaage*3 tamago broccoli tomato', { out: 3 }],
    ['余白の美弁当', 'karaage tamago broccoli tomato', { fill: 0.2 }],
    ['からっぽ弁当', '', { rice: 0 }],
    ['バランだけ弁当', 'baran', { rice: 0 }],
  ];

  test('図鑑の通り名ぜんぶにテストがある', () => {
    expect(new Set(cases.map((c) => c[0]))).toEqual(new Set(BOOK.map((b) => b.key)));
  });

  test.each(cases)('%s', (key, spec, o) => {
    expect(bookKey(score(spec, o).title)).toBe(key);
  });
});

import './style.css';
import { Game } from './game';
import { BOXES } from './boxes';
import { FOOD_BY_ID as FOOD_BY_ID_MAIN, FOODS, variantOf, type FoodDef } from './foods';
import { ATLAS_COLS, makeThumbs } from './thumbs';
import { bookKey, colorShares, COLORS, findCombos, scoreBento, type ScoreResult } from './scoring';
import type { FoodDef as Food } from './foods';
import { HASHTAG } from './card';
import { waitFonts } from './fontwait';
import * as sfx from './audio';
import { persist, save } from './store';
import { CONFIG } from './config';
import { $, hideToast, replayClass, toast } from './ui/dom';
import { downloadBlob } from './ui/share';
import { initBook, refreshBookLabel } from './ui/book';
import { showCardAnimated } from './ui/cardAnim';

void import('./fonts');

const canvas = $<HTMLCanvasElement>('c');
const game = new Game(canvas);

// ---------- 共通 ----------

sfx.setSound(save.sound);
sfx.setBgm(save.bgm);
let isMouse = false;
document.addEventListener(
  'pointerdown',
  (e) => {
    isMouse = e.pointerType === 'mouse';
    sfx.initAudio();
  },
  { capture: true },
);
document.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'mouse') isMouse = true;
  },
  { capture: true },
);

function updateInsets(): void {
  const h = window.innerHeight;
  if (game.mode === 'title') {
    const logo = document.querySelector('.logo')!.getBoundingClientRect();
    const panel = document.querySelector('.title-panel')!.getBoundingClientRect();
    game.insets = { top: logo.bottom + 4, bottom: h - panel.top + 4 };
  } else if (game.mode === 'play') {
    const top = document.querySelector('.topbar')!.getBoundingClientRect();
    const bottom = (
      game.phase === 'rice' ? $('rice-bar') : document.querySelector('.bottombar')!
    ).getBoundingClientRect();
    game.insets = { top: top.bottom + 6, bottom: h - bottom.top + 6 };
  } else {
    game.insets = { top: 0, bottom: 0 };
  }
  game.updateCamGoal();
}

function resize(): void {
  game.resize();
  updateInsets();
}
window.addEventListener('resize', resize);

// ---------- タイトル ----------

function showBox(): void {
  const def = BOXES[game.boxIndex];
  $('box-name').textContent = def.name;
  $('box-desc').textContent = def.desc;
  const best = save.best[def.id] ?? 0;
  $('box-best').textContent = best > 0 ? `この箱のベスト：${best}点` : '';
  $('box-dots').innerHTML = BOXES.map(
    (_, i) => `<i class="${i === game.boxIndex ? 'on' : ''}"></i>`,
  ).join('');
}

function soundLabel(): void {
  $('sound').textContent = save.sound ? '効果音：ON' : '効果音：OFF';
  $('bgm').textContent = save.bgm ? 'BGM：ON' : 'BGM：OFF';
  $('hud-sound').classList.toggle('muted', !save.sound);
  $('hud-bgm').classList.toggle('muted', !save.bgm);
}
function toggleSound(): void {
  save.sound = !save.sound;
  persist();
  sfx.initAudio();
  sfx.setSound(save.sound);
  soundLabel();
  sfx.click();
}
$('hud-sound').addEventListener('click', toggleSound);
$('sound').addEventListener('click', toggleSound);
function toggleBgm(): void {
  save.bgm = !save.bgm;
  persist();
  sfx.initAudio();
  sfx.setBgm(save.bgm);
  soundLabel();
  sfx.click();
}
$('hud-bgm').addEventListener('click', toggleBgm);
$('bgm').addEventListener('click', toggleBgm);

$('prev-box').addEventListener('click', () => {
  game.setBox(game.boxIndex - 1);
  game.fillSample();
  sfx.click();
  showBox();
  updateInsets();
});
$('next-box').addEventListener('click', () => {
  game.setBox(game.boxIndex + 1);
  game.fillSample();
  sfx.click();
  showBox();
  updateInsets();
});
$('start').addEventListener('click', () => startPlay());

initBook();

function startPlay(): void {
  sfx.initAudio();
  sfx.select();
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  game.startPlay();
  knownCombos = new Set();
  freshCombos.clear();
  resetCombos();
  updateHud();
  applyPhase(game.phase);
}

function toTitle(): void {
  resetCombos();
  $('result').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('title').classList.remove('hidden');
  selectFood(null);
  game.toTitle();
  showBox();
  updateInsets();
}

// ---------- 詰める画面 ----------

const tray = $('tray');
const foodBtns = new Map<string, HTMLButtonElement>();

// PC マウスでのトレイ横スクロール（ホイール上下＋ドラッグ対応）
tray.addEventListener(
  'wheel',
  (e) => {
    if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
      tray.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  },
  { passive: false },
);
let trayDrag: { x: number; left: number; moved: boolean } | null = null;
tray.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  trayDrag = { x: e.clientX, left: tray.scrollLeft, moved: false };
});
window.addEventListener('pointermove', (e) => {
  if (!trayDrag) return;
  const dx = e.clientX - trayDrag.x;
  if (!trayDrag.moved && Math.abs(dx) > 6) trayDrag.moved = true;
  if (trayDrag.moved) tray.scrollLeft = trayDrag.left - dx;
});
window.addEventListener('pointerup', () => {
  if (trayDrag?.moved) {
    // ドラッグ直後の誤クリックを防ぐ
    const block = (ev: MouseEvent) => ev.stopPropagation();
    tray.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => tray.removeEventListener('click', block, { capture: true }), 0);
  }
  trayDrag = null;
});

// つまむ（置いた食材を置き直す）・視点リセット
const pickBtn = $<HTMLButtonElement>('pick');
pickBtn.addEventListener('click', () => {
  sfx.initAudio();
  sfx.select();
  selectFood(null);
  setHint(PICK_HINT);
});
$('cam-reset').addEventListener('click', () => {
  sfx.initAudio();
  sfx.click();
  game.resetCamera();
  $('cam-reset').classList.add('hidden');
});

const PICK_HINT = 'つまむ：置いた食材を動かす／トレイへ運ぶと外せる';
game.onHold = (holding) => {
  setHint(holding ? 'つまみ中：動かして離すと置ける（回転もOK）' : PICK_HINT);
  updateHud();
};

// トレイのタブ（食べられない道具は、アクセントとは別のタブに）
type Tab = '主食' | '主菜' | '副菜' | 'アクセント' | '道具' | 'ソース';
const TABS: { cat: Tab; label: string }[] = [
  { cat: '主食', label: 'ごはん' },
  { cat: '主菜', label: '主菜' },
  { cat: '副菜', label: '副菜' },
  { cat: 'アクセント', label: '漬物・果物' },
  { cat: '道具', label: '道具' },
  { cat: 'ソース', label: 'かける' },
];
const tabOf = (def: Food): Tab => (def.edible ? def.category : '道具');
let currentTab: Tab = '主食';
const tabBtns = TABS.map((t) => {
  const b = document.createElement('button');
  b.className = 'tab';
  b.textContent = t.label;
  b.addEventListener('click', () => {
    setTab(t.cat);
    sfx.click();
  });
  $('tabs').appendChild(b);
  return b;
});
function setTab(cat: Tab): void {
  currentTab = cat;
  TABS.forEach((t, i) => tabBtns[i].classList.toggle('on', t.cat === cat));
  for (const [id, b] of foodBtns) {
    b.classList.toggle('hidden', tabOf(FOOD_BY_ID_MAIN.get(id)!) !== cat);
  }
  riceEditBtn.classList.toggle('hidden', cat !== '主食');
  tray.scrollLeft = 0;
}

// 「ごはん」タブの先頭：ごはんの段階に戻る
const riceEditBtn = document.createElement('button');
riceEditBtn.className = 'food-btn rice-edit';
riceEditBtn.innerHTML = `<i class="cup"><i class="thumb"></i></i><span>ごはんを直す</span>`;
riceEditBtn.addEventListener('click', () => {
  sfx.initAudio();
  sfx.select();
  game.setPhase('rice');
});
tray.appendChild(riceEditBtn);

for (const def of FOODS) {
  if (def.id === 'rice') continue; // ごはんは最初の段階で詰める
  const b = document.createElement('button');
  b.className = 'food-btn';
  b.innerHTML = `<i class="cup"><i class="thumb"></i></i><span>${def.short ?? def.name}</span>`;
  b.addEventListener('click', () => {
    sfx.initAudio();
    selectFood(game.selected?.id === def.id ? null : variantOf(def, chosenVariant(def.id)));
  });
  tray.appendChild(b);
  foodBtns.set(def.id, b);
}

setTab(currentTab);

// アイコン：公開前に作った 1 枚の画像（public/thumbs.webp）から切り出す。
// 画像に無い食材（追加したばかり等）だけ、その場で 3D から描く。
async function loadThumbs(): Promise<void> {
  let ids: string[] = [];
  let ver = '';
  try {
    const res = await fetch('thumbs.json', { cache: 'no-cache' });
    if (res.ok) ({ ids, ver } = (await res.json()) as { ids: string[]; ver: string });
  } catch {
    // 取れなければ全部その場で描く
  }
  const rows = Math.ceil(ids.length / ATLAS_COLS);
  const missing: FoodDef[] = [];
  // 「ごはんを直す」には、ごはんの絵を使う
  const riceThumb = riceEditBtn.querySelector<HTMLElement>('.thumb')!;
  for (const def of FOODS) {
    const btn = foodBtns.get(def.id);
    const el = btn
      ? btn.querySelector<HTMLElement>('.thumb')!
      : def.id === 'rice'
        ? riceThumb
        : null;
    if (!el) continue;
    const i = ids.indexOf(def.id);
    if (i < 0) {
      missing.push(def);
      continue;
    }
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    el.style.backgroundImage = `url(thumbs.webp?v=${ver})`;
    el.style.backgroundSize = `${ATLAS_COLS * 100}% ${rows * 100}%`;
    el.style.backgroundPosition = `${(col / (ATLAS_COLS - 1)) * 100}% ${rows > 1 ? (row / (rows - 1)) * 100 : 0}%`;
  }
  if (missing.length) {
    // 最初の画面を先に出してから描く
    setTimeout(() => {
      const made = makeThumbs(missing);
      for (const def of missing) {
        const btn = foodBtns.get(def.id);
        const el = btn ? btn.querySelector<HTMLElement>('.thumb')! : riceThumb;
        el.style.backgroundImage = `url(${made.get(def.id)})`;
        el.style.backgroundSize = '100% 100%';
      }
    }, 50);
  }
}
void loadThumbs();

let hintText = '';
function setHint(msg: string): void {
  hintText = msg;
  $('hint').textContent = msg;
}

// 視点を回している間だけ表示を変える
game.onCamDrag = (active) => {
  $('hint').textContent = active ? '視点を回転中' : hintText;
  $('hint').classList.toggle('cam', active);
  $('cam-reset').classList.toggle('hidden', !game.isCameraMoved);
};

// ---------- ごはんの段階 ----------

function updateRiceBar(): void {
  const sz = game.riceSize;
  $('rice-size').textContent = sz
    ? `横 ${sz.x.toFixed(1)} × 奥 ${sz.z.toFixed(1)} × 高さ ${sz.h.toFixed(1)} cm`
    : 'ごはんなし';
  $('rice-none').textContent = sz ? 'ごはんなし' : 'ごはんを入れる';
  if (game.phase === 'rice') {
    setHint(
      sz
        ? '丸いハンドルをドラッグして、ごはんの形を決めよう'
        : 'ごはんなしで詰めます。入れるなら「ごはんを入れる」',
    );
  }
}

function applyPhase(phase: 'rice' | 'okazu'): void {
  const rice = phase === 'rice';
  $('rice-bar').classList.toggle('hidden', !rice);
  document.querySelector('.bottombar')!.classList.toggle('hidden', rice);
  $('pick').classList.toggle('hidden', rice);
  $('finish').classList.toggle('hidden', rice);
  if (!rice) setHint('下のトレイからおかずを選んで、箱をタップして置こう');
  updateRiceBar();
  updateInsets();
}
game.onPhase = applyPhase;
game.onRiceChange = () => {
  updateRiceBar();
  if (game.mode === 'play') updateHud();
};

$('rice-next').addEventListener('click', () => {
  sfx.select();
  game.setPhase('okazu');
});
$('rice-none').addEventListener('click', () => {
  sfx.click();
  if (game.rice) game.clearRice();
  else game.setRice(game.defaultRice());
});

// 見た目・大きさの選択（食材ごとに、前に選んだものを覚えておく）
const VARIANT_KEY = 'bento.variants';
const chosen: Record<string, number> = (() => {
  try {
    return JSON.parse(localStorage.getItem(VARIANT_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
})();
function chosenVariant(id: string): number {
  return chosen[id] ?? 0;
}
function showVariants(def: FoodDef | null): void {
  const box = $('variants');
  const list = def?.variants;
  box.classList.toggle('hidden', !list || list.length < 2);
  if (!def || !list || list.length < 2) return;
  box.replaceChildren(
    ...list.map((v, i) => {
      const b = document.createElement('button');
      b.className = 'variant' + ((def.variant ?? 0) === i ? ' on' : '');
      b.textContent = v.label;
      b.addEventListener('click', () => {
        if ((def.variant ?? 0) === i) return;
        chosen[def.id] = i;
        try {
          localStorage.setItem(VARIANT_KEY, JSON.stringify(chosen));
        } catch {
          // 保存できなくても、この回は選んだものを使う
        }
        selectFood(variantOf(def, i));
      });
      return b;
    }),
  );
}

function selectFood(def: FoodDef | null): void {
  const prevId = game.selected?.id;
  game.select(def);
  // 別の食材に持ちかえたら、回転は 0° から（見た目・大きさの切り替えでは残す）
  if (def && def.id !== prevId) game.resetRotation();
  for (const [id, b] of foodBtns) b.classList.toggle('on', id === def?.id);
  showVariants(def);
  if (def?.category === 'ソース') {
    sfx.select();
    const sauce = ['worcester', 'ketchup', 'mayo', 'tartar'].includes(def.id);
    setHint(
      def.id === 'curry'
        ? 'カレー：押している間ドバッとそそぐ（すき間に流れこむ）'
        : sauce
          ? `${def.name}：なぞってかける`
          : `${def.name}：タップ・なぞって散らす`,
    );
  } else if (def) {
    sfx.select();
    setHint(
      isMouse
        ? `${def.name}：クリックで置く／R 横回転・T 縦回転／箱の外で視点回転`
        : `${def.name}：タップで置く／箱の外をなぞると視点が回る`,
    );
  } else if (game.mode === 'play') {
    setHint(PICK_HINT);
  }
  updateHud();
}

function updateHud(): void {
  const n = game.placed.length;
  const c = $('count');
  c.textContent = `${n}/${CONFIG.maxFoods}`;
  c.classList.toggle('full', game.full);
  $<HTMLButtonElement>('undo').disabled = !game.canUndo;
  $<HTMLButtonElement>('redo').disabled = !game.canRedo;
  const rotatable = game.holding || (!!game.selected && game.selected.category !== 'ソース');
  pickBtn.classList.toggle('on', !game.selected);
  $<HTMLButtonElement>('rotate').disabled = !rotatable;
  $<HTMLButtonElement>('tilt').disabled = !rotatable;
  $('rotate').querySelector('span')!.textContent = `横 ${game.rotationDeg}°`;
  $('tilt').querySelector('span')!.textContent = `縦 ${game.pitchDeg}°`;
  $('cam-reset').classList.toggle('hidden', game.mode !== 'play' || !game.isCameraMoved);

  // 5色のチップ
  const defs = game.liveDefs; // ごはんの段階で詰めたごはんも含める
  const shares = colorShares(defs);
  for (const col of COLORS) $(`dot-${col}`).classList.toggle('on', shares[col] >= 0.05);

  // 栄養バランス（ごはん・おかず・野菜）のミニゲージ
  let staple = 0;
  let main = 0;
  let veg = 0;
  for (const d of defs) {
    if (!d.edible) continue;
    staple += d.nutri.staple ?? 0;
    main += d.nutri.main ?? 0;
    veg += d.nutri.veg ?? 0;
  }
  const nt = staple + main + veg;
  $('nut-staple').style.width = nt > 0 ? `${(staple / nt) * 100}%` : '0%';
  $('nut-main').style.width = nt > 0 ? `${(main / nt) * 100}%` : '0%';
  $('nut-veg').style.width = nt > 0 ? `${(veg / nt) * 100}%` : '0%';

  // コンボが新しく成立したらキューに積んで順番に知らせる
  const counts = new Map<string, number>();
  for (const d of defs) counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
  const combos = new Set(findCombos(counts));
  let savedNew = false;
  for (const name of combos) {
    if (!knownCombos.has(name) && game.mode === 'play') {
      enqueueCombo(name);
      // 回数は完成したときに数える（戻す・進むで何度も成立しても増やさない）。
      // ここでは初めて見つけたものだけ図鑑に載せる
      if (!save.combos[name]) {
        savedNew = true;
        save.combos[name] = 1;
        freshCombos.add(name);
      }
    }
  }
  if (savedNew) {
    persist();
    refreshBookLabel();
  }
  knownCombos = combos;
}

let knownCombos = new Set<string>();
/** この回で初めて見つけたコンボ（見つけた時点で 1 回と数えている） */
const freshCombos = new Set<string>();
const comboQueue: string[] = [];
let comboTimer = 0;
let comboBusy = false;

function enqueueCombo(name: string): void {
  comboQueue.push(name);
  if (!comboBusy) drainCombo();
}

function drainCombo(): void {
  const next = comboQueue.shift();
  if (!next) {
    comboBusy = false;
    return;
  }
  comboBusy = true;
  const el = $('combo');
  el.textContent = `${next}！`;
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
  sfx.combo();
  game.burstCombo();
  comboTimer = window.setTimeout(drainCombo, 1450);
}

/** 順番待ちのコンボと表示中の演出を止める（新しく始めるとき・タイトルへ戻るとき） */
function resetCombos(): void {
  comboQueue.length = 0;
  clearTimeout(comboTimer);
  comboBusy = false;
  const el = $('combo');
  el.classList.remove('go');
  el.textContent = '';
}

// 置くのをやめる／取り除く領域（下のトレイ）
game.cancelRect = () => document.querySelector('.bottombar')?.getBoundingClientRect() ?? null;
let dragCancelMode: 'drag' | 'hold' = 'drag';
game.onPlaceDrag = (state) => {
  const z = $('cancel-zone');
  if (state === 'drag' || state === 'hold') dragCancelMode = state;
  z.textContent = dragCancelMode === 'hold' ? 'ここで離すと箱から外す' : 'ここで離すとやめる';
  z.classList.toggle('show', state !== 'none');
  z.classList.toggle('hot', state === 'cancel');
};
game.onRemove = () => toast('箱から外しました', 1000);

let lastCount = 0;
game.onChange = () => {
  const n = game.placed.length;
  if (n > lastCount && game.full) toast('これ以上は入りません！');
  lastCount = n;
  updateHud();
};

// 色の丸と栄養ゲージの意味（狭い画面ではラベルを省いているので、タップで説明）
$('status').addEventListener('click', () => {
  toast('丸は彩り（入っている色）、線は栄養のバランス', 2400);
});

$('undo').addEventListener('click', () => game.undo());
$('redo').addEventListener('click', () => game.redo());

// 全消し：1回目で「本当に消す？」に変わり、5秒のうちにもう一度押すと消す（「戻す」で元に戻せる）
const RESET_WINDOW = 5000;
let resetTimer = 0;
function disarmReset(): void {
  if (resetTimer) hideToast();
  clearTimeout(resetTimer);
  resetTimer = 0;
  const btn = $('reset');
  btn.classList.remove('confirm');
  btn.querySelector('span')!.textContent = '全消し';
}
$('reset').addEventListener('click', () => {
  const btn = $('reset');
  if (resetTimer) {
    disarmReset();
    game.reset();
    toast('全部外しました（「戻す」で元に戻せます）', 1800);
    return;
  }
  if (game.placed.length === 0 && !game.canUndo) return;
  btn.classList.add('confirm');
  btn.querySelector('span')!.textContent = 'もう一度';
  toast('もう一度押すと、全部外します', RESET_WINDOW);
  resetTimer = window.setTimeout(disarmReset, RESET_WINDOW);
});

$('rotate').addEventListener('click', () => {
  game.rotate();
  updateHud();
});
$('tilt').addEventListener('click', () => {
  game.rotateVertical();
  updateHud();
});
$('finish').addEventListener('click', () => finish());

window.addEventListener('keydown', (e) => {
  if (game.mode !== 'play') return;
  if (e.key === 'r' || e.key === 'R') {
    game.rotate();
    updateHud();
  } else if (e.key === 't' || e.key === 'T' || e.key === 'f' || e.key === 'F') {
    game.rotateVertical();
    updateHud();
  } else if ((e.key === 'y' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) game.redo();
  else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) game.undo();
  else if (e.key === 'Escape') {
    selectFood(null);
  }
});

/** 完成した時に持っていた食材（「つづきを詰める」で持ち直す） */
let selBeforeFinish: FoodDef | null = null;
function finish(): void {
  const sel = game.selected;
  selectFood(null);
  if (!game.finish()) {
    selectFood(sel);
    return;
  }
  selBeforeFinish = sel;
  resetCombos();
  for (const b of foodBtns.values()) b.classList.remove('on');
  $('hud').classList.add('hidden');
  updateInsets();
}

// ---------- 結果 ----------

game.onLid = (floating) => {
  if (floating) toast('フタが浮いてる！', 1200);
};

let cardBlob: Blob | null = null;
let lastResult: ScoreResult | null = null;

game.onShot = (photo) => {
  sfx.shutter();
  replayClass($('flash'), 'go');
  const result = scoreBento(game.evaluate());
  lastResult = result;
  const boxDef = BOXES[game.boxIndex];
  void waitFonts().then(() => {
    cardBlob = null;
    showCardAnimated($('card-wrap'), photo, result, boxDef.name, (b) => {
      cardBlob = b;
    });
    const prev = save.best[boxDef.id] ?? 0;
    const extra: string[] = [];
    if (result.combos.length) {
      extra.push(`コンボ：${result.combos.join('・')}`);
      for (const cname of result.combos) {
        if (freshCombos.has(cname)) freshCombos.delete(cname);
        else save.combos[cname] = (save.combos[cname] ?? 0) + 1;
      }
    }
    const key = bookKey(result.title);
    if (!save.book[key]) extra.push('図鑑に新しく登録！');
    save.book[key] = (save.book[key] ?? 0) + 1;
    persist();
    refreshBookLabel();
    if (result.total > prev) {
      save.best[boxDef.id] = result.total;
      persist();
      if (prev > 0) extra.push('この弁当箱のベスト更新！');
    }
    $('result-extra').textContent = extra.join('　');
    $('tips').innerHTML = result.tips.length
      ? result.tips.map((t) => `<li><b>${t.cat}</b>${t.text}</li>`).join('')
      : '<li class="perfect">どの項目も文句なしの仕上がり！</li>';
    $('result').classList.remove('hidden');
    setTimeout(() => sfx.fanfare(result.total), 1150);
  });
};

function shareText(): string {
  const r = lastResult!;
  return `🍱『${r.title}』${r.total}点！\n「${r.comment}」\n${HASHTAG}`;
}

function pageUrl(): string {
  return location.origin + location.pathname;
}

async function getBlob(): Promise<Blob | null> {
  for (let i = 0; i < 40 && !cardBlob; i++) await new Promise((r) => setTimeout(r, 50));
  return cardBlob;
}

$('save').addEventListener('click', async () => {
  const b = await getBlob();
  if (b) {
    downloadBlob(b, `bento-${Date.now()}.jpg`);
    toast('画像を保存しました', 1400);
  } else toast('画像の準備ができていません。少し待ってからもう一度', 1800);
});

$('post-x').addEventListener('click', () => {
  const u = `https://x.com/intent/post?text=${encodeURIComponent(shareText())}&url=${encodeURIComponent(pageUrl())}`;
  window.open(u, '_blank', 'noopener');
});

$('again').addEventListener('click', () => {
  $('result').classList.add('hidden');
  $('hud').classList.remove('hidden');
  game.resumePlay();
  updateInsets();
  if (selBeforeFinish) selectFood(selBeforeFinish);
  else setHint(PICK_HINT);
  updateHud();
});

$('new').addEventListener('click', () => toTitle());

// ---------- ループ ----------

// 重い端末では自動で解像度を下げる（上げ直しはしない）
let perfSum = 0;
let perfN = 0;
function adaptQuality(rawDt: number): void {
  if (game.mode !== 'play' || rawDt > 0.25 || rawDt <= 0) return;
  perfSum += rawDt;
  perfN++;
  if (perfN < 90) return;
  const avg = perfSum / perfN;
  perfSum = perfN = 0;
  const r = game.stage.renderer;
  const pr = r.getPixelRatio();
  if (avg > 1 / 40 && pr > 1) {
    r.setPixelRatio(Math.max(1, pr - 0.5));
    resize();
  }
}

let last = performance.now();
function loop(now: number): void {
  const raw = (now - last) / 1000;
  // rAF の時刻は直前の performance.now() より古いことがあるので 0 未満にしない
  const dt = Math.min(0.05, Math.max(0, raw));
  last = now;
  adaptQuality(raw);
  try {
    game.frame(dt);
  } catch (err) {
    console.error(err);
  }
  requestAnimationFrame(loop);
}

showBox();
game.fillSample();
soundLabel();
resize();
game.snapCamera();
requestAnimationFrame(loop);

export const api = { game, startPlay, toTitle, finish, selectFood, updateHud };

if (import.meta.env.DEV) void import('./dev').then((m) => m.initDev(api));

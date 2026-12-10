import * as THREE from 'three';
import './style.css';
import { Game } from './game';
import { BOXES } from './boxes';
import { FOOD_BY_ID as FOOD_BY_ID_MAIN, FOODS, variantOf, type FoodDef } from './foods';
import { ATLAS_COLS, makeThumbs } from './thumbs';
import { bookKey, colorShares, COLORS, findCombos, scoreBento, type ScoreResult } from './scoring';
import { todayLabel, todaysTheme, type Theme } from './themes';
import type { FoodDef as Food } from './foods';
import { HASHTAG } from './card';
import { waitFonts } from './fontwait';
import * as sfx from './audio';
import { persist, save } from './store';
import { CONFIG } from './config';
import { $, replayClass, toast } from './ui/dom';
import { downloadBlob } from './ui/share';
import { initBook, refreshBookLabel } from './ui/book';
import { showCardAnimated } from './ui/cardAnim';

void import('./fonts');

const canvas = $<HTMLCanvasElement>('c');
const game = new Game(canvas);

// ---------- 共通 ----------

sfx.setSound(save.sound);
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
    const banner = $('theme-banner');
    const top = (
      banner.classList.contains('hidden') ? document.querySelector('.topbar')! : banner
    ).getBoundingClientRect();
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
  $('box-dots').innerHTML = BOXES.map(
    (_, i) => `<i class="${i === game.boxIndex ? 'on' : ''}"></i>`,
  ).join('');
}

function soundLabel(): void {
  $('sound').textContent = save.sound ? '音：ON' : '音：OFF';
  $('hud-sound').classList.toggle('muted', !save.sound);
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

// お題モード
let theme: Theme | null = null;
const daily = todaysTheme();
$('mode-theme').innerHTML = `今日のお題 <small>${todayLabel()}</small>`;
function setMode(useTheme: boolean): void {
  theme = useTheme ? daily : null;
  $('mode-free').classList.toggle('on', !useTheme);
  $('mode-theme').classList.toggle('on', useTheme);
  $('theme-preview').textContent = useTheme ? `「${daily.name}」 ${daily.hint}` : '';
}
$('mode-free').addEventListener('click', () => {
  setMode(false);
  sfx.click();
});
$('mode-theme').addEventListener('click', () => {
  setMode(true);
  sfx.click();
});
setMode(false);

function startPlay(): void {
  sfx.initAudio();
  sfx.select();
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  game.startPlay();
  const banner = $('theme-banner');
  banner.classList.toggle('hidden', !theme);
  if (theme) {
    banner.innerHTML = `<b>お題</b>${theme.name}<small>${theme.hint}</small>`;
    banner.classList.remove('clear');
  }
  knownCombos = new Set();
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

const PICK_HINT = '置いた食材をつまんで置き直せる／トレイへ運ぶと取り除く';
game.onHold = (holding) => {
  setHint(holding ? 'つまんだ：動かして離すと置き直す（回転もOK）' : PICK_HINT);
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
}

function applyPhase(phase: 'rice' | 'okazu'): void {
  const rice = phase === 'rice';
  $('rice-bar').classList.toggle('hidden', !rice);
  document.querySelector('.bottombar')!.classList.toggle('hidden', rice);
  $('pick').classList.toggle('hidden', rice);
  $('finish').classList.toggle('hidden', rice);
  if (rice) setHint('アイコンをドラッグして、ごはんの大きさを決めよう');
  else setHint('下のトレイから食材を選んでね');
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
  else {
    const b = game.bento.bounds;
    game.setRice({ x0: b.minX, x1: (b.minX + b.maxX) / 2, z0: b.minZ, z1: b.maxZ, h: 2.5 });
  }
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
  game.select(def);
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

  // 今日のお題のリアルタイム進捗
  if (theme && game.mode === 'play') {
    let overflow = 0;
    for (const p of game.placed) {
      const pos = p.body.position;
      if (!game.bento.contains(pos.x, pos.z, 0.3)) continue;
      if (new THREE.Box3().setFromObject(p.obj).max.y > game.bento.rimY + CONFIG.overflowMargin) {
        overflow++;
      }
    }
    const prog = theme.progress(defs, overflow);
    const banner = $('theme-banner');
    banner.classList.toggle('clear', prog.done);
    const sm = banner.querySelector('small');
    if (sm) sm.textContent = prog.text;
  }

  // コンボが新しく成立したらキューに積んで順番に知らせる
  const counts = new Map<string, number>();
  for (const d of defs) counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
  const combos = new Set(findCombos(counts));
  let savedNew = false;
  for (const name of combos) {
    if (!knownCombos.has(name) && game.mode === 'play') {
      enqueueCombo(name);
      if (!save.combos[name]) savedNew = true;
      save.combos[name] = (save.combos[name] ?? 0) + 1;
    }
  }
  if (savedNew) {
    persist();
    refreshBookLabel();
  }
  knownCombos = combos;
}

let knownCombos = new Set<string>();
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
  z.textContent = dragCancelMode === 'hold' ? 'ここで離すと取り除く' : 'ここで離すと取りやめ';
  z.classList.toggle('show', state !== 'none');
  z.classList.toggle('hot', state === 'cancel');
};
game.onRemove = () => toast('取り除いた', 1000);

let lastCount = 0;
game.onChange = () => {
  const n = game.placed.length;
  if (n > lastCount && game.full) toast('これ以上は入りません！');
  lastCount = n;
  updateHud();
};

$('undo').addEventListener('click', () => game.undo());
$('redo').addEventListener('click', () => game.redo());

let resetArmed = 0;
$('reset').addEventListener('click', () => {
  const btn = $('reset');
  if (game.placed.length === 0) return;
  if (resetArmed && performance.now() - resetArmed < 2500) {
    resetArmed = 0;
    btn.classList.remove('confirm');
    btn.querySelector('span')!.textContent = 'リセット';
    game.reset();
    return;
  }
  resetArmed = performance.now();
  btn.classList.add('confirm');
  btn.querySelector('span')!.textContent = 'もう一回';
  setTimeout(() => {
    btn.classList.remove('confirm');
    btn.querySelector('span')!.textContent = 'リセット';
  }, 2500);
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

function finish(): void {
  selectFood(null);
  if (!game.finish()) return;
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
let themeResult: { name: string; cleared: boolean; date: string } | null = null;

game.onShot = (photo) => {
  sfx.shutter();
  replayClass($('flash'), 'go');
  const result = scoreBento(game.evaluate());
  lastResult = result;
  const boxDef = BOXES[game.boxIndex];
  void waitFonts().then(() => {
    const cleared = theme ? theme.judge(result) : false;
    themeResult = theme ? { name: theme.name, cleared, date: todayLabel() } : null;
    cardBlob = null;
    showCardAnimated($('card-wrap'), photo, result, boxDef.name, themeResult, (b) => {
      cardBlob = b;
    });
    const prev = save.best[boxDef.id] ?? 0;
    const extra: string[] = [];
    if (themeResult) extra.push(cleared ? 'お題クリア！' : `お題おしい！（${theme!.hint}）`);
    if (result.combos.length) {
      extra.push(`コンボ：${result.combos.join('・')}`);
      for (const cname of result.combos) {
        if (!save.combos[cname]) save.combos[cname] = 1;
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
      : '<li class="perfect">どの項目もほぼ満点！</li>';
    $('result').classList.remove('hidden');
    setTimeout(() => sfx.fanfare(result.total), 1150);
  });
};

function shareText(): string {
  const r = lastResult!;
  const t = themeResult
    ? `${themeResult.date}のお題「${themeResult.name}」${themeResult.cleared ? 'クリア！' : 'おしい！'}\n`
    : '';
  return `${t}🍱『${r.title}』${r.total}点！\n「${r.comment}」\n${HASHTAG}`;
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
  if (b) downloadBlob(b, `bento-${Date.now()}.jpg`);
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

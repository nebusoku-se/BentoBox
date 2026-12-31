import './style.css';
import { Game } from './game';
import { BOXES } from './boxes';
import type { FoodDef } from './foods';
import { colorShares, COLORS } from './scoring';
import * as sfx from './audio';
import { persist, save } from './store';
import { CONFIG } from './config';
import { $, hideToast, toast } from './ui/dom';
import { initBook } from './ui/book';
import { initTray, markTray } from './ui/tray';
import { initCombos, newComboRound, resetCombos, trackCombos } from './ui/combos';
import { initResult } from './ui/result';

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
initCombos(() => game.burstCombo());
initTray({
  selectedId: () => game.selected?.id,
  select: (def) => selectFood(def),
  editRice: () => game.setPhase('rice'),
});

function startPlay(): void {
  sfx.initAudio();
  sfx.select();
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden');
  game.startPlay();
  newComboRound();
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

function selectFood(def: FoodDef | null): void {
  const prevId = game.selected?.id;
  game.select(def);
  // 別の食材に持ちかえたら、回転は 0° から（見た目・大きさの切り替えでは残す）
  if (def && def.id !== prevId) game.resetRotation();
  markTray(def);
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
  $<HTMLButtonElement>('rot-reset').disabled = !rotatable || !game.rotated;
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

  trackCombos(defs, game.mode === 'play');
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
game.onRemove = () => toast('箱から外しました（「戻す」で元に戻せます）', 1400);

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
$('rot-reset').addEventListener('click', () => {
  game.resetRotation();
  updateHud();
});
$('finish').addEventListener('click', () => finish());

window.addEventListener('keydown', (e) => {
  if (game.mode !== 'play') return;
  // CapsLock 中は大文字で届くので、小文字にそろえて Shift は shiftKey で見る
  const key = e.key.toLowerCase();
  const ctrl = e.ctrlKey || e.metaKey;
  if (key === 'r') {
    game.rotate();
    updateHud();
  } else if (key === 't' || key === 'f') {
    game.rotateVertical();
    updateHud();
  } else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) game.redo();
  else if (ctrl && key === 'z') game.undo();
  else if (key === 'escape') {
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
  markTray(null);
  $('hud').classList.add('hidden');
  updateInsets();
}

// ---------- 結果 ----------

initResult(game);

game.onLid = (floating) => {
  if (floating) toast('フタが浮いてる！', 1200);
};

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

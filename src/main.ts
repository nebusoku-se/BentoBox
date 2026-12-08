import './style.css';
import { Game } from './game';
import { BOXES } from './boxes';
import { FOODS, type FoodDef } from './foods';
import { ATLAS_COLS, makeThumbs } from './thumbs';
import {
  BOOK,
  bookKey,
  colorShares,
  COLORS,
  findCombos,
  scoreBento,
  type ScoreResult,
} from './scoring';
import { todayLabel, todaysTheme, type Theme } from './themes';
import type { FoodDef as Food } from './foods';
import { buildCard, HASHTAG } from './card';
import { waitFonts } from './fontwait';
import * as sfx from './audio';
import { persist, save } from './store';
import { CONFIG } from './config';
import { seigaihaCanvas } from './textures';

void import('./fonts');

// UI 用の青海波（のれんの柄）
document.documentElement.style.setProperty(
  '--seigaiha',
  `url(${seigaihaCanvas('#27457a', 'rgba(255,255,255,0.16)', 32, 256).toDataURL()})`,
);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('c');
const game = new Game(canvas);

// ---------- 共通 ----------

let toastTimer = 0;
function toast(msg: string, ms = 1600): void {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
}

sfx.setSound(save.sound);
document.addEventListener('pointerdown', () => sfx.initAudio(), { capture: true });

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
    const bottom = document.querySelector('.bottombar')!.getBoundingClientRect();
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
$('hud-sound').addEventListener('click', () => {
  save.sound = !save.sound;
  persist();
  sfx.initAudio();
  sfx.setSound(save.sound);
  soundLabel();
  sfx.click();
});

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
$('sound').addEventListener('click', () => {
  save.sound = !save.sound;
  persist();
  sfx.initAudio();
  sfx.setSound(save.sound);
  soundLabel();
  sfx.select();
});
$('start').addEventListener('click', () => startPlay());

// 通り名図鑑
function bookLabel(): void {
  const got = BOOK.filter((e) => save.book[e.key]).length;
  $('open-book').textContent = `図鑑 ${got}/${BOOK.length}`;
}
$('open-book').addEventListener('click', () => {
  sfx.select();
  const got = BOOK.filter((e) => save.book[e.key]).length;
  $('book-count').textContent = `${got} / ${BOOK.length}`;
  $('book-list').innerHTML = BOOK.map((e) => {
    const n = save.book[e.key] ?? 0;
    return n
      ? `<li class="got"><b>${e.key}</b><small>${n}回</small></li>`
      : `<li><b>？？？</b><small>ヒント：${e.hint}</small></li>`;
  }).join('');
  $('book').classList.remove('hidden');
});
$('close-book').addEventListener('click', () => {
  sfx.click();
  $('book').classList.add('hidden');
});
bookLabel();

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
  if (theme) banner.innerHTML = `<b>お題</b>${theme.name}<small>${theme.hint}</small>`;
  knownCombos = new Set();
  updateInsets();
  updateHud();
  setHint('下のトレイから食材を選んでね');
}

function toTitle(): void {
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

// 押し込みツール（いつでも押せる丸ボタン）
const pushBtn = $<HTMLButtonElement>('push');
pushBtn.addEventListener('click', () => {
  sfx.initAudio();
  setPush(!game.pushMode);
});

function setPush(on: boolean): void {
  if (on) selectFood(null);
  game.setPushMode(on);
  pushBtn.classList.toggle('on', on);
  if (on) {
    sfx.select();
    setHint('押したいところを長押しで、ぎゅっと詰める');
  } else if (game.mode === 'play' && !game.selected) {
    setHint('スワイプでカメラを傾けられます');
  }
}

// カテゴリのタブ
const TABS: { cat: Food['category']; label: string }[] = [
  { cat: '主食', label: 'ごはん' },
  { cat: '主菜', label: 'おかず' },
  { cat: '副菜', label: '副菜' },
  { cat: 'アクセント', label: 'その他' },
];
let currentTab: Food['category'] = '主食';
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
function setTab(cat: Food['category']): void {
  currentTab = cat;
  TABS.forEach((t, i) => tabBtns[i].classList.toggle('on', t.cat === cat));
  for (const def of FOODS) foodBtns.get(def.id)!.classList.toggle('hidden', def.category !== cat);
  tray.scrollLeft = 0;
}

for (const def of FOODS) {
  const b = document.createElement('button');
  b.className = 'food-btn';
  b.innerHTML = `<i class="cup"><i class="thumb"></i></i><span>${def.short ?? def.name}</span>`;
  b.addEventListener('click', () => {
    sfx.initAudio();
    selectFood(game.selected === def ? null : def);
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
  for (const def of FOODS) {
    const el = foodBtns.get(def.id)!.querySelector<HTMLElement>('.thumb')!;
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
        const el = foodBtns.get(def.id)!.querySelector<HTMLElement>('.thumb')!;
        el.style.backgroundImage = `url(${made.get(def.id)})`;
        el.style.backgroundSize = '100% 100%';
      }
    }, 50);
  }
}
void loadThumbs();

function setHint(msg: string): void {
  $('hint').textContent = msg;
}

function selectFood(def: FoodDef | null): void {
  game.select(def);
  if (def) pushBtn.classList.remove('on');
  for (const [id, b] of foodBtns) b.classList.toggle('on', id === def?.id);
  if (def) {
    sfx.select();
    setHint(`${def.name}：タップで置く・なぞって位置調整`);
  } else if (game.mode === 'play' && !game.pushMode) {
    setHint('スワイプでカメラを傾けられます');
  }
  updateHud();
}

function updateHud(): void {
  const n = game.placed.length;
  const c = $('count');
  c.textContent = `${n}/${CONFIG.maxFoods}`;
  c.classList.toggle('full', game.full);
  $<HTMLButtonElement>('finish').disabled = n === 0;
  $<HTMLButtonElement>('rotate').disabled = !game.selected;
  $<HTMLButtonElement>('tilt').disabled = !game.selected;
  $('rotate').querySelector('span')!.textContent = `回転 ${game.rotationDeg}°`;
  $('tilt').classList.toggle('on', game.isTilted);

  // 5色のチップ
  const defs = game.placed.map((p) => p.def);
  const shares = colorShares(defs);
  for (const c of COLORS) $(`dot-${c}`).classList.toggle('on', shares[c] >= 0.05);

  // コンボが新しく成立したら知らせる
  const counts = new Map<string, number>();
  for (const d of defs) counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
  const combos = new Set(findCombos(counts));
  for (const c of combos) {
    if (!knownCombos.has(c) && game.mode === 'play') {
      comboPop(c);
      break;
    }
  }
  knownCombos = combos;
}

let knownCombos = new Set<string>();
function comboPop(name: string): void {
  const el = $('combo');
  el.textContent = `${name}！`;
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
  sfx.combo();
}

// 置くのをやめる領域（下のトレイ）
game.cancelRect = () => document.querySelector('.bottombar')?.getBoundingClientRect() ?? null;
game.onPlaceDrag = (state) => {
  const z = $('cancel-zone');
  z.classList.toggle('show', state !== 'none');
  z.classList.toggle('hot', state === 'cancel');
};

let lastCount = 0;
game.onChange = () => {
  const n = game.placed.length;
  if (n > lastCount && game.full) toast('これ以上は入りません！');
  lastCount = n;
  updateHud();
};

$('undo').addEventListener('click', () => game.undo());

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
  game.tilt();
  updateHud();
});
$('finish').addEventListener('click', () => finish());

window.addEventListener('keydown', (e) => {
  if (game.mode !== 'play') return;
  if (e.key === 'r' || e.key === 'R') {
    game.rotate();
    updateHud();
  } else if (e.key === 't' || e.key === 'T') {
    game.tilt();
    updateHud();
  } else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) game.undo();
  else if (e.key === 'Escape') {
    selectFood(null);
    setPush(false);
  }
});

// ---------- 録画（フタが閉まるところ） ----------

let recorder: MediaRecorder | null = null;
let videoBlob: Blob | null = null;

function startRecording(): void {
  videoBlob = null;
  $<HTMLButtonElement>('save-video').disabled = true;
  if (!('MediaRecorder' in window) || !canvas.captureStream) return;
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const type = types.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return;
  try {
    const stream = canvas.captureStream(30);
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 });
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      videoBlob = chunks.length ? new Blob(chunks, { type: type.split(';')[0] }) : null;
      $<HTMLButtonElement>('save-video').disabled = !videoBlob;
    };
    rec.start();
    recorder = rec;
  } catch {
    recorder = null;
  }
}

game.onBeforeCapture = () => {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  recorder = null;
};

$('save-video').addEventListener('click', async () => {
  if (!videoBlob) return;
  const ext = videoBlob.type.includes('mp4') ? 'mp4' : 'webm';
  const file = new File([videoBlob], `bento.${ext}`, { type: videoBlob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: shareText() });
      return;
    }
  } catch {
    return; // キャンセル
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = `bento-${Date.now()}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

function finish(): void {
  setPush(false);
  if (!game.finish()) return;
  startRecording();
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
  const f = $('flash');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
  const result = scoreBento(game.evaluate());
  lastResult = result;
  const boxDef = BOXES[game.boxIndex];
  void waitFonts().then(() => {
    const cleared = theme ? theme.judge(result) : false;
    themeResult = theme ? { name: theme.name, cleared, date: todayLabel() } : null;
    // バーが伸びて、最後にシールが「ペタッ」
    const card = buildCard(photo, result, boxDef.name, themeResult, { bars: 0, label: 0 });
    const wrap = $('card-wrap');
    wrap.innerHTML = '';
    wrap.appendChild(card);
    const t0 = performance.now();
    let stamped = false;
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      const bars = Math.min(1, Math.max(0, (t - 0.25) / 0.7));
      const label = Math.min(1, Math.max(0, (t - 1.05) / 0.16));
      buildCard(photo, result, boxDef.name, themeResult, {
        bars: 1 - Math.pow(1 - bars, 3),
        label,
        canvas: card,
      });
      if (label > 0 && !stamped) {
        stamped = true;
        sfx.stamp();
        wrap.classList.remove('thud');
        void wrap.offsetWidth;
        wrap.classList.add('thud');
      }
      if (label < 1) setTimeout(step, 33);
      else setTimeout(() => card.toBlob((b) => (cardBlob = b), 'image/jpeg', 0.9), 30);
    };
    setTimeout(step, 33);
    const prev = save.best[boxDef.id] ?? 0;
    const extra: string[] = [];
    if (themeResult) extra.push(cleared ? 'お題クリア！' : `お題失敗…（${theme!.hint}）`);
    if (result.combos.length) extra.push(`コンボ：${result.combos.join('・')}`);
    const key = bookKey(result.title);
    if (!save.book[key]) extra.push('図鑑に新しく登録！');
    save.book[key] = (save.book[key] ?? 0) + 1;
    persist();
    bookLabel();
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
    cardBlob = null;
  });
};

function shareText(): string {
  const r = lastResult!;
  const t = themeResult
    ? `${themeResult.date}のお題「${themeResult.name}」${themeResult.cleared ? 'クリア！' : '失敗…'}\n`
    : '';
  return `${t}『${r.title}』${r.total}点のお弁当ができました！ ${HASHTAG}`;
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
  if (!b) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = `bento-${Date.now()}.jpg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});

$('share').addEventListener('click', async () => {
  const b = await getBlob();
  if (!b) return;
  const file = new File([b], 'bento.jpg', { type: 'image/jpeg' });
  const data: ShareData = { text: shareText(), url: pageUrl(), files: [file] };
  try {
    if (navigator.canShare?.(data)) await navigator.share(data);
    else if (navigator.share) await navigator.share({ text: shareText(), url: pageUrl() });
    else toast('この環境ではシェアできません。画像を保存してね');
  } catch {
    // キャンセル
  }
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

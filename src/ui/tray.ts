// 下のトレイ：タブ・食材のボタン・アイコン・見た目／大きさの切り替え
import * as sfx from '../audio';
import { FOOD_BY_ID, FOODS, variantOf, type FoodDef } from '../foods';
import { ATLAS_COLS, makeThumbs } from '../thumbs';
import { $ } from './dom';

/** トレイが main から借りるもの */
export interface TrayHooks {
  /** いま持っている食材の id */
  selectedId(): string | undefined;
  /** 食材を持つ（null で持つのをやめる） */
  select(def: FoodDef | null): void;
  /** 「ごはんを直す」 */
  editRice(): void;
}

let hooks: TrayHooks;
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
const tabOf = (def: FoodDef): Tab => (def.edible ? def.category : '道具');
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
    b.classList.toggle('hidden', tabOf(FOOD_BY_ID.get(id)!) !== cat);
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
  hooks.editRice();
});
tray.appendChild(riceEditBtn);

for (const def of FOODS) {
  if (def.id === 'rice') continue; // ごはんは最初の段階で詰める
  const b = document.createElement('button');
  b.className = 'food-btn';
  b.innerHTML = `<i class="cup"><i class="thumb"></i></i><span>${def.short ?? def.name}</span>`;
  b.addEventListener('click', () => {
    sfx.initAudio();
    hooks.select(hooks.selectedId() === def.id ? null : variantOf(def, chosenVariant(def.id)));
  });
  tray.appendChild(b);
  foodBtns.set(def.id, b);
}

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
        hooks.select(variantOf(def, i));
      });
      return b;
    }),
  );
}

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

/** トレイを作る（起動時に 1 回） */
export function initTray(h: TrayHooks): void {
  hooks = h;
  setTab(currentTab);
  void loadThumbs();
}

/** 持っている食材をトレイで目立たせ、見た目・大きさの切り替えを出す */
export function markTray(def: FoodDef | null): void {
  for (const [id, b] of foodBtns) b.classList.toggle('on', id === def?.id);
  showVariants(def);
}

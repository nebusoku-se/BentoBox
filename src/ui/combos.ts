// コンボ：成立したら順番に知らせ、図鑑に記録する
import * as sfx from '../audio';
import { findCombos } from '../scoring';
import type { FoodDef } from '../foods';
import { persist, save } from '../store';
import { refreshBookLabel } from './book';
import { $ } from './dom';

let burst: () => void = () => {};

/** 成立したときの粒の演出（Game から） */
export function initCombos(onBurst: () => void): void {
  burst = onBurst;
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
  burst();
  comboTimer = window.setTimeout(drainCombo, 1450);
}

/** 順番待ちのコンボと表示中の演出を止める（新しく始めるとき・タイトルへ戻るとき） */
export function resetCombos(): void {
  comboQueue.length = 0;
  clearTimeout(comboTimer);
  comboBusy = false;
  const el = $('combo');
  el.classList.remove('go');
  el.textContent = '';
}

/** 新しく詰め始めるとき */
export function newComboRound(): void {
  knownCombos = new Set();
  freshCombos.clear();
  resetCombos();
}

/** 箱の中身が変わったとき：新しく成立したコンボを知らせ、初めてのものは図鑑に載せる */
export function trackCombos(defs: FoodDef[], playing: boolean): void {
  // コンボが新しく成立したらキューに積んで順番に知らせる
  const counts = new Map<string, number>();
  for (const d of defs) counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
  const combos = new Set(findCombos(counts));
  let savedNew = false;
  for (const name of combos) {
    if (!knownCombos.has(name) && playing) {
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

/** 完成したとき：成立したコンボの回数を数える（この回で初めて見つけたものは、もう 1 回と数えてある） */
export function countFinishedCombos(names: string[]): void {
  for (const cname of names) {
    if (freshCombos.has(cname)) freshCombos.delete(cname);
    else save.combos[cname] = (save.combos[cname] ?? 0) + 1;
  }
}

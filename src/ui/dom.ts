// DOM の小道具
export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

let toastTimer = 0;
/** 画面中央に短いお知らせを出す */
export function toast(msg: string, ms = 1600): void {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
}

export function hideToast(): void {
  clearTimeout(toastTimer);
  $('toast').classList.remove('show');
}

/** CSS アニメーションを最初からかけ直す */
export function replayClass(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

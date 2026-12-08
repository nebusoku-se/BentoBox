// 通り名・コンボ図鑑の画面
import * as sfx from '../audio';
import { BOOK, COMBOS } from '../scoring';
import { save } from '../store';
import { $ } from './dom';

type BookTab = 'title' | 'combo';
let currentTab: BookTab = 'title';

function gotTitles(): number {
  return BOOK.filter((e) => save.book[e.key]).length;
}

function gotCombos(): number {
  return COMBOS.filter((c) => save.combos[c.name]).length;
}

/** タイトルの「図鑑 n/N」ボタンの表示を更新する */
export function refreshBookLabel(): void {
  const got = gotTitles() + gotCombos();
  const total = BOOK.length + COMBOS.length;
  $('open-book').textContent = `図鑑 ${got}/${total}`;
}

function renderBook(): void {
  $('book-tab-title').classList.toggle('on', currentTab === 'title');
  $('book-tab-combo').classList.toggle('on', currentTab === 'combo');
  if (currentTab === 'title') {
    $('book-count').textContent = `${gotTitles()} / ${BOOK.length}`;
    $('book-list').innerHTML = BOOK.map((e) => {
      const n = save.book[e.key] ?? 0;
      return n
        ? `<li class="got"><b>${e.key}</b><small>${n}回</small></li>`
        : `<li><b>？？？</b><small>ヒント：${e.hint}</small></li>`;
    }).join('');
  } else {
    $('book-count').textContent = `${gotCombos()} / ${COMBOS.length}`;
    $('book-list').innerHTML = COMBOS.map((c) => {
      const n = save.combos[c.name] ?? 0;
      return n
        ? `<li class="got"><b>${c.name}</b><small>${n}回</small></li>`
        : `<li><b>？？？</b><small>ヒント：${c.hint}</small></li>`;
    }).join('');
  }
}

export function initBook(): void {
  $('open-book').addEventListener('click', () => {
    sfx.select();
    renderBook();
    $('book').classList.remove('hidden');
  });
  $('book-tab-title').addEventListener('click', () => {
    if (currentTab === 'title') return;
    currentTab = 'title';
    sfx.click();
    renderBook();
  });
  $('book-tab-combo').addEventListener('click', () => {
    if (currentTab === 'combo') return;
    currentTab = 'combo';
    sfx.click();
    renderBook();
  });
  $('close-book').addEventListener('click', () => {
    sfx.click();
    $('book').classList.add('hidden');
  });
  refreshBookLabel();
}

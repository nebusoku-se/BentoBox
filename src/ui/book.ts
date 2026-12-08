// 通り名図鑑の画面
import * as sfx from '../audio';
import { BOOK } from '../scoring';
import { save } from '../store';
import { $ } from './dom';

function gotCount(): number {
  return BOOK.filter((e) => save.book[e.key]).length;
}

/** タイトルの「図鑑 n/N」ボタンの表示を更新する */
export function refreshBookLabel(): void {
  $('open-book').textContent = `図鑑 ${gotCount()}/${BOOK.length}`;
}

export function initBook(): void {
  $('open-book').addEventListener('click', () => {
    sfx.select();
    $('book-count').textContent = `${gotCount()} / ${BOOK.length}`;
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
  refreshBookLabel();
}

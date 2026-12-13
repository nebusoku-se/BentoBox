// 結果画面：カードの演出、図鑑・ベストの記録、画像の保存と投稿
import * as sfx from '../audio';
import { BOXES } from '../boxes';
import { HASHTAG } from '../card';
import { waitFonts } from '../fontwait';
import type { Game } from '../game';
import { bookKey, scoreBento, type ScoreResult } from '../scoring';
import { persist, save } from '../store';
import { refreshBookLabel } from './book';
import { showCardAnimated } from './cardAnim';
import { countFinishedCombos } from './combos';
import { $, replayClass, toast } from './dom';
import { downloadBlob } from './share';

export function initResult(game: Game): void {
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
        countFinishedCombos(result.combos);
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
}

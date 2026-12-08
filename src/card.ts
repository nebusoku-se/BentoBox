import type { ScoreResult } from './scoring';
import { FONT, FONT_DISPLAY } from './fontwait';
import { checkCanvas } from './textures';

let patternCache: HTMLCanvasElement | null = null;
/** カード背景のチェック（演出で何度も描き直すので一度だけ作る） */
function cardPattern(): HTMLCanvasElement {
  return (patternCache ??= checkCanvas(240, '#fbf1e4', 'rgba(232,180,140,0.32)'));
}

export const GAME_TITLE = 'ぽこぽこ弁当';
export const HASHTAG = '#ぽこぽこ弁当';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  size: number,
  weight = 800,
  family = FONT,
  minSize = 20,
) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    s -= 2;
  } while (ctx.measureText(text).width > maxW && s >= minSize);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxW && cur) {
      lines.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** SNS シェア用カード（3:4） */
export function buildCard(
  photo: HTMLCanvasElement,
  r: ScoreResult,
  boxName: string,
  theme: { name: string; cleared: boolean; date: string } | null = null,
  /** 演出用：bars はバーの伸び、label はシールの貼られ具合（0..1） */
  opts: { bars?: number; label?: number; canvas?: HTMLCanvasElement } = {},
): HTMLCanvasElement {
  const W = 1080;
  const H = 1440;
  const bars = opts.bars ?? 1;
  const lab = opts.label ?? 1;
  const c = opts.canvas ?? document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // 背景：チェック柄
  ctx.fillStyle = ctx.createPattern(cardPattern(), 'repeat')!;
  ctx.fillRect(0, 0, W, H);

  // 台紙（和紙）
  ctx.save();
  ctx.fillStyle = '#e6cdb4';
  rr(ctx, 28, 36, W - 56, H - 56, 22);
  ctx.fill();
  ctx.fillStyle = '#fbf8f1';
  rr(ctx, 28, 28, W - 56, H - 56, 22);
  ctx.fill();
  ctx.restore();

  // ヘッダー
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#e0784a';
  ctx.font = `400 44px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.fillText(GAME_TITLE, 70, 104);
  ctx.fillStyle = '#b09582';
  ctx.font = `700 28px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(boxName, W - 70, 100);

  // 写真
  const px = 60;
  const py = 132;
  const pw = W - 120;
  const ph = Math.round((pw * photo.height) / photo.width);
  ctx.save();
  rr(ctx, px, py, pw, ph, 30);
  ctx.clip();
  ctx.drawImage(photo, px, py, pw, ph);
  ctx.restore();

  // お題のハンコ
  if (theme) {
    ctx.save();
    ctx.translate(px + 150, py + 120);
    ctx.rotate(-0.18);
    const ks = 1 + (1 - lab) * 1.2;
    ctx.scale(ks, ks);
    const col = theme.cleared ? '#e5533d' : '#8f8378';
    ctx.globalAlpha = 0.92 * lab;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.arc(0, 0, 104, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText(`${theme.date}のお題`, 0, -40);
    fitText(ctx, theme.name, 128, 26, 800, FONT, 12);
    ctx.fillText(theme.name, 0, -6);
    ctx.font = `800 46px ${FONT}`;
    ctx.fillText(theme.cleared ? 'クリア' : 'おしい', 0, 50);
    ctx.restore();
  }

  // スーパーのお弁当ラベル風シール
  ctx.save();
  ctx.translate(W - 250, py + ph - 70);
  ctx.rotate(-0.07);
  const kl = 1 + (1 - lab) * 0.9;
  ctx.scale(kl, kl);
  ctx.globalAlpha = lab;
  const lw = 340;
  const lh = 220;
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#ffffff';
  rr(ctx, -lw / 2, -lh / 2, lw, lh, 18);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#e5533d';
  ctx.save();
  rr(ctx, -lw / 2, -lh / 2, lw, lh, 18);
  ctx.clip();
  ctx.fillRect(-lw / 2, -lh / 2, lw, 54);
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.font = `800 30px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('総合評価', 0, -lh / 2 + 39);
  ctx.fillStyle = '#e5533d';
  ctx.font = `400 112px ${FONT_DISPLAY}`;
  const num = String(r.total);
  const nw = ctx.measureText(num).width;
  ctx.font = `800 44px ${FONT}`;
  const uw = ctx.measureText('点').width;
  const sx = -(nw + uw + 6) / 2;
  ctx.textAlign = 'left';
  ctx.font = `400 112px ${FONT_DISPLAY}`;
  ctx.fillText(num, sx, 62);
  ctx.font = `800 44px ${FONT}`;
  ctx.fillText('点', sx + nw + 6, 60);
  ctx.fillStyle = '#9a8a80';
  ctx.font = `700 19px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('本日中にお召し上がりください', 0, lh / 2 - 18);
  ctx.restore();

  // 通り名
  let y = py + ph + 92;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5a3e2b';
  fitText(ctx, `『${r.title}』`, W - 140, 62, 400, FONT_DISPLAY);
  ctx.fillText(`『${r.title}』`, W / 2, y);

  // 講評
  y += 58;
  ctx.fillStyle = '#8a6f5a';
  ctx.font = `700 32px ${FONT}`;
  for (const line of wrap(ctx, r.comment, W - 180).slice(0, 2)) {
    ctx.fillText(line, W / 2, y);
    y += 44;
  }

  // 4項目のバー
  const rows: [string, number, string][] = [
    ['栄養', r.nutrition, '#7cc36b'],
    ['おいしさ', r.taste, '#f0a04b'],
    ['色合い', r.color, '#e86a5a'],
    ['詰込み度', r.packing, '#6aa8e0'],
  ];
  y = Math.max(y + 14, H - 64 - rows.length * 62 - 50);
  for (const [label, v, col] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5a3e2b';
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(label, 110, y + 24);
    ctx.fillStyle = '#f1e4d6';
    rr(ctx, 290, y, 560, 30, 15);
    ctx.fill();
    const bw = (560 * v * bars) / 25;
    if (bw > 0.5) {
      ctx.fillStyle = col;
      rr(ctx, 290, y, Math.max(24, bw), 30, 15);
      ctx.fill();
    }
    ctx.fillStyle = '#5a3e2b';
    ctx.textAlign = 'right';
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`${Math.round(v * bars)}/25`, W - 100, y + 26);
    y += 62;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#c9a68a';
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(HASHTAG, W / 2, H - 62);
  return c;
}

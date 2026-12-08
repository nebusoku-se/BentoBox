import * as THREE from 'three';

function canvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  srgb = true,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** 疑似乱数（見た目を毎回同じにするため） */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function woodTexture(): THREE.CanvasTexture {
  return canvasTex(512, 512, (ctx) => {
    const r = rng(7);
    ctx.fillStyle = '#e9cb9f';
    ctx.fillRect(0, 0, 512, 512);
    // 板ごとに少し色を変える
    for (let p = 0; p < 4; p++) {
      ctx.fillStyle = `rgba(${200 + r() * 30},${160 + r() * 25},${110 + r() * 20},0.25)`;
      ctx.fillRect(0, p * 128, 512, 128);
    }
    // 木目
    for (let i = 0; i < 70; i++) {
      const y0 = r() * 512;
      const amp = 2 + r() * 6;
      const f = 0.004 + r() * 0.01;
      const ph = r() * 10;
      ctx.strokeStyle = `rgba(160,110,60,${0.06 + r() * 0.12})`;
      ctx.lineWidth = 0.8 + r() * 2.2;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 8) {
        const y = y0 + Math.sin(x * f * 6.28 + ph) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 板の継ぎ目
    ctx.fillStyle = 'rgba(140,95,55,0.35)';
    for (let p = 1; p <= 4; p++) ctx.fillRect(0, p * 128 - 1, 512, 2);
  });
}

export function spiralTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#f9d65a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#e8ad35';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 7; a += 0.05) {
      const rr = 6 + a * 5.2;
      const x = 128 + Math.cos(a) * rr * 1.08;
      const y = 128 + Math.sin(a) * rr * 0.92;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,170,0.6)';
    ctx.lineWidth = 3;
    ctx.stroke();
  });
}

export function salmonTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#f2875a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255,214,190,0.85)';
    ctx.lineWidth = 6;
    for (let i = -6; i < 14; i++) {
      ctx.beginPath();
      for (let y = 0; y <= 256; y += 8) {
        const x = i * 26 + y * 0.45 + Math.sin(y * 0.04) * 8;
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 焼き目
    const r = rng(11);
    for (let i = 0; i < 26; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(150,70,30,0.45)');
      g.addColorStop(1, 'rgba(150,70,30,0)');
      ctx.save();
      ctx.translate(r() * 256, r() * 256);
      ctx.scale(10 + r() * 22, 6 + r() * 12);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

export function woodBandTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const r = rng(21);
    ctx.fillStyle = '#dcae73';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) {
      const x = r() * 256;
      ctx.strokeStyle = `rgba(150,95,45,${0.08 + r() * 0.15})`;
      ctx.lineWidth = 1 + r() * 2.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + r() * 8 - 4, 85, x + r() * 8 - 4, 170, x + r() * 6 - 3, 256);
      ctx.stroke();
    }
  });
}

/**
 * 豆絞り（藍地に白い水玉。手ぬぐいの定番柄）。タイル状に繰り返せる。
 * 染めのにじみが出るよう、水玉のふちを少しぼかし、布目をうっすら入れる
 */
export function mameCanvas(bg: string, dot: string, size = 256, n = 4): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  // 布目
  const r = rng(5);
  for (let i = 0; i < size; i += 2) {
    ctx.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.025})`;
    ctx.fillRect(0, i, size, 1);
    ctx.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`;
    ctx.fillRect(i, 0, 1, size);
  }
  const cell = size / n;
  const rad = cell * 0.2;
  for (let j = -1; j <= n; j++) {
    for (let i = -1; i <= n; i++) {
      const x = (i + (j % 2 === 0 ? 0.25 : 0.75)) * cell;
      const y = (j + 0.5) * cell;
      const g = ctx.createRadialGradient(x, y, rad * 0.6, x, y, rad * 1.08);
      g.addColorStop(0, dot);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c;
}

export function furoshikiTexture(): THREE.CanvasTexture {
  const c = mameCanvas('#2b4c86', 'rgba(250,247,238,1)', 256, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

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

/** ベージュのギンガムチェック（タイル状に繰り返せる） */
export function checkCanvas(
  size = 256,
  base = '#fbf5ec',
  stripe = 'rgba(205,165,130,0.42)',
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = stripe;
  ctx.fillRect(0, 0, size / 2, size);
  ctx.fillRect(0, 0, size, size / 2);
  // 布目
  const r = rng(3);
  for (let i = 0; i < size * 10; i++) {
    ctx.fillStyle = `rgba(255,255,255,${r() * 0.18})`;
    ctx.fillRect(r() * size, r() * size, 2, 1);
    ctx.fillStyle = `rgba(120,80,50,${r() * 0.06})`;
    ctx.fillRect(r() * size, r() * size, 1, 2);
  }
  return c;
}

export function furoshikiTexture(): THREE.CanvasTexture {
  const c = checkCanvas();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** いちごの表面（ヘタ側の淡いグラデーション＋はみ出さない種模様） */
export function strawberryTexture(): THREE.CanvasTexture {
  return canvasTex(512, 256, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#f3b7ad');
    grad.addColorStop(0.16, '#eb4343');
    grad.addColorStop(0.55, '#de232d');
    grad.addColorStop(1, '#ba1620');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // 千鳥状に小さな種を描く（UV の上がヘタ、下が先端）
    const rows = 9;
    const cols = 16;
    for (let r = 1; r < rows; r++) {
      const v = r / rows;
      const y = v * 256;
      const count = r >= rows - 1 ? Math.floor(cols * 0.6) : cols;
      const offset = (r % 2) * 0.5;
      for (let c = 0; c < count; c++) {
        const x = (((c + offset) / count) * 512) % 512;
        const rx = 2.6;
        const ry = 4.2;
        // わずかな凹みの影
        ctx.fillStyle = 'rgba(110, 10, 18, 0.35)';
        ctx.beginPath();
        ctx.ellipse(x, y + 1.2, rx + 1.2, ry + 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
        // 種の粒（淡いクリーム黄）
        ctx.fillStyle = '#f5df9c';
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** 焼き海苔の繊維テクスチャ */
export function noriTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const r = rng(77);
    ctx.fillStyle = '#18241b';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const len = 6 + r() * 18;
      const a = r() * Math.PI;
      ctx.strokeStyle =
        r() > 0.45
          ? `rgba(42, 68, 44, ${0.18 + r() * 0.25})`
          : `rgba(10, 16, 12, ${0.25 + r() * 0.3})`;
      ctx.lineWidth = 0.8 + r() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  });
}

/** サクサク揚げ衣・パン粉テクスチャ（唐揚げ・エビフライ・コロッケ用） */
export function friedTextures(
  baseColor: string,
  crispColor: string,
  lightColor: string,
  seed = 19,
): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const flakes: { x: number; y: number; a: number; w: number; h: number; t: number }[] = [];
  const r = rng(seed);
  for (let i = 0; i < 520; i++) {
    flakes.push({
      x: r() * 256,
      y: r() * 256,
      a: r() * Math.PI,
      w: 3 + r() * 7,
      h: 2 + r() * 4.5,
      t: r(),
    });
  }
  const map = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, 256, 256);
    for (const f of flakes) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.fillStyle = f.t < 0.4 ? crispColor : f.t < 0.78 ? baseColor : lightColor;
      ctx.globalAlpha = 0.35 + (f.t % 0.35);
      ctx.beginPath();
      ctx.ellipse(0, 0, f.w, f.h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
  const bump = canvasTex(
    256,
    256,
    (ctx) => {
      ctx.fillStyle = '#707070';
      ctx.fillRect(0, 0, 256, 256);
      for (const f of flakes) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.a);
        const v = Math.round(120 + f.t * 135);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, f.w, f.h, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },
    false,
  );
  map.repeat.set(2, 2);
  bump.repeat.set(2, 2);
  return { map, bump };
}

/** 卵焼きの外側の焼き目テクスチャ */
export function tamagoSkinTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const r = rng(31);
    ctx.fillStyle = '#fad859';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 38; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(196, 120, 32, ${0.22 + r() * 0.28})`);
      g.addColorStop(0.65, `rgba(218, 152, 48, ${0.12 + r() * 0.14})`);
      g.addColorStop(1, 'rgba(218, 152, 48, 0)');
      ctx.save();
      ctx.translate(r() * 256, r() * 256);
      ctx.rotate(r() * Math.PI);
      ctx.scale(14 + r() * 34, 8 + r() * 20);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

/**
 * 焼き鮭の切り身の身（上から見た模様）。outline は切り身の輪郭（x, z、cm）、
 * skin はそのうち皮側の線。span cm 四方を 1 枚に描く（UV は x / span + 0.5, z / span + 0.5）
 */
export function grilledSalmonTexture(
  outline: [number, number][],
  skin: [number, number][],
  span: number,
  skinUV: [number, number],
  sideUV: [number, number],
): THREE.CanvasTexture {
  const S = 512;
  const px = (x: number) => (x / span + 0.5) * S;
  // CanvasTexture は上下が反転して貼られるので、z が大きいほど上に描く
  const pz = (z: number) => (0.5 - z / span) * S;
  const path = (ctx: CanvasRenderingContext2D, pts: [number, number][], close: boolean) => {
    ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(px(x), pz(z)) : ctx.moveTo(px(x), pz(z))));
    if (close) ctx.closePath();
  };
  return canvasTex(S, S, (ctx) => {
    const r = rng(91);
    // 焼けた身：ややくすんだサーモンピンク（腹側ほど明るい）
    const g = ctx.createLinearGradient(0, pz(-2), 0, pz(2));
    g.addColorStop(0, '#d9733f');
    g.addColorStop(0.5, '#e8884f');
    g.addColorStop(1, '#efa064');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // 身の筋（白っぽい脂の線）：皮側から腹側へ、ゆるい弧
    ctx.lineCap = 'round';
    for (let k = 0; k < 11; k++) {
      const x0 = -3.2 + k * 0.62 + (r() - 0.5) * 0.2;
      ctx.strokeStyle = `rgba(252, 222, 186, ${0.3 + r() * 0.15})`;
      ctx.lineWidth = 1.3 + r() * 0.9;
      ctx.beginPath();
      ctx.moveTo(px(x0), pz(-1.8));
      // 途中で向きが変わる、ゆるい「く」の字
      ctx.quadraticCurveTo(px(x0 + 0.7), pz(-0.2), px(x0 + 0.1), pz(0.6));
      ctx.quadraticCurveTo(px(x0 - 0.4), pz(1.3), px(x0 - 0.1), pz(2.0));
      ctx.stroke();
    }
    // 焼き色：ふちほど香ばしく
    ctx.save();
    ctx.filter = 'blur(7px)';
    ctx.strokeStyle = 'rgba(132, 66, 26, 0.75)';
    ctx.lineWidth = 40;
    path(ctx, outline, true);
    ctx.stroke();
    ctx.restore();
    // 皮のすぐ内側の濃い身（血合い）と、上から見える皮のふち
    ctx.save();
    ctx.filter = 'blur(3px)';
    ctx.strokeStyle = 'rgba(120, 66, 56, 0.7)';
    ctx.lineWidth = 18;
    path(
      ctx,
      skin.map(([x, z]) => [x, z + 0.42]),
      false,
    );
    ctx.stroke();
    ctx.filter = 'blur(1px)';
    ctx.strokeStyle = 'rgba(96, 98, 106, 0.95)';
    ctx.lineWidth = 16;
    path(
      ctx,
      skin.map(([x, z]) => [x, z + 0.05]),
      false,
    );
    ctx.stroke();
    ctx.strokeStyle = 'rgba(190, 194, 200, 0.6)';
    ctx.lineWidth = 4;
    path(
      ctx,
      skin.map(([x, z]) => [x, z + 0.1]),
      false,
    );
    ctx.stroke();
    ctx.restore();
    // ところどころの焼きむらと焦げ
    for (let i = 0; i < 46; i++) {
      const x = (r() - 0.5) * 6;
      const z = (r() - 0.5) * 3;
      const rad = 12 + r() * 30;
      const gr = ctx.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), rad);
      gr.addColorStop(0, `rgba(150, 76, 30, ${0.25 + r() * 0.3})`);
      gr.addColorStop(1, 'rgba(160, 88, 40, 0)');
      ctx.fillStyle = gr;
      ctx.fillRect(px(x) - rad, pz(z) - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(70, 38, 22, ${0.35 + r() * 0.3})`;
      ctx.beginPath();
      ctx.arc(px((r() - 0.5) * 6), pz((r() - 0.5) * 3), 1.5 + r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 皮と側面の色見本（輪郭の外。形の側から、この点の色を使う）
    const sw = (uv: [number, number], fill: string | CanvasGradient) => {
      const cx = uv[0] * S;
      const cy = (1 - uv[1]) * S;
      ctx.fillStyle = fill;
      ctx.fillRect(cx - 12, cy - 14, 24, 28);
    };
    ctx.filter = 'none';
    sw(sideUV, '#e08a58');
    sw(skinUV, '#6f7178');
  });
}

/** 焼き鮭の皮（銀色のうろこ感＋香ばしい焦げ目） */
export function salmonSkinTexture(): THREE.CanvasTexture {
  return canvasTex(256, 128, (ctx) => {
    const r = rng(53);
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#5a5c63');
    grad.addColorStop(0.5, '#9ea4ad');
    grad.addColorStop(1, '#686460');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    // 細かな鱗の網目
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y <= 128; y += 12) {
      for (let x = 0; x <= 256; x += 14) {
        ctx.beginPath();
        ctx.arc(x + ((y / 12) % 2) * 7, y, 7, 0, Math.PI);
        ctx.stroke();
      }
    }
    // 焦げ目
    for (let i = 0; i < 18; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(55, 32, 18, 0.55)');
      g.addColorStop(1, 'rgba(55, 32, 18, 0)');
      ctx.save();
      ctx.translate(r() * 256, r() * 128);
      ctx.scale(10 + r() * 24, 6 + r() * 14);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

/** ハンバーグのこんがり焼き目と肉粒テクスチャ */
export function hamburgTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    const r = rng(63);
    ctx.fillStyle = '#7d4425';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle =
        r() > 0.5
          ? `rgba(60, 26, 12, ${0.18 + r() * 0.28})`
          : `rgba(155, 92, 52, ${0.15 + r() * 0.22})`;
      ctx.beginPath();
      ctx.arc(r() * 256, r() * 256, 1.5 + r() * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // 焦げ目の焼き痕
    for (let i = 0; i < 16; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(42, 16, 8, 0.45)');
      g.addColorStop(1, 'rgba(42, 16, 8, 0)');
      ctx.save();
      ctx.translate(r() * 256, r() * 256);
      ctx.scale(14 + r() * 28, 10 + r() * 18);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
}

/** ごはんの表面（米粒を敷き詰めた模様）。凹凸にも使う */
export function riceTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#efe8da';
    ctx.fillRect(0, 0, 256, 256);
    const r = rng(17);
    // 米粒：細長い楕円をすき間なく重ねる（端は反対側にも描いてつなぎ目を消す）
    for (let i = 0; i < 520; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const a = r() * Math.PI;
      const w = 7 + r() * 3;
      const h = 3.6 + r() * 1.4;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          const cx = x + ox;
          const cy = y + oy;
          if (cx < -12 || cx > 268 || cy < -12 || cy > 268) continue;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a);
          const g = ctx.createRadialGradient(-1, -1, 0, 0, 0, w);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.7, '#fbf8f1');
          g.addColorStop(1, '#ddd3c1');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  });
}

// お弁当屋さんの定番：のり弁・揚げ物・肉のおかずなど
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { friedTextures, noriTexture } from '../textures';
import {
  memo,
  std,
  glossy,
  mesh,
  group,
  bumpify,
  boxUV,
  denseRoundedBox,
  puckGeo,
  type FoodDef,
} from './kit';

/** 揚げ衣の色ムラ（こんがり色と、揚げ色の濃いところ） */
function friedColors(
  g: THREE.BufferGeometry,
  light: string,
  dark: string,
  extent: [number, number],
  speck?: { color: string; rate: number },
): THREE.BufferGeometry {
  const p = g.attributes.position;
  const a = new THREE.Color(light);
  const b = new THREE.Color(dark);
  const sp = speck ? new THREE.Color(speck.color) : null;
  const c = new THREE.Color();
  const cols: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const edge = THREE.MathUtils.clamp(Math.hypot(x / extent[0], z / extent[1]), 0, 1);
    const grain = 0.5 + 0.5 * Math.sin(x * 5.1 - z * 4.3) * Math.cos(y * 6.2 + x * 3.1);
    c.copy(a).lerp(b, THREE.MathUtils.clamp(edge * 0.4 + grain * 0.35, 0, 1));
    if (sp && speck) {
      // 青のりの粒：ところどころ緑の点
      const h = Math.sin(x * 91.7 + y * 47.3 + z * 63.1) * 43758.5;
      if (h - Math.floor(h) < speck.rate) c.copy(sp);
    }
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

/** 薄切り肉 1 枚：波打った薄い板。脂のすじを明るく、焼き色を濃く */
function meatSlice(
  w: number,
  d: number,
  seed: number,
  colors: { meat: string; dark: string; fat: string },
): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = denseRoundedBox(w, 0.22, d, 0.1, 0.16);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const wave = 0.22 * Math.sin(x * 2.1 + seed) + 0.12 * Math.sin(z * 2.7 + seed * 1.7);
    p.setY(i, p.getY(i) + wave);
  }
  g = bumpify(g, 0.04, 4, 0.02, seed);
  const q = g.attributes.position;
  const meat = new THREE.Color(colors.meat);
  const dark = new THREE.Color(colors.dark);
  const fat = new THREE.Color(colors.fat);
  const c = new THREE.Color();
  const cols: number[] = [];
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i);
    const z = q.getZ(i);
    const sear = 0.5 + 0.5 * Math.sin(x * 6.3 + seed) * Math.sin(z * 5.1 - seed);
    const streak = Math.pow(Math.max(0, Math.sin(z * 3.3 + x * 0.6 + seed * 2)), 10);
    const rim = THREE.MathUtils.smoothstep(Math.abs(z) / (d / 2), 0.78, 1);
    c.copy(meat)
      .lerp(dark, sear * 0.6)
      .lerp(fat, Math.max(streak * 0.8, rim * 0.55));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

/** 薄切り肉を 3 枚、少しずらして重ねた山 */
function meatPile(key: string, colors: { meat: string; dark: string; fat: string }) {
  return memo(key, () => {
    const parts: THREE.BufferGeometry[] = [];
    const lay: [number, number, number, number][] = [
      [-0.5, -0.1, -0.35, 0.15],
      [0.45, 0.12, 0.3, -0.25],
      [0, 0.34, 0, 0.4],
    ];
    lay.forEach(([x, y, z, a], i) => {
      const s = meatSlice(3.6, 2.3, i * 2.3 + 1, colors);
      s.rotateY(a);
      s.translate(x, y, z);
      parts.push(s);
    });
    return mergeGeometries(parts);
  });
}

/** 白ごまを散らす */
function sesame(key: string, n: number, w: number, d: number, y: number) {
  return memo(key, () => {
    const parts: THREE.BufferGeometry[] = [];
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const s = new THREE.SphereGeometry(0.07, 6, 4);
      s.scale(1.6, 0.6, 1);
      s.rotateY(rnd() * Math.PI);
      s.translate((rnd() - 0.5) * w, y + rnd() * 0.15, (rnd() - 0.5) * d);
      parts.push(s);
    }
    return mergeGeometries(parts);
  });
}

/** 切り分けた肉や揚げ物の 1 切れ（衣・皮つき）と、その切り口 */
function slices(
  key: string,
  n: number,
  size: [number, number, number],
  coat: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
) {
  return memo(key, () => {
    const [w, h, d] = size;
    const body: THREE.BufferGeometry[] = [];
    const faces: THREE.BufferGeometry[] = [];
    // 切った順にドミノのように少し倒して並べる → 切り口が上から見える
    const tilt = 0.55;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * (w * 1.3 + 0.1);
      const b = coat(bumpify(denseRoundedBox(w, h, d, 0.25, 0.15), 0.06, 3.5, 0.04, i + 40));
      b.rotateZ(tilt);
      b.translate(x, 0, 0);
      body.push(b);
      // 切り口（右側の面）：衣の内側に見える白っぽい身
      // 衣のでこぼこが突き抜けないよう、少し外に出す
      const f = new THREE.PlaneGeometry(d * 0.82, h * 0.74);
      f.rotateY(Math.PI / 2);
      f.translate(w / 2 + 0.11, 0, 0);
      f.rotateZ(tilt);
      f.translate(x, 0, 0);
      faces.push(f);
    }
    return { body: mergeGeometries(body), face: mergeGeometries(faces) };
  });
}

/** 決まった並びの乱数（同じ見た目を毎回作れるように） */
function rng(seed: number) {
  let x = seed;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}

/** ふんわり盛った細いすじ（パスタ・キャベツ・紅しょうがなど） */
function strands(
  key: string,
  o: { n: number; r: number; h: number; thick: number; len: number; seed: number },
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < o.n; i++) {
      const pts: THREE.Vector3[] = [];
      let a = rnd() * Math.PI * 2;
      let rr = Math.sqrt(rnd()) * o.r;
      const steps = 5;
      for (let k = 0; k < steps; k++) {
        // 山の形：真ん中ほど高く
        const y = o.h * (1 - (rr / o.r) ** 2) * (0.35 + 0.65 * rnd()) - o.h * 0.35;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr));
        a += ((rnd() - 0.5) * o.len) / Math.max(0.4, rr);
        rr = THREE.MathUtils.clamp(rr + (rnd() - 0.5) * o.len * 0.8, 0.1, o.r);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      parts.push(new THREE.TubeGeometry(curve, 28, o.thick, 5, false));
    }
    return mergeGeometries(parts);
  });
}

/** 小さなかけらを山に盛る（漬物・具の粒） */
function bits(
  key: string,
  o: { n: number; r: number; h: number; size: number; seed: number },
  make: (rnd: () => number) => THREE.BufferGeometry,
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < o.n; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * o.r;
      const g = make(rnd);
      g.scale(o.size, o.size, o.size);
      g.rotateX(rnd() * Math.PI);
      g.rotateY(rnd() * Math.PI);
      const y = o.h * (1 - (rr / o.r) ** 2) * (0.4 + 0.6 * rnd()) - o.h * 0.4;
      g.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
      for (const k of Object.keys(g.attributes))
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    return mergeGeometries(parts);
  });
}

/** 半球の山の高さ（底は y = -h/2）。d は真ん中からの距離 */
const domeY = (r: number, h: number, d: number) =>
  -h / 2 + h * Math.sqrt(Math.max(0, 1 - (Math.min(d, r) / r) ** 2));

/** 盛り付けの芯になる山（すじの間から下が透けて見えないように） */
function domeCore(key: string, r: number, h: number, sz: number, seed: number) {
  return memo(key, () => {
    const g = new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    // すじより少し小さく低く（ふちの下からのぞかないように）
    g.scale(r * 0.88, h * 0.92, r * 0.88);
    g.translate(0, -h / 2, 0);
    const b = bumpify(g, 0.04, 3, 0.03, seed);
    b.scale(1, 1, sz);
    return b;
  });
}

/**
 * 山の表面に沿わせた細いすじ（パスタ・千切りキャベツ）。
 * swirl ならフォークで巻いたように山のまわりをめぐり、そうでなければ向きばらばらに散る
 */
function surfaceStrands(
  key: string,
  o: {
    n: number;
    r: number;
    h: number;
    sz: number;
    thick: number;
    len: number;
    seed: number;
    swirl: boolean;
  },
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    const steps = 9;
    for (let i = 0; i < o.n; i++) {
      const a0 = rnd() * Math.PI * 2;
      const r0 = Math.sqrt(rnd()) * o.r * 0.95;
      let x = Math.cos(a0) * r0;
      let z = Math.sin(a0) * r0;
      let dir = rnd() * Math.PI * 2;
      const sgn = rnd() < 0.5 ? -1 : 1;
      // すじごとに少しずつ高さを変えて、重なりの厚みを出す
      const lift = o.thick * (0.9 + rnd() * 2.5);
      const step = o.len / steps;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= steps; k++) {
        const d = Math.hypot(x, z);
        pts.push(new THREE.Vector3(x, domeY(o.r, o.h, d) + lift, z));
        if (o.swirl) {
          // 真ん中のまわりをめぐる向き（少しずつ外や内へずれる）
          const a = Math.atan2(z, x) + (sgn * step) / Math.max(d, 0.35);
          const nr = THREE.MathUtils.clamp(d + (rnd() - 0.5) * step * 0.5, 0.1, o.r * 0.98);
          x = Math.cos(a) * nr;
          z = Math.sin(a) * nr;
        } else {
          dir += (rnd() - 0.5) * 0.9;
          x += Math.cos(dir) * step;
          z += Math.sin(dir) * step;
          const nd = Math.hypot(x, z);
          if (nd > o.r * 0.98) {
            x *= (o.r * 0.98) / nd;
            z *= (o.r * 0.98) / nd;
            dir += Math.PI * 0.6;
          }
        }
      }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps * 4, o.thick, 5));
    }
    const g = mergeGeometries(parts);
    g.scale(1, 1, o.sz);
    return g;
  });
}

/** 山の表面に具を置く（表面の向きに合わせて寝かせる） */
function onDome(
  key: string,
  o: { n: number; r: number; h: number; sz: number; seed: number; lift: number },
  make: (rnd: () => number) => THREE.BufferGeometry,
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < o.n; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * o.r * 0.8;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const y = domeY(o.r, o.h, rr);
      // 楕円体の表面の向き
      const n = new THREE.Vector3(x / o.r ** 2, (y + o.h / 2) / o.h ** 2, z / o.r ** 2).normalize();
      const g = make(rnd);
      g.rotateY(rnd() * Math.PI * 2);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, n));
      g.translate(x + n.x * o.lift, y + n.y * o.lift, z + n.z * o.lift);
      for (const k of Object.keys(g.attributes))
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    const g = mergeGeometries(parts);
    g.scale(1, 1, o.sz);
    return g;
  });
}

/** 漬物など小さな山の定義 */
function pickle(
  id: string,
  name: string,
  colors: FoodDef['colors'],
  pitch: number,
  look: () => THREE.Object3D,
): FoodDef {
  return {
    id,
    name,
    category: 'アクセント',
    nutri: {},
    colors,
    amount: 0.2,
    edible: true,
    mass: 0.25,
    pitch,
    shapes: () => [{ kind: 'cyl', rt: 0.75, rb: 1.05, h: 0.7, seg: 10 }],
    build: () => group(look()),
  };
}

const vcol = (key: string, roughness: number) =>
  memo(key, () => std('#ffffff', roughness, { vertexColors: true }));

/** 白身フライの衣（w × h × d、片側を少し細くした切り身の形） */
function fishfryGeo(key: string, w: number, h: number, d: number) {
  return memo(key, () => {
    let b: THREE.BufferGeometry = denseRoundedBox(w, h, d, 0.5, 0.2);
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, p.getZ(i) * (1 - ((x + w / 2) / w) * 0.24));
    }
    b = boxUV(bumpify(b, 0.08, 3.4, 0.06, 21), 0.25);
    return friedColors(b, '#fff3de', '#c98849', [w / 2, d / 2]);
  });
}

const fishfryMat = () =>
  memo('m.fishfry', () => {
    const { map, bump } = friedTextures('#e7ad55', '#b66d26', '#f7d899', 41);
    return std('#ffffff', 0.82, { map, bumpMap: bump, bumpScale: 0.45, vertexColors: true });
  });

const tonkatsuMat = () =>
  memo('m.tonkatsu', () => {
    const { map, bump } = friedTextures('#e5a548', '#a8601e', '#f5d494', 43);
    return std('#ffffff', 0.85, { map, bumpMap: bump, bumpScale: 0.5, vertexColors: true });
  });

/** 照り焼きのたれ：上の皮ほど濃く照りがある（top は皮の高さ） */
function teriyakiGlaze(g: THREE.BufferGeometry, top: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  const skin = new THREE.Color('#6a2c0c');
  const side = new THREE.Color('#b06a2e');
  const c = new THREE.Color();
  const cols: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const k = THREE.MathUtils.smoothstep(p.getY(i), -0.5, top);
    c.copy(side).lerp(skin, k);
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

const teriyakiMat = () =>
  memo(
    'm.teriyaki',
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      }),
  );

export const BENTOYA: FoodDef[] = [
  {
    id: 'nori',
    name: 'のり',
    category: '主食',
    nutri: {},
    colors: {},
    amount: 0,
    edible: true,
    mass: 0.1,
    pitch: 1.2,
    // 薄すぎると床を突き抜けるので、当たり判定は少し厚め。見た目は判定の真ん中（上に重い物が乗って少し沈んでも、ごはんに埋もれない）
    shapes: () => [{ kind: 'box', half: [3.2, 0.09, 2.2] }],
    build: () => {
      const g = memo('g.norisheet', () => {
        const p = new THREE.PlaneGeometry(6.4, 4.4, 40, 28);
        p.rotateX(-Math.PI / 2);
        const a = p.attributes.position;
        const cols: number[] = [];
        const base = new THREE.Color('#1d2b1c');
        const hi = new THREE.Color('#34492c');
        const c = new THREE.Color();
        for (let i = 0; i < a.count; i++) {
          const x = a.getX(i);
          const z = a.getZ(i);
          // ごはんに貼りついた、わずかなしわ
          a.setY(i, 0.07 + 0.03 * Math.sin(x * 2.3 + z * 1.1) * Math.sin(z * 3.1 - x * 0.7));
          const k = 0.5 + 0.5 * Math.sin(x * 9.1 + z * 7.3) * Math.sin(z * 11.7 - x * 5.3);
          c.copy(base).lerp(hi, k * 0.6);
          cols.push(c.r, c.g, c.b);
        }
        p.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        p.computeVertexNormals();
        return p;
      });
      return group(
        mesh(
          g,
          memo('m.norisheet', () => {
            const map = noriTexture();
            map.repeat.set(2, 1.5);
            // 色は海苔の模様に任せる（頂点色も濃い緑なので、掛け合わせると真っ黒になる）
            return std('#ffffff', 0.44, { map, side: THREE.DoubleSide });
          }),
        ),
      );
    },
  },
  {
    id: 'fishfry',
    name: '白身フライ',
    short: '白身フライ',
    category: '主菜',
    nutri: { main: 0.8 },
    colors: { brown: 1 },
    amount: 0.9,
    edible: true,
    mass: 1.3,
    pitch: 0.95,
    shapes: () => [{ kind: 'box', half: [2.4, 0.6, 1.55] }],
    variants: [
      { label: 'ふつう' },
      {
        // のり弁の主役になる、箱の端から端まであるような大きな白身フライ
        label: '大きめ',
        weight: 2.2,
        shapes: () => [{ kind: 'box', half: [4.3, 0.65, 1.95] }],
        build: () => group(mesh(fishfryGeo('g.fishfry_big', 8.6, 1.3, 3.9), fishfryMat())),
      },
    ],
    build: () => group(mesh(fishfryGeo('g.fishfry', 4.8, 1.2, 3.1), fishfryMat())),
  },
  {
    id: 'chikuwaten',
    name: 'ちくわ天',
    category: '主菜',
    nutri: { main: 0.5 },
    colors: { yellow: 0.7, green: 0.3 },
    amount: 0.7,
    edible: true,
    mass: 0.7,
    pitch: 1.0,
    shapes: () => [{ kind: 'box', half: [2.5, 0.75, 0.85] }],
    build: () => {
      const g = memo('g.chikuwaten', () => {
        // 衣のついたちくわ 1 本を半分に切ったもの（磯辺揚げ）
        // 長さ方向にも細かく分けた丸棒（色の粒が筋にならないように）
        const prof: THREE.Vector2[] = [];
        for (let i = 0; i <= 48; i++) {
          const t = i / 48;
          const y = -2.5 + t * 5;
          const e = Math.min(1, (2.5 - Math.abs(y)) / 0.8);
          prof.push(new THREE.Vector2(0.82 * Math.sqrt(Math.max(0.0001, e * (2 - e))), y));
        }
        const c = new THREE.LatheGeometry(prof, 36);
        c.rotateZ(Math.PI / 2);
        c.scale(1, 0.9, 1);
        const b = bumpify(c, 0.1, 3.8, 0.05, 31);
        return friedColors(b, '#f0c766', '#c98b2c', [2.5, 0.9], { color: '#3d6b23', rate: 0.07 });
      });
      return group(mesh(g, vcol('m.chikuwaten', 0.8)));
    },
  },
  {
    id: 'yakiniku',
    name: '焼肉',
    category: '主菜',
    nutri: { main: 1.0 },
    colors: { brown: 1 },
    amount: 1.0,
    edible: true,
    mass: 1.2,
    pitch: 0.85,
    shapes: () => [{ kind: 'box', half: [2.2, 0.5, 1.6], pos: [0, 0.1, 0] }],
    build: () =>
      group(
        mesh(
          meatPile('g.yakiniku', { meat: '#6a3318', dark: '#3b1a0b', fat: '#a8683a' }),
          memo(
            'm.yakiniku',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.35,
                clearcoat: 0.9,
                clearcoatRoughness: 0.2,
              }),
          ),
        ),
        mesh(
          sesame('g.yakiniku_sesame', 26, 3.4, 2.2, 0.55),
          memo('m.sesame', () => std('#f3ead3', 0.5)),
        ),
      ),
  },
  {
    id: 'shogayaki',
    name: 'しょうが焼き',
    category: '主菜',
    nutri: { main: 1.0 },
    colors: { brown: 0.9, white: 0.1 },
    amount: 1.0,
    edible: true,
    mass: 1.2,
    pitch: 0.85,
    shapes: () => [{ kind: 'box', half: [2.2, 0.5, 1.6], pos: [0, 0.1, 0] }],
    build: () => {
      const onion = memo('g.shoga_onion', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 6; i++) {
          const t = new THREE.TorusGeometry(0.7 + (i % 3) * 0.15, 0.06, 5, 16, Math.PI * 0.7);
          t.rotateX(-Math.PI / 2);
          t.rotateY(i * 1.1);
          t.translate(Math.cos(i * 2.3) * 0.9, 0.55 + (i % 2) * 0.06, Math.sin(i * 2.3) * 0.6);
          parts.push(t);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          meatPile('g.shogayaki', { meat: '#b0703a', dark: '#6e3c17', fat: '#ead2a6' }),
          memo(
            'm.shogayaki',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.4,
                clearcoat: 0.8,
                clearcoatRoughness: 0.25,
              }),
          ),
        ),
        mesh(
          onion,
          memo('m.onion', () => glossy('#f1e2b8', 0.35, 0.6)),
        ),
      );
    },
  },
  {
    id: 'tonkatsu',
    name: 'とんかつ',
    category: '主菜',
    nutri: { main: 1.1 },
    colors: { brown: 0.9, white: 0.1 },
    amount: 1.1,
    edible: true,
    mass: 1.8,
    pitch: 0.85,
    shapes: () => [{ kind: 'box', half: [2.5, 0.7, 1.6] }],
    variants: [
      { label: 'カットあり' },
      {
        label: 'カットなし',
        shapes: () => [{ kind: 'box', half: [2.6, 0.5, 1.6] }],
        build: () => {
          const g = memo('g.tonkatsu_whole', () =>
            friedColors(
              boxUV(bumpify(denseRoundedBox(5.2, 1.0, 3.2, 0.4, 0.15), 0.08, 3.5, 0.05, 44), 0.28),
              '#fff1d9',
              '#bf7a3c',
              [2.6, 1.6],
            ),
          );
          return group(mesh(g, tonkatsuMat()));
        },
      },
    ],
    build: () => {
      const { body, face } = slices('g.tonkatsu', 4, [0.95, 1.4, 3.1], (g) =>
        friedColors(boxUV(g, 0.28), '#fff1d9', '#bf7a3c', [0.6, 1.5]),
      );
      return group(
        mesh(body, tonkatsuMat()),
        mesh(
          face,
          memo('m.tonkatsu_face', () => std('#efe0cc', 0.6, { side: THREE.DoubleSide })),
        ),
      );
    },
  },
  {
    id: 'menchi',
    name: 'メンチカツ',
    short: 'メンチ',
    category: '主菜',
    nutri: { main: 1.0 },
    colors: { brown: 1 },
    amount: 1.0,
    edible: true,
    mass: 1.8,
    pitch: 0.8,
    shapes: () => [{ kind: 'cyl', rt: 2.0, rb: 2.0, h: 1.9, seg: 12 }],
    build: () => {
      const g = memo('g.menchi', () => {
        const b = boxUV(bumpify(puckGeo(2.0, 1.9, 0.45), 0.12, 3.6, 0.08, 17), 0.25);
        return friedColors(b, '#ffe9cc', '#ad6a34', [2.0, 2.0]);
      });
      return group(
        mesh(
          g,
          memo('m.menchi', () => {
            const { map, bump } = friedTextures('#cf8a3a', '#7e4517', '#ebb96e', 47);
            return std('#ffffff', 0.85, {
              map,
              bumpMap: bump,
              bumpScale: 0.5,
              vertexColors: true,
            });
          }),
        ),
      );
    },
  },
  {
    id: 'nanban',
    name: 'チキン南蛮',
    short: '南蛮',
    category: '主菜',
    nutri: { main: 1.0 },
    colors: { brown: 0.7, white: 0.3 },
    amount: 1.0,
    edible: true,
    mass: 1.5,
    pitch: 0.9,
    shapes: () => [{ kind: 'box', half: [2.1, 0.75, 1.45] }],
    build: () => {
      const chicken = memo('g.nanban', () => {
        const b = bumpify(denseRoundedBox(4.2, 1.1, 2.9, 0.45, 0.2), 0.1, 3.2, 0.05, 27);
        b.translate(0, -0.15, 0);
        return friedColors(b, '#d89140', '#9a5418', [2.1, 1.45]);
      });
      // 上にかかったタルタル（ゆで卵の黄身とパセリの粒）
      const tartar = memo('g.nanban_tartar', () => {
        const t = bumpify(new THREE.SphereGeometry(1.0, 28, 16), 0.12, 3.5, 0.04, 9);
        t.scale(1.5, 0.35, 1.0);
        t.translate(0.2, 0.5, 0);
        const p = t.attributes.position;
        const base = new THREE.Color('#f6f0d8');
        const yolk = new THREE.Color('#f2c94c');
        const parsley = new THREE.Color('#4f8a2a');
        const c = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const h = Math.sin(p.getX(i) * 71.3 + p.getZ(i) * 37.9 + p.getY(i) * 13.1) * 43758.5;
          const r = h - Math.floor(h);
          c.copy(r < 0.08 ? parsley : r < 0.2 ? yolk : base);
          cols.push(c.r, c.g, c.b);
        }
        t.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return t;
      });
      return group(
        mesh(
          chicken,
          memo(
            'm.nanban',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.5,
                clearcoat: 0.7,
                clearcoatRoughness: 0.3,
              }),
          ),
        ),
        mesh(tartar, vcol('m.nanban_tartar', 0.45)),
      );
    },
  },
  {
    id: 'teriyaki',
    name: '鶏の照り焼き',
    short: '照り焼き',
    category: '主菜',
    nutri: { main: 1.0 },
    colors: { brown: 1 },
    amount: 1.0,
    edible: true,
    mass: 1.5,
    pitch: 0.9,
    shapes: () => [{ kind: 'box', half: [2.4, 0.65, 1.4] }],
    variants: [
      { label: 'カットあり' },
      {
        label: 'カットなし',
        shapes: () => [{ kind: 'box', half: [2.3, 0.45, 1.4] }],
        build: () => {
          const g = memo('g.teriyaki_whole', () => {
            const b = denseRoundedBox(4.6, 0.9, 2.8, 0.4, 0.15);
            // 鶏もも肉らしく、片側を少し細く
            const p = b.attributes.position;
            for (let i = 0; i < p.count; i++) {
              p.setZ(i, p.getZ(i) * (1 - (p.getX(i) + 2.3) * 0.04));
            }
            return teriyakiGlaze(bumpify(b, 0.05, 2.2, 0.04, 45), 0.4);
          });
          return group(mesh(g, teriyakiMat()));
        },
      },
    ],
    build: () => {
      const { body, face } = slices('g.teriyaki', 4, [0.9, 1.0, 2.6], (g) =>
        teriyakiGlaze(g, 0.45),
      );
      return group(
        mesh(body, teriyakiMat()),
        mesh(
          face,
          memo('m.teriyaki_face', () => std('#e9cfa4', 0.55, { side: THREE.DoubleSide })),
        ),
      );
    },
  },
  {
    id: 'harumaki',
    name: '春巻き',
    category: '主菜',
    nutri: { main: 0.6, veg: 0.2 },
    colors: { brown: 0.6, yellow: 0.4 },
    amount: 0.7,
    edible: true,
    mass: 0.9,
    pitch: 1.0,
    round: true,
    shapes: () => [{ kind: 'cyl', rt: 0.85, rb: 0.85, h: 5.4, seg: 10, rot: [0, 0, Math.PI / 2] }],
    build: () => {
      const g = memo('g.harumaki', () => {
        const prof: THREE.Vector2[] = [];
        for (let i = 0; i <= 48; i++) {
          const y = -2.7 + (i / 48) * 5.4;
          const e = Math.min(1, (2.7 - Math.abs(y)) / 0.5);
          prof.push(new THREE.Vector2(0.86 * Math.sqrt(Math.max(0.0001, e * (2 - e))), y));
        }
        const l = new THREE.LatheGeometry(prof, 32);
        l.rotateZ(Math.PI / 2);
        // 皮のぷつぷつ（揚げた泡）
        const b = bumpify(l, 0.05, 6.5, 0.03, 51);
        return friedColors(b, '#e8b45a', '#b36a24', [2.7, 0.9]);
      });
      return group(
        mesh(
          g,
          memo(
            'm.harumaki',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.45,
                clearcoat: 0.6,
                clearcoatRoughness: 0.3,
              }),
          ),
        ),
      );
    },
  },
  {
    id: 'gyoza',
    name: 'ぎょうざ',
    category: '主菜',
    nutri: { main: 0.6, veg: 0.2 },
    colors: { white: 0.6, brown: 0.4 },
    amount: 0.7,
    edible: true,
    mass: 0.8,
    pitch: 1.05,
    // 2 個並べたもの
    shapes: () => [{ kind: 'box', half: [2.0, 0.6, 1.7], pos: [0, 0.3, 0] }],
    build: () => {
      const g = memo('g.gyoza', () => {
        const s = new THREE.SphereGeometry(1, 48, 24);
        const p = s.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i) * 2.0;
          let y = p.getY(i) * 0.75;
          let z = p.getZ(i) * 0.95;
          // 底は平らに焼いて、上のひだはつまんだ形
          y = Math.max(y, -0.32);
          // 片側のふちに寄ったひだ
          const ridge = Math.max(0, 1 - Math.abs(z + 0.45) / 0.45) * Math.max(0, y);
          y += ridge * (0.3 + 0.14 * Math.sin(x * 9));
          z += ridge * 0.1 * Math.sin(x * 9);
          // 三日月のように反らせる
          z += 0.35 * (x / 2) ** 2 - 0.15;
          p.setXYZ(i, x, y, z);
        }
        s.computeVertexNormals();
        const cols: number[] = [];
        // 焼き目を上にして詰める（こんがりした面が見える）
        const skin = new THREE.Color('#f2e6c6');
        const gold = new THREE.Color('#d9973d');
        const burnt = new THREE.Color('#8f4f17');
        const c = new THREE.Color();
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const z = p.getZ(i);
          const y = p.getY(i);
          const top =
            THREE.MathUtils.smoothstep(y, -0.05, 0.25) *
            THREE.MathUtils.smoothstep(z, -0.55, -0.15);
          const spot = 0.5 + 0.5 * Math.sin(x * 4.3 + z * 3.1) * Math.sin(x * 2.1 - z * 5.7);
          c.copy(skin)
            .lerp(gold, top)
            .lerp(burnt, top * spot * 0.6);
          cols.push(c.r, c.g, c.b);
        }
        s.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        const a = s.clone();
        a.translate(0, 0, -0.8);
        const b = s.clone();
        b.translate(0.15, 0, 0.85);
        return mergeGeometries([a, b]);
      });
      return group(mesh(g, vcol('m.gyoza', 0.5)));
    },
  },
  {
    id: 'napolitan',
    name: 'ナポリタン',
    category: '副菜',
    nutri: { staple: 0.4, veg: 0.2 },
    colors: { red: 0.7, yellow: 0.2, green: 0.1 },
    amount: 0.7,
    edible: true,
    mass: 0.8,
    pitch: 0.95,
    shapes: () => [{ kind: 'cyl', rt: 1.3, rb: 1.65, h: 1.3, seg: 10 }],
    build: () => {
      const R = 1.55;
      const H = 1.25;
      const dome = { r: R, h: H, sz: 1 };
      const core = domeCore('g.napolitan_core', R, H, 1, 8);
      const pasta = surfaceStrands('g.napolitan2', {
        ...dome,
        n: 130,
        thick: 0.062,
        len: 2.3,
        seed: 7,
        swirl: true,
      });
      const sausage = onDome(
        'g.napolitan_sausage',
        { ...dome, n: 5, seed: 3, lift: 0.16 },
        () => new THREE.CylinderGeometry(0.27, 0.27, 0.1, 16),
      );
      const pepper = onDome('g.napolitan_pepper2', { ...dome, n: 7, seed: 5, lift: 0.14 }, () => {
        const t = new THREE.TorusGeometry(0.2, 0.045, 5, 12, Math.PI * 1.3);
        t.rotateX(Math.PI / 2);
        return t;
      });
      const onion = onDome('g.napolitan_onion', { ...dome, n: 5, seed: 9, lift: 0.13 }, () => {
        const t = new THREE.TorusGeometry(0.28, 0.04, 4, 10, Math.PI * 0.7);
        t.rotateX(Math.PI / 2);
        return t;
      });
      return group(
        mesh(
          core,
          memo('m.napolitan_core', () => glossy('#c24a20', 0.45, 0.4)),
        ),
        mesh(
          pasta,
          memo('m.napolitan', () => glossy('#d85a2a', 0.35, 0.6)),
        ),
        mesh(
          sausage,
          memo('m.napolitan_sausage', () => glossy('#cf6a55', 0.4, 0.4)),
        ),
        mesh(
          pepper,
          memo('m.pepper', () => glossy('#3c8a2e', 0.35, 0.5)),
        ),
        mesh(
          onion,
          memo('m.onion', () => glossy('#f0e2bf', 0.4, 0.4)),
        ),
      );
    },
  },
  {
    id: 'kamaboko',
    name: 'かまぼこ',
    category: '副菜',
    nutri: { main: 0.3 },
    colors: { red: 0.4, white: 0.6 },
    amount: 0.4,
    edible: true,
    mass: 0.5,
    pitch: 1.2,
    // 2 切れを少し倒して並べたもの
    shapes: () => [{ kind: 'box', half: [1.45, 0.8, 0.75] }],
    build: () => {
      // 板に乗った半円の断面：外側がピンク、中が白
      const arch = (k: number) => {
        const s = new THREE.Shape();
        s.moveTo(-1.4 * k, 0);
        s.lineTo(1.4 * k, 0);
        s.absellipse(0, 0, 1.4 * k, 1.5 * k, 0, Math.PI, false);
        s.closePath();
        return s;
      };
      const pink = memo('g.kamaboko_pink', () => {
        const e = new THREE.ExtrudeGeometry(arch(1), {
          depth: 0.5,
          bevelEnabled: false,
          curveSegments: 24,
        });
        e.translate(0, -0.75, -0.25);
        return e;
      });
      const white = memo('g.kamaboko_white', () => {
        const e = new THREE.ExtrudeGeometry(arch(0.84), {
          depth: 0.52,
          bevelEnabled: false,
          curveSegments: 24,
        });
        e.translate(0, -0.75, -0.26);
        return e;
      });
      const pm = memo('m.kamaboko_pink', () => std('#ee7f98', 0.45));
      const wm = memo('m.kamaboko_white', () => std('#fbf7ef', 0.45));
      const slice = () => group(mesh(pink, pm), mesh(white, wm));
      const a = slice();
      a.position.z = -0.33;
      a.rotation.x = -0.18;
      const b = slice();
      b.position.z = 0.33;
      b.rotation.x = -0.18;
      return group(a, b);
    },
  },
  {
    id: 'cabbage',
    name: '千切りキャベツ',
    short: 'キャベツ',
    category: '副菜',
    nutri: { veg: 0.6 },
    colors: { green: 0.7, white: 0.3 },
    amount: 0.6,
    edible: true,
    mass: 0.4,
    pitch: 0.9,
    shapes: () => [{ kind: 'box', half: [2.0, 0.4, 1.5], pos: [0, 0.05, 0] }],
    build: () => {
      const dome = { r: 1.95, h: 1.05, sz: 0.78 };
      const core = domeCore('g.cabbage_core', dome.r, dome.h, dome.sz, 18);
      const light = surfaceStrands('g.cabbage_a2', {
        ...dome,
        n: 270,
        thick: 0.034,
        len: 1.1,
        seed: 17,
        swirl: false,
      });
      const green = surfaceStrands('g.cabbage_b2', {
        ...dome,
        n: 110,
        thick: 0.034,
        len: 1.0,
        seed: 19,
        swirl: false,
      });
      return group(
        mesh(
          core,
          memo('m.cabbage_core', () => std('#dde9b4', 0.7)),
        ),
        mesh(
          light,
          memo('m.cabbage_a', () => std('#f4f5da', 0.6)),
        ),
        mesh(
          green,
          memo('m.cabbage_b', () => std('#b4d47a', 0.6)),
        ),
      );
    },
  },
  {
    id: 'satoimo',
    name: '里芋の煮物',
    short: '里芋',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { white: 0.5, brown: 0.5 },
    amount: 0.5,
    edible: true,
    mass: 0.7,
    pitch: 0.95,
    shapes: () => [{ kind: 'box', half: [1.55, 0.6, 1.3] }],
    build: () => {
      const g = memo('g.satoimo', () => {
        const parts: THREE.BufferGeometry[] = [];
        const lay: [number, number, number][] = [
          [-0.7, 0, -0.45],
          [0.75, 0, -0.3],
          [0, 0.05, 0.6],
        ];
        lay.forEach(([x, y, z], i) => {
          const e = bumpify(new THREE.SphereGeometry(0.75, 28, 18), 0.04, 3, 0.01, i + 60);
          e.scale(1.1, 0.8, 0.9);
          e.rotateY(i * 1.3);
          e.translate(x, y, z);
          parts.push(e);
        });
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          g,
          memo('m.satoimo', () => glossy('#d4b07a', 0.25, 0.9)),
        ),
      );
    },
  },
  {
    id: 'ganmo',
    name: 'がんもどき',
    short: 'がんも',
    category: '副菜',
    nutri: { main: 0.4, veg: 0.2 },
    colors: { brown: 1 },
    amount: 0.6,
    edible: true,
    mass: 0.7,
    pitch: 0.95,
    shapes: () => [{ kind: 'cyl', rt: 1.45, rb: 1.45, h: 1.2, seg: 12 }],
    build: () => {
      const g = memo('g.ganmo', () => {
        const b = bumpify(puckGeo(1.45, 1.2, 0.4), 0.09, 4, 0.05, 71);
        return friedColors(b, '#c98a45', '#8c5624', [1.45, 1.45], { color: '#e46c2a', rate: 0.05 });
      });
      return group(
        mesh(
          g,
          memo(
            'm.ganmo',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.5,
                clearcoat: 0.6,
                clearcoatRoughness: 0.3,
              }),
          ),
        ),
      );
    },
  },
  pickle('benishoga', '紅しょうが', { red: 1 }, 1.4, () =>
    mesh(
      strands('g.benishoga', { n: 26, r: 0.9, h: 0.7, thick: 0.045, len: 0.6, seed: 23 }),
      memo('m.benishoga', () => glossy('#e23a5e', 0.35, 0.5)),
    ),
  ),
  pickle('shibazuke', 'しば漬け', { red: 0.7, green: 0.3 }, 1.4, () =>
    group(
      mesh(
        bits(
          'g.shibazuke',
          { n: 30, r: 0.9, h: 0.7, size: 1, seed: 29 },
          (rnd) => new THREE.BoxGeometry(0.22 + rnd() * 0.2, 0.08, 0.14 + rnd() * 0.1),
        ),
        memo('m.shibazuke', () => glossy('#8b2d63', 0.4, 0.4)),
      ),
      mesh(
        bits(
          'g.shibazuke_b',
          { n: 8, r: 0.8, h: 0.7, size: 1, seed: 31 },
          () => new THREE.BoxGeometry(0.2, 0.08, 0.14),
        ),
        memo('m.shibazuke_b', () => std('#5f8a3a', 0.45)),
      ),
    ),
  ),
  pickle('fukujin', '福神漬け', { red: 1 }, 1.4, () =>
    mesh(
      bits('g.fukujin', { n: 34, r: 0.9, h: 0.7, size: 1, seed: 37 }, (rnd) =>
        rnd() < 0.5
          ? new THREE.BoxGeometry(0.2, 0.1, 0.2)
          : new THREE.CylinderGeometry(0.13, 0.13, 0.07, 8),
      ),
      memo('m.fukujin', () => glossy('#b2331f', 0.3, 0.8)),
    ),
  ),
  pickle('kombu', '昆布の佃煮', { brown: 0.3 }, 1.3, () =>
    mesh(
      bits(
        'g.kombu',
        { n: 26, r: 0.9, h: 0.6, size: 1, seed: 41 },
        (rnd) => new THREE.BoxGeometry(0.35 + rnd() * 0.15, 0.05, 0.12),
      ),
      memo('m.kombu', () => glossy('#20160e', 0.25, 1)),
    ),
  ),
];

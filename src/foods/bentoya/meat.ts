// 肉のおかず：焼肉・しょうが焼き・照り焼き
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { memo, std, glossy, mesh, group, bumpify, denseRoundedBox, type FoodDef } from '../kit';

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

export const MEAT: FoodDef[] = [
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
];

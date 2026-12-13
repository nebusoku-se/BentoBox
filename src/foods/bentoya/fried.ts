// 揚げ物と焼き物：白身フライ・ちくわ天・とんかつ・メンチ・チキン南蛮・春巻き・ぎょうざ
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { friedTextures } from '../../textures';
import {
  sizes,
  memo,
  std,
  glossy,
  mesh,
  group,
  bumpify,
  boxUV,
  puckGeo,
  type FoodDef,
} from '../kit';
import { friedColors } from './shared';

const vcol = (key: string, roughness: number) =>
  memo(key, () => std('#ffffff', roughness, { vertexColors: true }));

/** 白身フライの衣（片側がすっと尖ったフィレ／しずく型） */
function fishfryGeo(key: string, w: number, h: number, d: number) {
  return memo(key, () => {
    const hw = w / 2;
    const hd = d / 2;
    const s = new THREE.Shape();
    // 左側は丸く幅広、右側の尾に向かってすっと尖る白身フライの形
    s.moveTo(-hw * 0.92, -hd * 0.45);
    s.quadraticCurveTo(-hw * 1.05, 0, -hw * 0.92, hd * 0.45);
    s.bezierCurveTo(-hw * 0.4, hd * 1.05, hw * 0.35, hd * 0.85, hw * 0.96, hd * 0.14);
    s.quadraticCurveTo(hw * 1.06, 0, hw * 0.96, -hd * 0.14);
    s.bezierCurveTo(hw * 0.35, -hd * 0.85, -hw * 0.4, -hd * 1.05, -hw * 0.92, -hd * 0.45);
    const bev = Math.min(0.32, h * 0.3);
    const e = new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.2, h - bev * 2),
      bevelEnabled: true,
      bevelThickness: bev,
      bevelSize: bev * 0.9,
      bevelSegments: 4,
      curveSegments: 24,
    });
    e.rotateX(-Math.PI / 2);
    e.center();
    const b = boxUV(bumpify(e, 0.075, 3.4, 0.055, 21), 0.25);
    return friedColors(b, '#fff3de', '#c98849', [hw, hd]);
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

export const FRIED: FoodDef[] = [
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
        shapes: () => [{ kind: 'box', half: [2.6, 0.52, 1.55] }],
        build: () => {
          const g = memo('g.tonkatsu_whole', () => {
            const k = puckGeo(1.65, 1.05, 0.36, 48);
            k.scale(1.62, 1, 0.96);
            return friedColors(
              boxUV(bumpify(k, 0.08, 3.5, 0.05, 44), 0.28),
              '#fff1d9',
              '#bf7a3c',
              [2.6, 1.6],
            );
          });
          return group(mesh(g, tonkatsuMat()));
        },
      },
    ],
    build: () => {
      // 小判型のとんかつを 4 切れにカット（端の切れ端は丸くすぼまる）
      const { body, face } = memo('g.tonkatsu_v2', () => {
        const bodyParts: THREE.BufferGeometry[] = [];
        const faceParts: THREE.BufferGeometry[] = [];
        const tilt = 0.48;
        const widths = [0.85, 0.96, 0.96, 0.85];
        const depths = [2.35, 3.05, 3.05, 2.35];
        const xs = [-1.72, -0.58, 0.58, 1.72];
        for (let i = 0; i < 4; i++) {
          const w = widths[i];
          const d = depths[i];
          const h = 1.25;
          // 断面が丸い楕円形のかつ切れ
          const s = new THREE.Shape();
          s.absellipse(0, 0, d / 2, h / 2, 0, Math.PI * 2, false, 0);
          const e = new THREE.ExtrudeGeometry(s, {
            depth: w - 0.16,
            bevelEnabled: true,
            bevelThickness: 0.08,
            bevelSize: 0.08,
            bevelSegments: 2,
            curveSegments: 20,
          });
          e.rotateY(Math.PI / 2);
          e.center();
          const b = friedColors(
            boxUV(bumpify(e, 0.055, 3.5, 0.035, i + 40), 0.28),
            '#fff1d9',
            '#bf7a3c',
            [0.6, d / 2],
          );
          b.rotateZ(tilt);
          b.translate(xs[i], 0, 0);
          bodyParts.push(b);

          // 切り口（右端以外の3切れ＋見せる断面）
          const f = new THREE.CircleGeometry(1, 20);
          f.scale(d * 0.42, h * 0.39, 1);
          f.rotateY(Math.PI / 2);
          f.translate(w / 2 + 0.07, 0, 0);
          f.rotateZ(tilt);
          f.translate(xs[i], 0, 0);
          faceParts.push(f.toNonIndexed());
        }
        return { body: mergeGeometries(bodyParts), face: mergeGeometries(faceParts) };
      });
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
    shapes: () => [{ kind: 'cyl', rt: 2.1, rb: 2.1, h: 1.2, seg: 12 }],
    build: () => {
      const g = memo('g.menchi', () => {
        const b = boxUV(bumpify(puckGeo(2.05, 1.2, 0.42), 0.09, 3.6, 0.06, 17), 0.25);
        b.scale(1.12, 1, 0.92);
        return friedColors(b, '#ffe9cc', '#ad6a34', [2.2, 1.9]);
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
    colors: { brown: 1 },
    amount: 1.0,
    edible: true,
    mass: 1.5,
    pitch: 0.9,
    variants: sizes('小さめ', 0.78),
    shapes: () => [{ kind: 'box', half: [2.1, 0.6, 1.45] }],
    build: () => {
      // 甘酢にくぐらせたジューシーな鶏もも揚げ（タルタルはソースタブから好みでかける）
      const chicken = memo('g.nanban', () => {
        const base = puckGeo(1.5, 1.15, 0.42, 44);
        base.scale(1.42, 1, 0.96);
        const b = boxUV(bumpify(base, 0.11, 3.0, 0.05, 27), 0.26);
        return friedColors(b, '#f5d29c', '#a85b1e', [2.1, 1.45]);
      });
      return group(
        mesh(
          chicken,
          memo('m.nanban', () => {
            const { map, bump } = friedTextures('#cf8135', '#8c4414', '#e8bb78', 29);
            return new THREE.MeshPhysicalMaterial({
              color: '#ffffff',
              map,
              bumpMap: bump,
              bumpScale: 0.35,
              vertexColors: true,
              roughness: 0.65,
              clearcoat: 0.18,
              clearcoatRoughness: 0.55,
            });
          }),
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
    shapes: () => [{ kind: 'box', half: [2.1, 0.72, 1.5] }],
    build: () => {
      // お弁当の定番：斜め半分にカットして切り口からあん・具が見える2切れセット
      const { skin, filling, bitsGeo } = memo('g.harumaki_cut', () => {
        const L = 3.1;
        const R = 0.74;
        const SHEAR = 0.65;
        const skinParts: THREE.BufferGeometry[] = [];
        const fillParts: THREE.BufferGeometry[] = [];
        const bitParts: THREE.BufferGeometry[] = [];
        const offsets: [number, number, number][] = [
          [-0.25, 0, -0.72],
          [0.25, 0, 0.72],
        ];
        offsets.forEach(([ox, oy, oz], idx) => {
          // 少し平たい楕円筒（片端を斜めにカット）
          const cyl = new THREE.CylinderGeometry(R, R, L, 32, 18, false);
          cyl.rotateZ(Math.PI / 2);
          cyl.scale(1, 0.85, 1.05);
          const p = cyl.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i);
            const y = p.getY(i);
            const z = p.getZ(i);
            // 右端（x > 0）だけ斜めにカット、左端（x < 0）は丸くたたんだ端
            if (x > 0) {
              const t = x / (L / 2);
              p.setX(i, x + y * SHEAR * t);
            } else {
              const end = Math.max(0, (-x - (L / 2 - 0.35)) / 0.35);
              const shrink = 1 - end * end * 0.28;
              p.setY(i, y * shrink);
              p.setZ(i, z * shrink);
            }
          }
          cyl.computeVertexNormals();
          const b = bumpify(cyl, 0.025, 6.5, 0.015, 51 + idx);
          const colored = friedColors(b, '#f2c468', '#b86c22', [L / 2, R]);
          colored.translate(ox, oy, oz);
          skinParts.push(colored);

          // 斜めの切り口（あんの色）
          const cut = new THREE.CircleGeometry(R * 0.86, 24);
          cut.scale(1.05, 0.85, 1);
          cut.rotateY(Math.PI / 2);
          // 斜め断面に合わせる
          const cp = cut.attributes.position;
          for (let i = 0; i < cp.count; i++) {
            cp.setX(i, cp.getX(i) + cp.getY(i) * SHEAR);
          }
          cut.computeVertexNormals();
          cut.translate(ox + L / 2 + 0.04, oy, oz);
          fillParts.push(cut.toNonIndexed());

          // 切り口から見える具（にんじん・ニラ・たけのこ）
          const specks: [number, number, string][] = [
            [0.2, 0.25, '#e86f2c'],
            [-0.18, -0.22, '#3d8b35'],
            [0.05, -0.1, '#f0d8a8'],
            [-0.22, 0.18, '#5a3a22'],
            [0.24, -0.18, '#e86f2c'],
          ];
          for (const [dy, dz, hex] of specks) {
            const sp = new THREE.SphereGeometry(0.11, 8, 6);
            sp.scale(0.5, 1.1, 1.1);
            sp.translate(ox + L / 2 + 0.06 + dy * SHEAR, oy + dy, oz + dz);
            const gsp = sp.toNonIndexed();
            const c = new THREE.Color(hex);
            const cols = new Float32Array(gsp.attributes.position.count * 3);
            for (let k = 0; k < gsp.attributes.position.count; k++)
              cols.set([c.r, c.g, c.b], k * 3);
            gsp.setAttribute('color', new THREE.BufferAttribute(cols, 3));
            bitParts.push(gsp);
          }
        });
        return {
          skin: mergeGeometries(skinParts),
          filling: mergeGeometries(fillParts),
          bitsGeo: mergeGeometries(bitParts),
        };
      });
      return group(
        mesh(
          skin,
          memo(
            'm.harumaki',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.42,
                clearcoat: 0.45,
                clearcoatRoughness: 0.35,
              }),
          ),
        ),
        mesh(
          filling,
          memo('m.harumaki_fill', () => glossy('#a8723e', 0.35, 0.5)),
        ),
        mesh(bitsGeo, vcol('m.harumaki_bits', 0.45)),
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
    shapes: () => [{ kind: 'box', half: [2.0, 0.58, 1.55], pos: [0, 0.05, 0] }],
    build: () => {
      // 焼き餃子らしい三日月シルエット＋平らなこんがり焼き面＋つまんだひだ
      const g = memo('g.gyoza_v2', () => {
        const makeOne = () => {
          const geo = new THREE.SphereGeometry(1, 56, 28);
          const p = geo.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const ux = p.getX(i); // -1..1
            const uy = p.getY(i); // -1..1
            const uz = p.getZ(i); // -1..1
            // 三日月型：両端に向かってすっと細く
            const taper = Math.pow(Math.max(0, 1 - ux * ux * 0.85), 0.35);
            const x = ux * 2.05;
            // 上面を平らな焼き面、下面をふっくら丸く（焼き目を上に向けて詰めるスタイル）
            let y = uy * 0.62 * taper;
            let z = uz * 0.82 * taper;
            // 焼き面（上側）を平らにする
            if (y > 0.28) y = 0.28 + (y - 0.28) * 0.12;
            // 後ろ側のふち（z < 0）につまんだひだ（プリーツの波）を作る
            const edge = THREE.MathUtils.smoothstep(-uz, 0.45, 0.98) * (1 - ux * ux * 0.7);
            const pleat = Math.sin(ux * Math.PI * 5.5);
            z -= edge * (0.28 + 0.08 * pleat);
            y += edge * (0.04 + 0.09 * Math.abs(pleat)) - edge * 0.08;
            // ゆるい三日月カーブ
            z += 0.38 * ux * ux - 0.14;
            p.setXYZ(i, x, y, z);
          }
          geo.computeVertexNormals();
          const norm = geo.attributes.normal;
          const skin = new THREE.Color('#f7eed6');
          const crease = new THREE.Color('#e2d2ae');
          const gold = new THREE.Color('#d48a2e');
          const crisp = new THREE.Color('#8c4614');
          const c = new THREE.Color();
          const cols: number[] = [];
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i);
            const y = p.getY(i);
            const z = p.getZ(i);
            const ny = norm.getY(i);
            // 平らな上面（焼き面）に香ばしいキツネ色の焼き目
            const sear =
              THREE.MathUtils.smoothstep(y, 0.18, 0.28) * THREE.MathUtils.smoothstep(ny, 0.6, 0.92);
            const mottle = 0.5 + 0.5 * Math.sin(x * 3.9 + z * 4.7) * Math.cos(x * 2.3 - z * 5.1);
            const shadow = THREE.MathUtils.smoothstep(z, -0.35, -0.85) * 0.35;
            c.copy(skin)
              .lerp(crease, shadow)
              .lerp(gold, sear * 0.9)
              .lerp(crisp, sear * mottle * 0.68);
            cols.push(c.r, c.g, c.b);
          }
          geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
          return geo;
        };
        const a = makeOne();
        a.rotateY(0.08);
        a.translate(-0.08, 0, -0.75);
        const b = makeOne();
        b.rotateY(-0.06);
        b.translate(0.1, 0, 0.78);
        return mergeGeometries([a, b]);
      });
      return group(
        mesh(
          g,
          memo(
            'm.gyoza',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.48,
                clearcoat: 0.25,
                clearcoatRoughness: 0.45,
              }),
          ),
        ),
      );
    },
  },
];

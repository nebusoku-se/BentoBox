// 追加の食材：ごはんのバリエーションと、定番おかず
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  bumpify,
  cupGeometry,
  denseRoundedBox,
  ellipsePts,
  glossy,
  group,
  memo,
  mesh,
  riceMat,
  starShape,
  std,
  type FoodDef,
} from './foods';

/** 上面にも頂点が並ぶ角丸の円柱（でこぼこさせても上がのっぺりしない） */
export function puckGeo(r: number, h: number, e = 0.25, seg = 72): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.round(seg / 2));
  // 極（頂点が集まる所）を横に向けて、上面にしわが出ないようにする
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const yy = Math.sign(y) * Math.pow(Math.abs(y), e);
    p.setXYZ(i, p.getX(i) * r, (yy * h) / 2, p.getZ(i) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** 米粒っぽいでこぼこ */
export function riceify(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return bumpify(bumpify(g, 0.07, 2.4, 0.05, 1), 0.045, 6.5, 0.03, 4);
}

const RX: [number, number, number] = [-Math.PI / 2, 0, 0];
const RZ: [number, number, number] = [0, 0, Math.PI / 2];

export const RICE_VARIANTS: FoodDef[] = [
  {
    id: 'rice_s',
    name: '白米（小）',
    short: '小ごはん',
    category: '主食',
    nutri: { staple: 0.8 },
    colors: { white: 1 },
    amount: 0.8,
    edible: true,
    mass: 1.5,
    pitch: 0.85,
    shapes: () => [{ kind: 'box', half: [1.8, 1.2, 1.5] }],
    build: () =>
      group(
        mesh(
          memo('g.rice_s', () => riceify(denseRoundedBox(3.6, 2.4, 3.0, 0.6, 0.15))),
          riceMat(),
        ),
      ),
  },
  {
    id: 'rice_round',
    name: '丸ごはん',
    category: '主食',
    nutri: { staple: 1.6 },
    colors: { white: 1 },
    amount: 1.7,
    edible: true,
    mass: 3.2,
    pitch: 0.7,
    shapes: () => [{ kind: 'cyl', rt: 3.1, rb: 3.1, h: 2.6, seg: 14 }],
    build: () =>
      group(
        mesh(
          memo('g.rice_round', () => riceify(puckGeo(3.15, 2.7))),
          riceMat(),
        ),
      ),
  },
  {
    id: 'rice_oval',
    name: '小判ごはん',
    category: '主食',
    nutri: { staple: 1.4 },
    colors: { white: 1 },
    amount: 1.5,
    edible: true,
    mass: 2.8,
    pitch: 0.72,
    shapes: () => [{ kind: 'prism', pts: ellipsePts(3.5, 2.25, 14), depth: 2.6, rot: RX }],
    build: () =>
      group(
        mesh(
          memo('g.rice_oval', () => {
            const g = puckGeo(2.3, 2.6);
            g.scale(1.55, 1, 1);
            return riceify(g);
          }),
          riceMat(),
        ),
      ),
  },
  {
    id: 'tawara',
    name: '俵おにぎり',
    short: '俵むすび',
    category: '主食',
    nutri: { staple: 0.9 },
    colors: { white: 1 },
    amount: 0.9,
    edible: true,
    mass: 1.6,
    round: true,
    pitch: 0.85,
    shapes: () => [{ kind: 'cyl', rt: 1.2, rb: 1.2, h: 3.7, seg: 12, rot: RZ }],
    build: () => {
      const g = memo('g.tawara', () => {
        const b = puckGeo(1.22, 3.8, 0.3, 48);
        b.rotateZ(Math.PI / 2);
        return riceify(b);
      });
      const band = memo('g.tawara_nori', () => {
        const c = new THREE.CylinderGeometry(1.27, 1.27, 1.5, 36, 1, true);
        c.rotateZ(Math.PI / 2);
        return c;
      });
      return group(
        mesh(g, riceMat()),
        mesh(
          band,
          memo('m.nori2', () => std('#1f2a22', 0.55, { side: THREE.DoubleSide })),
        ),
      );
    },
  },
];

export const MORE_FOODS: FoodDef[] = [
  // ---------- おかず ----------
  {
    id: 'korokke',
    name: 'コロッケ',
    category: '主菜',
    nutri: { main: 0.9 },
    colors: { brown: 1 },
    amount: 1.0,
    edible: true,
    mass: 1.8,
    pitch: 0.85,
    shapes: () => [{ kind: 'prism', pts: ellipsePts(2.55, 1.95, 12), depth: 1.7, rot: RX }],
    build: () => {
      const g = memo('g.korokke', () => {
        const b = bumpify(puckGeo(2.0, 1.7, 0.4), 0.1, 3.2, 0.07, 8);
        b.scale(1.3, 1, 1);
        return b;
      });
      return group(
        mesh(
          g,
          memo('m.korokke', () => std('#d38f3f', 0.82)),
        ),
      );
    },
  },
  {
    id: 'sausage',
    name: 'ウインナー',
    category: '主菜',
    nutri: { main: 0.4 },
    colors: { red: 0.6, brown: 0.4 },
    amount: 0.4,
    edible: true,
    mass: 0.5,
    round: true,
    pitch: 1.2,
    shapes: () => [{ kind: 'cyl', rt: 0.62, rb: 0.62, h: 3.4, seg: 10, rot: RZ }],
    build: () => {
      const body = memo('g.sausage', () => {
        const c = new THREE.CapsuleGeometry(0.62, 2.2, 8, 20);
        c.rotateZ(Math.PI / 2);
        return c;
      });
      const cut = memo('g.sausage_cut', () => {
        const t = new THREE.TorusGeometry(0.6, 0.06, 6, 20, Math.PI);
        t.rotateY(Math.PI / 2);
        t.rotateZ(0.35);
        return t;
      });
      const g = group(
        mesh(
          body,
          memo('m.sausage', () => glossy('#c2452f', 0.35, 0.8)),
        ),
      );
      const cm = memo('m.sausage_cut', () => std('#7a2418', 0.5));
      for (const x of [-0.8, 0, 0.8]) {
        const m = new THREE.Mesh(cut, cm);
        m.position.x = x;
        g.add(m);
      }
      return g;
    },
  },
  {
    id: 'shumai',
    name: 'しゅうまい',
    category: '主菜',
    nutri: { main: 0.5 },
    colors: { yellow: 0.5, brown: 0.5 },
    amount: 0.5,
    edible: true,
    mass: 0.6,
    pitch: 1.1,
    shapes: () => [{ kind: 'cyl', rt: 1.15, rb: 1.0, h: 1.4, seg: 10, pos: [0, 0.05, 0] }],
    build: () => {
      const wrap = memo('g.shumai', () => {
        const c = new THREE.CylinderGeometry(1.15, 1.0, 1.3, 48, 3, true);
        const p = c.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const z = p.getZ(i);
          const k = 1 + 0.06 * Math.cos(Math.atan2(z, x) * 14) * Math.max(0, p.getY(i) / 0.65);
          p.setX(i, x * k);
          p.setZ(i, z * k);
        }
        c.computeVertexNormals();
        const bottom = new THREE.CircleGeometry(1.0, 32);
        bottom.rotateX(Math.PI / 2);
        bottom.translate(0, -0.65, 0);
        return mergeGeometries([c.toNonIndexed(), bottom.toNonIndexed()]);
      });
      const meat = memo('g.shumai_meat', () => {
        const b = bumpify(puckGeo(1.0, 0.55, 0.5, 40), 0.05, 4, 0.02, 3);
        b.translate(0, 0.5, 0);
        return b;
      });
      const pea = memo('g.pea', () => new THREE.SphereGeometry(0.24, 16, 10));
      const peaMesh = mesh(
        pea,
        memo('m.pea', () => glossy('#5cb83a', 0.4, 0.5)),
      );
      peaMesh.position.y = 0.85;
      return group(
        mesh(
          wrap,
          memo('m.shumai', () => std('#f3e4b4', 0.55, { side: THREE.DoubleSide })),
        ),
        mesh(
          meat,
          memo('m.shumai_meat', () => std('#c48a5e', 0.6)),
        ),
        peaMesh,
      );
    },
  },
  {
    id: 'egg',
    name: 'ゆで卵',
    category: '主菜',
    nutri: { main: 0.5 },
    colors: { white: 0.6, yellow: 0.4 },
    amount: 0.5,
    edible: true,
    mass: 0.6,
    pitch: 1.0,
    shapes: () => [{ kind: 'cyl', rt: 1.3, rb: 0.75, h: 1.4, seg: 12, pos: [0, -0.05, 0] }],
    build: () => {
      const white = memo('g.egg_white', () => {
        const dome = new THREE.SphereGeometry(
          1.3,
          32,
          16,
          0,
          Math.PI * 2,
          Math.PI / 2,
          Math.PI / 2,
        );
        dome.scale(1, 0.95, 1);
        const cap = new THREE.CircleGeometry(1.3, 40);
        cap.rotateX(-Math.PI / 2);
        const g = mergeGeometries([dome.toNonIndexed(), cap.toNonIndexed()]);
        g.translate(0, 0.45, 0);
        return g;
      });
      const yolk = memo('g.egg_yolk', () => {
        const y = new THREE.SphereGeometry(0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
        y.scale(1, 0.5, 1);
        y.translate(0, 0.45, 0);
        return y;
      });
      return group(
        mesh(
          white,
          memo('m.egg_white', () => glossy('#fbfaf4', 0.35, 0.4)),
        ),
        mesh(
          yolk,
          memo('m.egg_yolk', () => std('#f6b81b', 0.5)),
        ),
      );
    },
  },

  // ---------- 副菜 ----------
  {
    id: 'chikuwa',
    name: 'ちくわ',
    category: '副菜',
    nutri: { main: 0.3 },
    colors: { brown: 0.6, white: 0.4 },
    amount: 0.5,
    edible: true,
    mass: 0.5,
    round: true,
    pitch: 1.1,
    shapes: () => [{ kind: 'cyl', rt: 0.8, rb: 0.8, h: 4.0, seg: 10, rot: RZ }],
    build: () => {
      const g = memo('g.chikuwa', () => {
        const prof = [
          [0.42, -1.95],
          [0.72, -2.0],
          [0.8, -1.85],
          [0.8, 1.85],
          [0.72, 2.0],
          [0.42, 1.95],
          [0.38, 0],
          [0.42, -1.95],
        ].map(([r, y]) => new THREE.Vector2(r, y));
        const curve = new THREE.SplineCurve(prof);
        const l = new THREE.LatheGeometry(curve.getPoints(60), 40);
        const p = l.attributes.position;
        const cols: number[] = [];
        const brown = new THREE.Color('#c98345');
        const dark = new THREE.Color('#94562a');
        const cream = new THREE.Color('#f2e3c6');
        const c = new THREE.Color();
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const r = Math.hypot(x, z);
          if (r > 0.7 && Math.abs(y) < 1.9) {
            const a = Math.atan2(z, x);
            const k = 0.5 + 0.5 * Math.sin(y * 4 + Math.sin(a * 3) * 1.5);
            c.copy(brown).lerp(dark, k * 0.7);
          } else c.copy(cream);
          cols.push(c.r, c.g, c.b);
        }
        l.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        l.rotateZ(Math.PI / 2);
        return l;
      });
      return group(
        mesh(
          g,
          memo('m.chikuwa', () =>
            std('#ffffff', 0.6, { vertexColors: true, side: THREE.DoubleSide }),
          ),
        ),
      );
    },
  },
  {
    id: 'potesara',
    name: 'ポテトサラダ',
    short: 'ポテサラ',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { white: 0.8, yellow: 0.2 },
    amount: 0.6,
    edible: true,
    mass: 0.8,
    pitch: 0.9,
    shapes: () => [{ kind: 'cyl', rt: 1.0, rb: 1.55, h: 1.5, seg: 10, pos: [0, 0.2, 0] }],
    build: () => {
      const g = memo('g.potesara', () => {
        const b = bumpify(new THREE.IcosahedronGeometry(1.6, 4), 0.16, 2.2, 0.05, 11);
        b.scale(1, 0.62, 1);
        const p = b.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -0.55));
        b.computeVertexNormals();
        return b;
      });
      const bits = (seed: number) =>
        memo(`g.potebits${seed}`, () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 5; i++) {
            const a = seed * 1.3 + i * 1.26;
            const rr = 0.35 + ((i * 37 + seed * 11) % 7) * 0.12;
            const y = 0.95 * Math.sqrt(Math.max(0, 1 - (rr / 1.6) ** 2)) - 0.05;
            const box = new RoundedBoxGeometry(0.28, 0.28, 0.28, 1, 0.05);
            box.rotateY(a);
            box.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
            parts.push(box);
          }
          return mergeGeometries(parts);
        });
      return group(
        mesh(
          g,
          memo('m.potesara', () => std('#f4e7b8', 0.7)),
        ),
        mesh(
          bits(1),
          memo('m.carrot', () => std('#ef7d33', 0.5)),
        ),
        mesh(
          bits(2),
          memo('m.cucumber', () => std('#7cbf4a', 0.5)),
        ),
      );
    },
  },
  {
    id: 'kinpira',
    name: 'きんぴら',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { brown: 0.7, red: 0.3 },
    amount: 0.5,
    edible: true,
    mass: 0.9,
    pitch: 1.0,
    shapes: () => [{ kind: 'cyl', rt: 1.75, rb: 1.35, h: 1.8, seg: 10 }],
    build: () => {
      const sticks = (seed: number, n: number) =>
        memo(`g.kinpira${seed}`, () => {
          const parts: THREE.BufferGeometry[] = [];
          let s = seed * 7919;
          const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
          for (let i = 0; i < n; i++) {
            const b = new THREE.BoxGeometry(0.14, 0.12, 1.5);
            b.rotateX((rnd() - 0.5) * 0.6);
            b.rotateY(rnd() * Math.PI);
            const a = rnd() * Math.PI * 2;
            const r = rnd() * 1.0;
            b.translate(Math.cos(a) * r, 0.55 + rnd() * 0.35, Math.sin(a) * r);
            parts.push(b);
          }
          return mergeGeometries(parts);
        });
      return group(
        mesh(
          cupGeometry(),
          memo('m.cup_green', () => std('#bfe3a6', 0.6, { side: THREE.DoubleSide })),
        ),
        mesh(
          sticks(1, 18),
          memo('m.gobo', () => glossy('#6b3d1f', 0.4, 0.5)),
        ),
        mesh(
          sticks(2, 8),
          memo('m.carrot', () => std('#ef7d33', 0.5)),
        ),
      );
    },
  },
  {
    id: 'hourenso',
    name: 'ほうれん草',
    category: '副菜',
    nutri: { veg: 0.6 },
    colors: { green: 1 },
    amount: 0.5,
    edible: true,
    mass: 0.5,
    pitch: 0.9,
    shapes: () => [{ kind: 'cyl', rt: 0.9, rb: 1.3, h: 0.9, seg: 10 }],
    build: () => {
      const leaves = memo('g.hourenso', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 7; i++) {
          const s = bumpify(new THREE.SphereGeometry(0.5, 16, 10), 0.05, 5, 0.02, i);
          s.scale(1.7, 0.32, 0.6);
          s.rotateY(i * 0.9);
          s.translate(Math.cos(i * 2.1) * 0.35, -0.25 + i * 0.08, Math.sin(i * 2.1) * 0.3);
          parts.push(s);
        }
        return mergeGeometries(parts);
      });
      const stems = memo('g.hourenso_stem', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++) {
          const c = new THREE.CylinderGeometry(0.07, 0.07, 1.4, 6);
          c.rotateZ(Math.PI / 2);
          c.rotateY(i * 0.7);
          c.translate(0, -0.2 + i * 0.12, 0);
          parts.push(c);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          leaves,
          memo('m.hourenso', () => std('#2f6e2b', 0.45)),
        ),
        mesh(
          stems,
          memo('m.hourenso_stem', () => std('#9ccc65', 0.5)),
        ),
      );
    },
  },
  {
    id: 'ninjin',
    name: '花にんじん',
    category: '副菜',
    nutri: { veg: 0.3 },
    colors: { red: 0.6, yellow: 0.4 },
    amount: 0.3,
    edible: true,
    mass: 0.3,
    pitch: 1.3,
    shapes: () => [{ kind: 'cyl', rt: 1.0, rb: 1.0, h: 0.55, seg: 10 }],
    build: () => {
      const g = memo('g.ninjin', () => {
        const s = new THREE.Shape();
        for (let i = 0; i <= 80; i++) {
          const a = (i / 80) * Math.PI * 2;
          const r = 0.82 + 0.2 * Math.cos(a * 5);
          if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        const e = new THREE.ExtrudeGeometry(s, {
          depth: 0.35,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.06,
          bevelSegments: 2,
        });
        e.rotateX(-Math.PI / 2);
        e.center();
        return e;
      });
      const core = memo('g.ninjin_core', () => {
        const c = new THREE.CircleGeometry(0.42, 24);
        c.rotateX(-Math.PI / 2);
        c.translate(0, 0.26, 0);
        return c;
      });
      return group(
        mesh(
          g,
          memo('m.ninjin', () => glossy('#f07526', 0.45, 0.4)),
        ),
        mesh(
          core,
          memo('m.ninjin_core', () => std('#f8a25a', 0.5)),
        ),
      );
    },
  },
  {
    id: 'edamame',
    name: '枝豆',
    category: '副菜',
    nutri: { veg: 0.3 },
    colors: { green: 1 },
    amount: 0.3,
    edible: true,
    mass: 0.2,
    pitch: 1.4,
    shapes: () => [{ kind: 'box', half: [1.25, 0.35, 0.42] }],
    build: () => {
      const pod = memo('g.edamame', () => {
        const c = new THREE.CapsuleGeometry(0.42, 1.6, 6, 14);
        c.rotateZ(Math.PI / 2);
        c.scale(1, 0.65, 0.85);
        return c;
      });
      const beans = memo('g.edamame_beans', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const x of [-0.62, 0, 0.62]) {
          const s = new THREE.SphereGeometry(0.38, 16, 10);
          s.scale(1, 0.75, 0.9);
          s.translate(x, 0.08, 0);
          parts.push(s);
        }
        return mergeGeometries(parts);
      });
      const mat = memo('m.edamame', () => std('#86c240', 0.5));
      return group(mesh(pod, mat), mesh(beans, mat));
    },
  },

  // ---------- その他 ----------
  {
    id: 'takuan',
    name: 'たくあん',
    category: 'アクセント',
    nutri: {},
    colors: { yellow: 1 },
    amount: 0.25,
    edible: true,
    mass: 0.25,
    pitch: 1.4,
    shapes: () => [{ kind: 'box', half: [1.55, 0.38, 1.05], pos: [0.25, 0.12, 0] }],
    build: () => {
      const g = memo('g.takuan', () => puckGeo(1.05, 0.32, 0.35, 40));
      const mat = memo('m.takuan', () => glossy('#f2cf2a', 0.4, 0.4));
      const a = mesh(g, mat);
      const b = mesh(g, mat);
      b.position.set(0.55, 0.25, 0);
      b.rotation.z = 0.22;
      return group(a, b);
    },
  },
  {
    id: 'usagi',
    name: 'うさぎりんご',
    short: 'りんご',
    category: 'アクセント',
    nutri: { veg: 0.2 },
    colors: { red: 0.5, white: 0.5 },
    amount: 0.4,
    edible: true,
    mass: 0.4,
    pitch: 1.2,
    shapes: () => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI;
        pts.push([Math.cos(a) * 1.55, Math.sin(a) * 1.55 - 0.8]);
      }
      return [{ kind: 'prism', pts, depth: 1.1 }];
    },
    build: () => {
      const semi = (r: number) => {
        const s = new THREE.Shape();
        s.moveTo(r, 0);
        s.absarc(0, 0, r, 0, Math.PI, false);
        s.lineTo(r, 0);
        return s;
      };
      const skin = memo('g.usagi', () => {
        const e = new THREE.ExtrudeGeometry(semi(1.5), {
          depth: 0.9,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.06,
          bevelSegments: 2,
          curveSegments: 24,
        });
        e.translate(0, -0.8, -0.45);
        return e;
      });
      const flesh = memo('g.usagi_flesh', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const z of [-0.54, 0.54]) {
          const f = new THREE.ShapeGeometry(semi(1.3), 24);
          if (z < 0) f.rotateY(Math.PI);
          f.translate(0, -0.8, z);
          parts.push(f);
        }
        return mergeGeometries(parts);
      });
      const ear = memo('g.usagi_ear', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.22, 0);
        s.lineTo(0.22, 0);
        s.lineTo(0, 0.9);
        s.closePath();
        const e = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false });
        e.translate(0, 0, -0.06);
        return e;
      });
      const red = memo('m.usagi', () => glossy('#d9283a', 0.35, 0.7));
      const g = group(
        mesh(skin, red),
        mesh(
          flesh,
          memo('m.apple', () => std('#f7efc8', 0.5)),
        ),
      );
      for (const s of [-1, 1]) {
        const e = mesh(ear, red);
        e.position.set(s * 0.32, 0.62, -0.15);
        e.rotation.set(-0.5, 0, s * -0.15);
        g.add(e);
      }
      return g;
    },
  },
  {
    id: 'ichigo',
    name: 'いちご',
    category: 'アクセント',
    nutri: { veg: 0.2 },
    colors: { red: 0.9, green: 0.1 },
    amount: 0.35,
    edible: true,
    mass: 0.3,
    round: true,
    pitch: 1.3,
    shapes: () => [{ kind: 'sphere', r: 0.78, pos: [0, -0.2, 0] }],
    build: () => {
      const g = memo('g.ichigo', () => {
        const curve = new THREE.SplineCurve(
          [
            [0.01, -1.25],
            [0.25, -1.05],
            [0.5, -0.7],
            [0.72, -0.25],
            [0.8, 0.15],
            [0.7, 0.42],
            [0.35, 0.55],
            [0.01, 0.56],
          ].map(([r, y]) => new THREE.Vector2(r, y)),
        );
        return bumpify(new THREE.LatheGeometry(curve.getPoints(40), 40), 0.025, 9, 0.01, 5);
      });
      const calyx = memo('g.ichigo_calyx', () => {
        const s = new THREE.ExtrudeGeometry(starShape(6, 0.55, 0.2), {
          depth: 0.05,
          bevelEnabled: false,
        });
        s.rotateX(-Math.PI / 2);
        s.translate(0, 0.55, 0);
        return s;
      });
      // つぶつぶ（表面の頂点からまばらに拾う）
      const seeds = memo('g.ichigo_seeds', () => {
        const parts: THREE.BufferGeometry[] = [];
        const p = g.attributes.position;
        const n = g.attributes.normal;
        for (let i = 0; i < p.count; i += 23) {
          const y = p.getY(i);
          if (y < -1.0 || y > 0.35) continue;
          const s = new THREE.SphereGeometry(0.045, 6, 4);
          s.scale(1, 1.6, 1);
          s.translate(
            p.getX(i) + n.getX(i) * 0.02,
            y + n.getY(i) * 0.02,
            p.getZ(i) + n.getZ(i) * 0.02,
          );
          parts.push(s);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          g,
          memo('m.ichigo', () => glossy('#e3262f', 0.3, 0.9)),
        ),
        mesh(
          seeds,
          memo('m.seed', () => std('#f6d24a', 0.5)),
        ),
        mesh(
          calyx,
          memo('m.calyx', () => std('#2e8b3e', 0.45)),
        ),
      );
    },
  },
];

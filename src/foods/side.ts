// 副菜
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { spiralTexture } from '../textures';
import { memo, std, glossy, mesh, group, bumpify, starShape, type FoodDef } from './kit';

function lettuceGeo(): THREE.BufferGeometry {
  return memo('g.lettuce', () => {
    const rings = 14;
    const segs = 72;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const inner = new THREE.Color('#e2f4b4');
    const outer = new THREE.Color('#5fb236');
    const c = new THREE.Color();
    pos.push(0, 0.1, 0);
    c.copy(inner);
    col.push(c.r, c.g, c.b);
    for (let r = 1; r <= rings; r++) {
      const s = r / rings;
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const edge = 1 + 0.07 * Math.sin(a * 9) + 0.04 * Math.sin(a * 23);
        const x = Math.cos(a) * 3.0 * s * edge;
        const z = Math.sin(a) * 2.1 * s * edge;
        const y = 0.1 + 0.35 * Math.pow(s, 3) * Math.sin(a * 15) + 0.28 * s * s;
        pos.push(x, y, z);
        c.copy(inner).lerp(outer, Math.pow(s, 1.4));
        col.push(c.r, c.g, c.b);
      }
    }
    const at = (r: number, k: number) => (r === 0 ? 0 : 1 + (r - 1) * segs + (k % segs));
    for (let k = 0; k < segs; k++) idx.push(0, at(1, k + 1), at(1, k));
    for (let r = 1; r < rings; r++) {
      for (let k = 0; k < segs; k++) {
        const a = at(r, k);
        const b = at(r, k + 1);
        const cc = at(r + 1, k);
        const d = at(r + 1, k + 1);
        idx.push(a, b, d, a, d, cc);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

export const SIDE: FoodDef[] = [
  {
    id: 'tamago',
    name: '卵焼き',
    category: '副菜',
    nutri: { main: 0.5, veg: 0.3 },
    colors: { yellow: 1 },
    amount: 0.8,
    edible: true,
    mass: 1.4,
    pitch: 0.95,
    shapes: () => [{ kind: 'box', half: [1.3, 1.25, 1.7] }],
    build: () => {
      const g = memo('g.tamago', () => new RoundedBoxGeometry(2.6, 2.5, 3.4, 4, 0.55));
      const mats = memo('m.tamago', () => {
        const side = std('#ffffff', 0.45, { map: spiralTexture() });
        const plain = std('#f9d659', 0.45);
        return [plain, plain, plain, plain, side, side];
      });
      return group(mesh(g, mats));
    },
  },
  {
    id: 'broccoli',
    name: 'ブロッコリー',
    category: '副菜',
    nutri: { veg: 0.6 },
    colors: { green: 1 },
    amount: 0.6,
    edible: true,
    mass: 0.7,
    pitch: 1.1,
    shapes: () => [
      { kind: 'sphere', r: 1.2, pos: [0, 0.4, 0] },
      { kind: 'box', half: [0.38, 0.5, 0.38], pos: [0, -0.75, 0] },
    ],
    build: () => {
      const g = memo('g.floret', () => {
        const parts: THREE.BufferGeometry[] = [];
        const top = bumpify(new THREE.IcosahedronGeometry(0.7, 3), 0.1, 4.5, 0.03, 1);
        top.translate(0, 0.65, 0);
        parts.push(top);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const f = bumpify(new THREE.IcosahedronGeometry(0.58, 3), 0.09, 4.5, 0.03, i + 2);
          f.translate(Math.cos(a) * 0.72, 0.3, Math.sin(a) * 0.72);
          parts.push(f);
        }
        return mergeGeometries(parts);
      });
      const stemGeo = memo('g.stem', () => {
        const s = new THREE.CylinderGeometry(0.32, 0.45, 1.3, 14);
        s.translate(0, -0.55, 0);
        return s;
      });
      return group(
        mesh(
          g,
          memo('m.floret', () => std('#2f8a3a', 0.7)),
        ),
        mesh(
          stemGeo,
          memo('m.stem', () => std('#a8cc6b', 0.55)),
        ),
      );
    },
  },
  {
    id: 'tomato',
    name: 'プチトマト',
    category: '副菜',
    nutri: { veg: 0.4 },
    colors: { red: 1 },
    amount: 0.4,
    edible: true,
    mass: 0.5,
    round: true,
    pitch: 1.3,
    shapes: () => [{ kind: 'sphere', r: 1.08 }],
    build: () => {
      const g = memo('g.tomato', () => {
        const s = new THREE.SphereGeometry(1.15, 32, 24);
        s.scale(1, 0.88, 1);
        return s;
      });
      const calyxGeo = memo('g.calyx', () => {
        const s = new THREE.ExtrudeGeometry(starShape(5, 0.62, 0.16), {
          depth: 0.06,
          bevelEnabled: false,
        });
        s.rotateX(-Math.PI / 2);
        return s;
      });
      const stemGeo = memo('g.tstem', () => new THREE.CylinderGeometry(0.06, 0.08, 0.32, 8));
      const green = memo('m.calyx', () => std('#2e8b3e', 0.45));
      const calyx = mesh(calyxGeo, green);
      calyx.position.y = 0.96;
      const stem = mesh(stemGeo, green);
      stem.position.y = 1.15;
      return group(
        mesh(
          g,
          memo('m.tomato', () => glossy('#e3342b', 0.25, 1)),
        ),
        calyx,
        stem,
      );
    },
  },
  {
    id: 'lettuce',
    name: 'レタス',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { green: 1 },
    amount: 0.7,
    edible: true,
    mass: 0.4,
    pitch: 0.9,
    shapes: () => [{ kind: 'box', half: [2.9, 0.3, 2.0], pos: [0, 0.2, 0] }],
    build: () =>
      group(
        mesh(
          lettuceGeo(),
          memo('m.lettuce', () =>
            std('#ffffff', 0.5, { vertexColors: true, side: THREE.DoubleSide }),
          ),
        ),
      ),
  },
  {
    id: 'chikuwa',
    name: 'ちくわきゅうり',
    short: 'ちくわ',
    category: '副菜',
    nutri: { main: 0.2, veg: 0.2 },
    colors: { brown: 0.4, white: 0.3, green: 0.3 },
    amount: 0.5,
    edible: true,
    mass: 0.5,
    pitch: 1.1,
    // ななめに切った 2 切れを並べたもの
    shapes: () => [{ kind: 'box', half: [1.75, 0.8, 1.6] }],
    build: () => {
      const L = 2.2;
      const SHEAR = 0.75;
      // 断面を斜めにする：高さに応じて長さ方向へずらす（2 つの切り口は平行）
      const shear = (g: THREE.BufferGeometry) => {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + p.getY(i) * SHEAR);
        g.computeVertexNormals();
        return g;
      };
      const tube = memo('g.chikuwa_tube', () => {
        const c = new THREE.CylinderGeometry(0.8, 0.8, L, 40, 24, true);
        c.rotateZ(Math.PI / 2);
        // 焼き色：上側ほどこんがり、ところどころ濃い焼きムラ
        const p = c.attributes.position;
        const brown = new THREE.Color('#b9702f');
        const dark = new THREE.Color('#6f3a16');
        const cream = new THREE.Color('#f2e3c4');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const a = Math.atan2(z, y);
          // ちくわらしい、ねじれた焼き目の筋
          const k = Math.pow(0.5 + 0.5 * Math.sin(x * 7 + a * 2 + Math.sin(a * 5) * 0.8), 2);
          const top = THREE.MathUtils.smoothstep(y, -0.7, 0.1);
          col
            .copy(cream)
            .lerp(brown, top)
            .lerp(dark, k * 0.7 * top);
          cols.push(col.r, col.g, col.b);
        }
        c.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return shear(c);
      });
      const face = memo('g.chikuwa_face', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const side of [-1, 1]) {
          const r = new THREE.RingGeometry(0.38, 0.8, 32, 1);
          r.rotateY((side * Math.PI) / 2);
          r.translate((side * L) / 2, 0, 0);
          parts.push(r);
        }
        return shear(mergeGeometries(parts));
      });
      const cuke = memo('g.chikuwa_cuke', () => {
        const c = new THREE.CylinderGeometry(0.37, 0.37, L, 20, 1, true);
        c.rotateZ(Math.PI / 2);
        return shear(c);
      });
      const cukeFace = memo('g.chikuwa_cukeface', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const side of [-1, 1]) {
          const c = new THREE.CircleGeometry(0.37, 24);
          // 切り口：外側は濃い緑の皮、中は淡い緑、真ん中に種
          const p = c.attributes.position;
          const cols: number[] = [];
          const skin = new THREE.Color('#2f6b2a');
          const flesh = new THREE.Color('#cfe6a0');
          const seed = new THREE.Color('#eef3cf');
          const col = new THREE.Color();
          for (let i = 0; i < p.count; i++) {
            const rr = Math.hypot(p.getX(i), p.getY(i));
            col.copy(seed).lerp(flesh, THREE.MathUtils.smoothstep(rr, 0.08, 0.18));
            col.lerp(skin, THREE.MathUtils.smoothstep(rr, 0.3, 0.36));
            cols.push(col.r, col.g, col.b);
          }
          c.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
          c.rotateY((side * Math.PI) / 2);
          c.translate((side * L) / 2 + side * 0.01, 0, 0);
          parts.push(c);
        }
        return shear(mergeGeometries(parts));
      });
      const tubeMat = memo('m.chikuwa', () =>
        std('#ffffff', 0.6, { vertexColors: true, side: THREE.DoubleSide }),
      );
      const faceMat = memo('m.chikuwa_face', () => std('#f2e5c9', 0.65));
      const cukeMat = memo('m.chikuwa_cuke', () => std('#2f6b2a', 0.45));
      const cukeFaceMat = memo('m.chikuwa_cukeface', () =>
        std('#ffffff', 0.5, { vertexColors: true }),
      );
      const piece = () =>
        group(
          mesh(tube, tubeMat),
          mesh(face, faceMat),
          mesh(cuke, cukeMat),
          mesh(cukeFace, cukeFaceMat),
        );
      const a = piece();
      a.position.set(-0.15, 0, -0.8);
      const b = piece();
      b.position.set(0.25, 0, 0.8);
      b.rotation.y = 0.18;
      return group(a, b);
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
        const b = bumpify(new THREE.IcosahedronGeometry(1.6, 3), 0.16, 2.2, 0.05, 11);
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
];

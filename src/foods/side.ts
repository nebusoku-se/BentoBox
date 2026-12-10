// 副菜
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { spiralTexture, tamagoSkinTexture } from '../textures';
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.78 }],
    shapes: () => [{ kind: 'box', half: [1.3, 1.25, 1.7] }],
    build: () => {
      const g = memo('g.tamago', () => new RoundedBoxGeometry(2.6, 2.5, 3.4, 4, 0.55));
      const mats = memo('m.tamago', () => {
        const side = std('#ffffff', 0.45, { map: spiralTexture() });
        const skin = std('#ffffff', 0.48, { map: tamagoSkinTexture() });
        return [skin, skin, skin, skin, side, side];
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.78 }],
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
        const merged = mergeGeometries(parts);
        // つぼみの粒感・奥まった谷間の深み（濃い深緑〜明るい黄緑）
        const pos = merged.attributes.position;
        const norm = merged.attributes.normal;
        const deep = new THREE.Color('#1d5e26');
        const mid = new THREE.Color('#2f8c39');
        const tip = new THREE.Color('#5fb248');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const bud = 0.5 + 0.5 * Math.sin(x * 16 + z * 13) * Math.cos(y * 17 - x * 11);
          const up = Math.max(0, norm.getY(i));
          col
            .copy(deep)
            .lerp(mid, THREE.MathUtils.clamp(0.35 + up * 0.5 + bud * 0.25, 0, 1))
            .lerp(tip, THREE.MathUtils.clamp(up * bud * 0.45, 0, 1));
          cols.push(col.r, col.g, col.b);
        }
        merged.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return merged;
      });
      const stemGeo = memo('g.stem', () => {
        const s = new THREE.CylinderGeometry(0.32, 0.45, 1.3, 14);
        s.translate(0, -0.55, 0);
        return s;
      });
      return group(
        mesh(
          g,
          memo('m.floret', () => std('#ffffff', 0.72, { vertexColors: true })),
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
    variants: [
      { label: '赤' },
      {
        label: '黄色',
        build: () => {
          const g = memo('g.tomato_y', () => {
            const s = new THREE.SphereGeometry(1.15, 32, 24);
            s.scale(1, 0.88, 1);
            const pos = s.attributes.position;
            const body = new THREE.Color('#f4c41c');
            const crown = new THREE.Color('#f9e25a');
            const col = new THREE.Color();
            const cols: number[] = [];
            for (let i = 0; i < pos.count; i++) {
              const t = THREE.MathUtils.smoothstep(pos.getY(i), 0.55, 1.0);
              col.copy(body).lerp(crown, t * 0.65);
              cols.push(col.r, col.g, col.b);
            }
            s.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
            return s;
          });
          const calyxGeo = memo('g.calyx', () => {
            const s = new THREE.ExtrudeGeometry(starShape(5, 0.66, 0.16), {
              depth: 0.05,
              bevelEnabled: false,
            });
            s.rotateX(-Math.PI / 2);
            const p = s.attributes.position;
            for (let i = 0; i < p.count; i++) {
              const r = Math.hypot(p.getX(i), p.getZ(i));
              p.setY(i, p.getY(i) - r * r * 0.28);
            }
            s.computeVertexNormals();
            return s;
          });
          const stemGeo = memo('g.tstem', () => new THREE.CylinderGeometry(0.06, 0.08, 0.32, 8));
          const green = memo('m.calyx', () => std('#2e8b3e', 0.45));
          const calyx = mesh(calyxGeo, green);
          calyx.position.y = 0.99;
          const stem = mesh(stemGeo, green);
          stem.position.y = 1.15;
          return group(
            mesh(
              g,
              memo(
                'm.tomato',
                () =>
                  new THREE.MeshPhysicalMaterial({
                    color: '#ffffff',
                    vertexColors: true,
                    roughness: 0.22,
                    metalness: 0,
                    clearcoat: 1,
                    clearcoatRoughness: 0.12,
                  }),
              ),
            ),
            calyx,
            stem,
          );
        },
      },
      { label: '小さめ', scale: 0.78 },
    ],
    shapes: () => [{ kind: 'sphere', r: 1.08 }],
    build: () => {
      const g = memo('g.tomato', () => {
        const s = new THREE.SphereGeometry(1.15, 32, 24);
        s.scale(1, 0.88, 1);
        const pos = s.attributes.position;
        const body = new THREE.Color('#e22d24');
        const crown = new THREE.Color('#f45836');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const t = THREE.MathUtils.smoothstep(pos.getY(i), 0.55, 1.0);
          col.copy(body).lerp(crown, t * 0.65);
          cols.push(col.r, col.g, col.b);
        }
        s.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return s;
      });
      const calyxGeo = memo('g.calyx', () => {
        const s = new THREE.ExtrudeGeometry(starShape(5, 0.66, 0.16), {
          depth: 0.05,
          bevelEnabled: false,
        });
        s.rotateX(-Math.PI / 2);
        // 葉先を実の丸みに沿って少し垂らす
        const p = s.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const r = Math.hypot(p.getX(i), p.getZ(i));
          p.setY(i, p.getY(i) - r * r * 0.28);
        }
        s.computeVertexNormals();
        return s;
      });
      const stemGeo = memo('g.tstem', () => new THREE.CylinderGeometry(0.06, 0.08, 0.32, 8));
      const green = memo('m.calyx', () => std('#2e8b3e', 0.45));
      const calyx = mesh(calyxGeo, green);
      calyx.position.y = 0.99;
      const stem = mesh(stemGeo, green);
      stem.position.y = 1.15;
      return group(
        mesh(
          g,
          memo(
            'm.tomato',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.22,
                metalness: 0,
                clearcoat: 1,
                clearcoatRoughness: 0.12,
              }),
          ),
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.72 }],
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.78 }],
    // ななめに切った 2 切れを並べたもの
    shapes: () => [{ kind: 'box', half: [1.9, 0.8, 1.7], pos: [0.05, 0, 0.09] }],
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.75 }],
    shapes: () => [{ kind: 'cyl', rt: 1.0, rb: 1.55, h: 1.5, seg: 10, pos: [0, 0.2, 0] }],
    build: () => {
      const g = memo('g.potesara', () => {
        const b = bumpify(new THREE.IcosahedronGeometry(1.6, 3), 0.16, 2.2, 0.05, 11);
        b.scale(1, 0.62, 1);
        const p = b.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -0.55));
        b.computeVertexNormals();
        // マヨとじゃがいもの淡い粒感ムラ
        const cream = new THREE.Color('#f7edd0');
        const potato = new THREE.Color('#ead89e');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const m = 0.5 + 0.5 * Math.sin(x * 7.5 + z * 6.3) * Math.cos(y * 8.1);
          col.copy(cream).lerp(potato, m * 0.45);
          cols.push(col.r, col.g, col.b);
        }
        b.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return b;
      });
      const bits = (seed: number) =>
        memo(`g.potebits${seed}`, () => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 6; i++) {
            const a = seed * 1.3 + i * 1.05;
            const rr = 0.32 + ((i * 37 + seed * 11) % 7) * 0.13;
            const y = 0.95 * Math.sqrt(Math.max(0, 1 - (rr / 1.6) ** 2)) - 0.05;
            const box = new RoundedBoxGeometry(0.28, 0.28, 0.28, 1, 0.05);
            box.rotateY(a);
            box.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
            parts.push(box);
          }
          return mergeGeometries(parts);
        });
      const pepper = memo('g.pote_pepper', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 10; i++) {
          const a = i * 2.1 + 0.4;
          const rr = 0.2 + ((i * 23) % 9) * 0.11;
          const y = 0.98 * Math.sqrt(Math.max(0, 1 - (rr / 1.6) ** 2));
          const s = new THREE.IcosahedronGeometry(0.055, 0);
          s.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
          parts.push(s.index ? s.toNonIndexed() : s);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          g,
          memo('m.potesara', () => std('#ffffff', 0.68, { vertexColors: true })),
        ),
        mesh(
          bits(1),
          memo('m.carrot', () => std('#ef7d33', 0.5)),
        ),
        mesh(
          bits(2),
          memo('m.cucumber', () => std('#7cbf4a', 0.5)),
        ),
        mesh(
          pepper,
          memo('m.pote_pepper', () => std('#2c2520', 0.6)),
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.75 }],
    shapes: () => [{ kind: 'cyl', rt: 0.75, rb: 1.08, h: 0.83, seg: 10, pos: [0.08, 0, -0.08] }],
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
      const sesame = memo('g.hourenso_sesame', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 12; i++) {
          const a = i * 2.3;
          const r = 0.2 + ((i * 19) % 7) * 0.12;
          const s = new THREE.SphereGeometry(0.065, 6, 4);
          s.scale(1.6, 0.5, 0.9);
          s.rotateY(a);
          s.translate(Math.cos(a) * r, 0.28 + (i % 3) * 0.05, Math.sin(a) * r);
          parts.push(s.index ? s.toNonIndexed() : s);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          leaves,
          memo('m.hourenso', () => glossy('#296626', 0.42, 0.35)),
        ),
        mesh(
          stems,
          memo('m.hourenso_stem', () => std('#9ccc65', 0.5)),
        ),
        mesh(
          sesame,
          memo('m.hourenso_sesame', () => std('#f4e8c8', 0.5)),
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
        // 中心の淡い芯〜外側の濃いオレンジ＋ねじり梅風の飾り切り濃淡を1メッシュで表現
        const pos = e.attributes.position;
        const coreCol = new THREE.Color('#f9b066');
        const bright = new THREE.Color('#f57b26');
        const shade = new THREE.Color('#d05414');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const r = Math.hypot(x, z);
          const a = Math.atan2(z, x);
          const groove = Math.pow(0.5 - 0.5 * Math.cos(a * 5), 2);
          const coreMix = 1 - THREE.MathUtils.smoothstep(r, 0.28, 0.52);
          col
            .copy(bright)
            .lerp(shade, groove * 0.52)
            .lerp(coreCol, coreMix * 0.85);
          cols.push(col.r, col.g, col.b);
        }
        e.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return e;
      });
      return group(
        mesh(
          g,
          memo(
            'm.ninjin',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.42,
                metalness: 0,
                clearcoat: 0.45,
                clearcoatRoughness: 0.2,
              }),
          ),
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
      // 3つの豆のふくらみ・くびれ・両端の尖りを1つの滑らかなさやで一体造形
      const pod = memo('g.edamame_v2', () => {
        const s = new THREE.SphereGeometry(1, 48, 22);
        const p = s.attributes.position;
        const podHi = new THREE.Color('#8ec842');
        const beanCol = new THREE.Color('#5da828');
        const podLo = new THREE.Color('#5b8c26');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const ux = p.getX(i); // -1..1
          const uy = p.getY(i);
          const uz = p.getZ(i);
          const x = ux * 1.38;
          // 3粒の豆のふくらみ（-0.68, 0, +0.68）
          const b1 = Math.exp(-(((x + 0.68) / 0.28) ** 2));
          const b2 = Math.exp(-((x / 0.29) ** 2));
          const b3 = Math.exp(-(((x - 0.68) / 0.28) ** 2));
          const bulge = Math.max(b1, b2, b3);
          const endTaper = Math.pow(Math.max(0.05, 1 - ux * ux), 0.35);
          const y = uy * (0.2 + 0.16 * bulge) * endTaper;
          // さやが少し弓なりに反る
          const z = uz * (0.28 + 0.13 * bulge) * endTaper + 0.16 * ux * ux - 0.08;
          p.setXYZ(i, x, y, z);
          col
            .copy(podLo)
            .lerp(podHi, 0.45 + 0.35 * bulge)
            .lerp(beanCol, bulge * 0.45);
          cols.push(col.r, col.g, col.b);
        }
        s.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        s.computeVertexNormals();
        return s;
      });
      return group(
        mesh(
          pod,
          memo('m.edamame_pod', () => std('#ffffff', 0.62, { vertexColors: true })),
        ),
      );
    },
  },
];

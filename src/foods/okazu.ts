// 主菜（おかず）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { friedTextures, hamburgTexture, salmonSkinTexture, salmonTexture } from '../textures';
import {
  memo,
  std,
  glossy,
  mesh,
  group,
  bumpify,
  boxUV,
  ellipsePts,
  puckGeo,
  RX,
  RZ,
  type FoodDef,
} from './kit';

function ebiGeo(): THREE.BufferGeometry {
  return memo('g.ebi', () => {
    const pts: THREE.Vector2[] = [];
    const N = 30;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const r = Math.pow(Math.sin(Math.PI * (0.02 + 0.96 * t)), 0.55) * (1 - 0.4 * t) * 1.0;
      pts.push(new THREE.Vector2(Math.max(r, 0.001), -3 + 6 * t));
    }
    let g: THREE.BufferGeometry = new THREE.LatheGeometry(pts, 28);
    g = bumpify(g, 0.1, 4.5, 0.06, 5);
    const R = 8;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const th = y / R;
      p.setXY(i, R - (R - x) * Math.cos(th), (R - x) * Math.sin(th));
    }
    g.rotateZ(-Math.PI / 2);
    g.rotateX(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
}

export const OKAZU: FoodDef[] = [
  {
    id: 'karaage',
    name: '唐揚げ',
    category: '主菜',
    nutri: { main: 0.6 },
    colors: { brown: 1 },
    amount: 0.6,
    edible: true,
    mass: 1,
    pitch: 1.0,
    variants: [{ label: 'ふつう' }, { label: '大きめ', scale: 1.25 }],
    shapes: () => [
      { kind: 'sphere', r: 1.12, pos: [-0.6, -0.17, 0.3] },
      { kind: 'sphere', r: 1.12, pos: [0.6, -0.17, 0.3] },
      { kind: 'sphere', r: 1.12, pos: [0, -0.07, -0.45] },
    ],
    build: () => {
      const g = memo('g.karaage', () => {
        const b = boxUV(bumpify(new THREE.IcosahedronGeometry(1.5, 3), 0.26, 1.5, 0.06, 3), 0.26);
        b.scale(1.15, 0.85, 1);
        // 衣の揚げムラ（凸部や上側をこんがり濃いキツネ色に）
        const p = b.attributes.position;
        const light = new THREE.Color('#fff0dc');
        const crisp = new THREE.Color('#b66a38');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const r = Math.hypot(x / 1.15, y / 0.85, z);
          const bump = THREE.MathUtils.clamp((r - 1.32) / 0.42, 0, 1);
          const top = Math.max(0, y / 1.4) * 0.25;
          const mottle = 0.5 + 0.5 * Math.sin(x * 3.7 + z * 2.9) * Math.cos(y * 4.3);
          col
            .copy(light)
            .lerp(crisp, THREE.MathUtils.clamp(bump * 0.65 + top + mottle * 0.2, 0, 1));
          cols.push(col.r, col.g, col.b);
        }
        b.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return b;
      });
      return group(
        mesh(
          g,
          memo('m.karaage', () => {
            const { map, bump } = friedTextures('#cf8033', '#8c4115', '#ebd0a0', 19);
            return std('#ffffff', 0.74, {
              map,
              bumpMap: bump,
              bumpScale: 0.45,
              vertexColors: true,
            });
          }),
        ),
      );
    },
  },
  {
    id: 'hamburg',
    name: 'ハンバーグ',
    category: '主菜',
    nutri: { main: 1.1 },
    colors: { brown: 1 },
    amount: 1.1,
    edible: true,
    mass: 2,
    pitch: 0.8,
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.78 }],
    shapes: () => [
      { kind: 'prism', pts: ellipsePts(2.5, 2.2, 12), depth: 1.45, rot: [-Math.PI / 2, 0, 0] },
    ],
    build: () => {
      const g = memo('g.hamburg', () => {
        const pts: THREE.Vector2[] = [];
        for (let i = 0; i <= 24; i++) {
          const t = -Math.PI / 2 + (i / 24) * Math.PI;
          pts.push(
            new THREE.Vector2(2.2 * Math.pow(Math.cos(t), 0.35) + 0.001, 0.68 * Math.sin(t)),
          );
        }
        const b = boxUV(bumpify(new THREE.LatheGeometry(pts, 48), 0.07, 2.5, 0.03, 4), 0.25);
        b.scale(1.15, 1, 1);
        return b;
      });
      const sg = memo('g.sauce', () => {
        const b = bumpify(
          new THREE.SphereGeometry(1.75, 40, 12, 0, Math.PI * 2, 0, 0.9),
          0.05,
          2,
          0,
          9,
        );
        b.scale(1.15, 0.3, 1);
        return b;
      });
      const sauce = mesh(
        sg,
        memo('m.sauce', () => glossy('#4e1c10', 0.16, 1)),
      );
      sauce.position.y = 0.38;
      // ソースの上の刻みパセリ
      const parsleyGeo = memo('g.hamburg_parsley', () => {
        const parts: THREE.BufferGeometry[] = [];
        const spots: [number, number, number][] = [
          [0, 0.93, 0],
          [0.32, 0.91, 0.18],
          [-0.28, 0.91, -0.15],
          [0.14, 0.92, -0.26],
          [-0.18, 0.91, 0.25],
        ];
        for (const [x, y, z] of spots) {
          const bit = new THREE.IcosahedronGeometry(0.11, 0);
          bit.scale(1.2, 0.55, 0.9);
          bit.rotateY(x * 7 + z * 5);
          bit.translate(x, y, z);
          parts.push(bit.index ? bit.toNonIndexed() : bit);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          g,
          memo('m.hamburg', () => {
            const t = hamburgTexture();
            return std('#ffffff', 0.66, { map: t, bumpMap: t, bumpScale: 0.25 });
          }),
        ),
        sauce,
        mesh(
          parsleyGeo,
          memo('m.parsley', () => std('#3d8b2f', 0.55)),
        ),
      );
    },
  },
  {
    id: 'ebi',
    name: 'エビフライ',
    category: '主菜',
    nutri: { main: 0.8 },
    colors: { brown: 0.8, red: 0.2 },
    amount: 0.8,
    edible: true,
    mass: 1.3,
    pitch: 1.05,
    variants: [{ label: 'ふつう' }, { label: '大きめ', scale: 1.3 }],
    // 曲がった胴と、反ったしっぽ（1 つの箱だと、しっぽが判定の外へはみ出す）
    shapes: () => [
      { kind: 'box', half: [2.5, 0.85, 0.92], pos: [-0.5, 0, -0.04] },
      { kind: 'box', half: [0.98, 0.6, 0.78], pos: [2.95, 0.05, -0.43] },
    ],
    build: () => {
      const body = mesh(
        memo('g.ebi_uv', () => boxUV(ebiGeo(), 0.28)),
        memo('m.koromo', () => {
          const { map, bump } = friedTextures('#e4a64a', '#b86d22', '#f5d28e', 27);
          return std('#ffffff', 0.8, { map, bumpMap: bump, bumpScale: 0.55 });
        }),
      );
      const tailGeo = memo('g.tail', () => {
        const s = new THREE.SphereGeometry(0.5, 16, 10);
        s.scale(1.45, 0.24, 0.72);
        s.translate(0.62, 0, 0);
        return s;
      });
      const collarGeo = memo('g.ebi_collar', () => {
        const c = new THREE.CylinderGeometry(0.38, 0.46, 0.38, 16);
        c.rotateZ(-Math.PI / 2 + 0.35);
        return c;
      });
      const tailMat = memo('m.tail', () => glossy('#ea522e', 0.3, 0.65));
      const collar = mesh(collarGeo, tailMat);
      collar.position.set(2.72, 0.08, -0.52);
      const g = group(body, collar);
      for (const side of [-1, 1]) {
        const t = mesh(tailGeo, tailMat);
        t.position.set(2.85, 0.1, -0.56);
        t.rotation.set(0, side * 0.45, 0.45);
        g.add(t);
      }
      return g;
    },
  },
  {
    id: 'salmon',
    name: '焼き鮭',
    category: '主菜',
    nutri: { main: 0.9 },
    colors: { brown: 0.4, red: 0.6 },
    amount: 0.9,
    edible: true,
    mass: 1.8,
    pitch: 0.85,
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.75 }],
    shapes: () => [{ kind: 'box', half: [3.2, 0.68, 1.25] }],
    build: () => {
      // 写真の塩鮭の切り身：上側（皮側）はゆるいアーチ、左（背肉）は広くふっくら、
      // 中央下でくびれて右（ハラス）へ細長く伸びる非対称シルエット＋外周に沿うこんがり銀皮
      const { bodyGeo, skinGeo } = memo('g.salmon_pair', () => {
        const s = new THREE.Shape();
        s.moveTo(-3.2, -0.55);
        s.bezierCurveTo(-2.4, 0.95, 0.2, 1.28, 3.0, 0.88);
        s.quadraticCurveTo(3.32, 0.45, 3.05, -0.05);
        s.bezierCurveTo(1.9, -0.15, 0.7, -0.05, -0.15, -0.45);
        s.bezierCurveTo(-1.05, -1.08, -2.35, -1.15, -3.15, -0.92);
        s.quadraticCurveTo(-3.32, -0.78, -3.2, -0.55);
        const body = new THREE.ExtrudeGeometry(s, {
          depth: 0.82,
          bevelEnabled: true,
          bevelThickness: 0.2,
          bevelSize: 0.15,
          bevelSegments: 4,
          curveSegments: 28,
        });
        body.rotateX(-Math.PI / 2);

        // 上側（皮側）のアーチの外側をしっかり覆う銀皮の帯（身より外に張り出す）
        const sk = new THREE.Shape();
        sk.moveTo(-3.36, -0.52);
        sk.bezierCurveTo(-2.52, 1.18, 0.22, 1.52, 3.16, 1.06);
        sk.lineTo(3.0, 0.74);
        sk.bezierCurveTo(0.18, 1.14, -2.28, 0.82, -3.08, -0.56);
        sk.closePath();
        const skin = new THREE.ExtrudeGeometry(sk, {
          depth: 0.94,
          bevelEnabled: true,
          bevelThickness: 0.12,
          bevelSize: 0.08,
          bevelSegments: 2,
          curveSegments: 28,
        });
        skin.rotateX(-Math.PI / 2);
        // 身の高さに合わせる（bevelThickness 差のぶん調整）
        skin.translate(0, 0.02, 0);

        // 身と皮にまったく同じ中心オフセットを適用してズレを防ぐ
        body.computeBoundingBox();
        const c = body.boundingBox!.getCenter(new THREE.Vector3());
        body.translate(-c.x, -c.y, -c.z);
        skin.translate(-c.x, -c.y, -c.z);
        return { bodyGeo: body, skinGeo: skin };
      });
      const mat = memo('m.salmon', () => {
        const t = salmonTexture();
        t.repeat.set(0.16, 0.16);
        return new THREE.MeshPhysicalMaterial({
          color: '#ffffff',
          map: t,
          roughness: 0.44,
          metalness: 0,
          clearcoat: 0.22,
          clearcoatRoughness: 0.38,
        });
      });
      const skin = mesh(
        skinGeo,
        memo('m.skin', () => std('#c8c4be', 0.34, { map: salmonSkinTexture(), metalness: 0.35 })),
      );
      return group(mesh(bodyGeo, mat), skin);
    },
  },
  {
    id: 'meatball',
    name: 'ミートボール',
    category: '主菜',
    nutri: { main: 0.45 },
    colors: { brown: 1 },
    amount: 0.4,
    edible: true,
    mass: 0.6,
    round: true,
    pitch: 1.2,
    shapes: () => [{ kind: 'sphere', r: 1.15 }],
    build: () => {
      const g = memo('g.meatball', () =>
        bumpify(new THREE.SphereGeometry(1.15, 24, 16), 0.06, 3, 0.02, 6),
      );
      // 表面に白ごまを散らす
      const sesameGeo = memo('g.meatball_sesame', () => {
        const parts: THREE.BufferGeometry[] = [];
        const dirs: [number, number, number][] = [
          [0.15, 0.96, 0.22],
          [-0.35, 0.88, 0.32],
          [0.42, 0.85, -0.3],
          [-0.25, 0.9, -0.35],
          [0.05, 0.98, -0.1],
          [-0.55, 0.72, 0.05],
        ];
        const q = new THREE.Quaternion();
        const up = new THREE.Vector3(0, 1, 0);
        for (const [dx, dy, dz] of dirs) {
          const n = new THREE.Vector3(dx, dy, dz).normalize();
          const s = new THREE.SphereGeometry(0.08, 6, 4);
          s.scale(1.6, 0.45, 0.9);
          q.setFromUnitVectors(up, n);
          s.applyQuaternion(q);
          s.translate(n.x * 1.13, n.y * 1.13, n.z * 1.13);
          parts.push(s.index ? s.toNonIndexed() : s);
        }
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          g,
          memo('m.meatball', () => glossy('#68301b', 0.28, 0.95)),
        ),
        mesh(
          sesameGeo,
          memo('m.meatball_sesame', () => std('#f5ecd2', 0.5)),
        ),
      );
    },
  },
  {
    id: 'tako',
    name: 'タコさんウインナー',
    short: 'タコさん',
    category: '主菜',
    nutri: { main: 0.5 },
    colors: { red: 1 },
    amount: 0.5,
    edible: true,
    mass: 0.8,
    pitch: 1.15,
    shapes: () => [{ kind: 'cyl', rt: 0.8, rb: 1.55, h: 2.95, seg: 8, pos: [0, 0.36, 0] }],
    build: () => {
      const g = memo('g.tako', () => {
        const parts: THREE.BufferGeometry[] = [];
        const body = new THREE.CapsuleGeometry(0.75, 1.1, 8, 20);
        body.translate(0, 0.55, 0);
        parts.push(body);
        for (let i = 0; i < 8; i++) {
          const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.4, 0.05, 0),
            new THREE.Vector3(0.75, -0.55, 0),
            new THREE.Vector3(1.15, -0.88, 0),
            new THREE.Vector3(1.5, -0.75, 0),
          ]);
          const leg = new THREE.TubeGeometry(curve, 14, 0.22, 8, false);
          const tip = new THREE.SphereGeometry(0.22, 10, 8);
          tip.translate(1.5, -0.75, 0);
          for (const p of [leg, tip]) {
            p.rotateY((i / 8) * Math.PI * 2 + Math.PI / 8);
            parts.push(p);
          }
        }
        const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
        // 足の内側（下側）を少し明るいウインナー断面色に塗り分ける
        const pos = merged.attributes.position;
        const norm = merged.attributes.normal;
        const skin = new THREE.Color('#e8553e');
        const cut = new THREE.Color('#f4a595');
        const c = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          const ny = norm.getY(i);
          const isCut =
            y < -0.1 && ny < -0.25 ? THREE.MathUtils.clamp((-ny - 0.25) * 1.4, 0, 1) : 0;
          c.copy(skin).lerp(cut, isCut * 0.75);
          cols.push(c.r, c.g, c.b);
        }
        merged.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return merged;
      });
      const eyeGeo = memo('g.eye', () => new THREE.SphereGeometry(0.1, 10, 8));
      const eyeMat = memo('m.eye', () => std('#2a1a16', 0.3));
      const glintGeo = memo('g.glint', () => new THREE.SphereGeometry(0.036, 8, 6));
      const glintMat = memo('m.glint', () => new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      const mouthGeo = memo('g.mouth', () => new THREE.TorusGeometry(0.12, 0.055, 8, 16));
      const grp = group(
        mesh(
          g,
          memo(
            'm.tako',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.36,
                metalness: 0,
                clearcoat: 0.65,
                clearcoatRoughness: 0.15,
              }),
          ),
        ),
      );
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(eyeGeo, eyeMat);
        e.position.set(s * 0.28, 1.05, 0.69);
        grp.add(e);
        const gl = new THREE.Mesh(glintGeo, glintMat);
        gl.position.set(s * 0.28 + 0.035, 1.085, 0.775);
        grp.add(gl);
      }
      const m = new THREE.Mesh(
        mouthGeo,
        memo('m.mouth', () => std('#a82a22', 0.4)),
      );
      m.position.set(0, 0.72, 0.74);
      grp.add(m);
      return grp;
    },
  },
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.76 }],
    shapes: () => [{ kind: 'prism', pts: ellipsePts(2.55, 1.95, 12), depth: 1.7, rot: RX }],
    build: () => {
      const g = memo('g.korokke', () => {
        const b = boxUV(bumpify(puckGeo(2.0, 1.7, 0.4), 0.1, 3.2, 0.07, 8), 0.25);
        b.scale(1.3, 1, 1);
        // パン粉のこんがりグラデーションと揚げムラ
        const p = b.attributes.position;
        const golden = new THREE.Color('#fff1d6');
        const crisp = new THREE.Color('#c68345');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const edge = THREE.MathUtils.clamp(Math.hypot(x / 2.6, z / 2.0), 0, 1);
          const grain = 0.5 + 0.5 * Math.sin(x * 5.1 - z * 4.3) * Math.cos(y * 6.2 + x * 3.1);
          col.copy(golden).lerp(crisp, THREE.MathUtils.clamp(edge * 0.45 + grain * 0.3, 0, 1));
          cols.push(col.r, col.g, col.b);
        }
        b.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return b;
      });
      return group(
        mesh(
          g,
          memo('m.korokke', () => {
            const { map, bump } = friedTextures('#dfa148', '#a85f1f', '#f4cf86', 33);
            return std('#ffffff', 0.82, {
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
    variants: [{ label: 'ふつう' }, { label: '小さめ', scale: 0.78 }],
    shapes: () => [{ kind: 'cyl', rt: 0.62, rb: 0.62, h: 3.4, seg: 10, rot: RZ }],
    build: () => {
      // x 方向の棒を、水平面内でゆるく曲げる
      const bend = (g: THREE.BufferGeometry, R: number) => {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const z = p.getZ(i);
          const th = x / R;
          p.setX(i, (R + z) * Math.sin(th));
          p.setZ(i, (R + z) * Math.cos(th) - R + 0.1);
        }
        g.computeVertexNormals();
        return g;
      };
      const body = memo('g.sausage', () => {
        const c = new THREE.CapsuleGeometry(0.62, 2.2, 8, 24);
        c.rotateZ(Math.PI / 2);
        const g = bumpify(c, 0.015, 7, 0.006, 4);
        // 上側と両端に焼き色
        const p = g.attributes.position;
        const base = new THREE.Color('#c4553c');
        const burnt = new THREE.Color('#8e3421');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const top = Math.max(0, p.getY(i) / 0.62);
          const end = Math.max(0, (Math.abs(p.getX(i)) - 1.1) / 0.62);
          col.copy(base).lerp(burnt, Math.min(1, top * top * 0.55 + end * 0.6));
          cols.push(col.r, col.g, col.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return bend(g, 7);
      });
      const cuts = memo('g.sausage_cut', () => {
        const parts: THREE.BufferGeometry[] = [];
        for (const x of [-0.75, 0, 0.75]) {
          const t = new THREE.TorusGeometry(0.6, 0.075, 6, 20, Math.PI * 0.75);
          t.rotateZ(Math.PI * 0.1);
          t.rotateY(Math.PI / 2);
          t.rotateZ(0.4);
          t.translate(x, 0, 0);
          parts.push(t);
        }
        return bend(mergeGeometries(parts), 7);
      });
      return group(
        mesh(
          body,
          memo(
            'm.sausage',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.42,
                metalness: 0,
                clearcoat: 0.35,
                clearcoatRoughness: 0.35,
              }),
          ),
        ),
        mesh(
          cuts,
          memo('m.sausage_cut', () => std('#efa08c', 0.65)),
        ),
      );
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
        const merged = mergeGeometries([c.toNonIndexed(), bottom.toNonIndexed()]);
        const pos = merged.attributes.position;
        const hi = new THREE.Color('#fbf2d6');
        const lo = new THREE.Color('#e2cea0');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          const pleat = 0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 14);
          col.copy(lo).lerp(hi, 0.35 + pleat * 0.65);
          cols.push(col.r, col.g, col.b);
        }
        merged.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return merged;
      });
      const meat = memo('g.shumai_meat', () => {
        const b = bumpify(puckGeo(1.0, 0.55, 0.5, 40), 0.05, 4, 0.02, 3);
        b.translate(0, 0.5, 0);
        const pos = b.attributes.position;
        const base = new THREE.Color('#cc9268');
        const dark = new THREE.Color('#9e6642');
        const fat = new THREE.Color('#e9ceb3');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          const m = 0.5 + 0.5 * Math.sin(x * 11 + z * 9) * Math.cos(y * 13 - x * 7);
          col.copy(base).lerp(m > 0.78 ? fat : dark, m > 0.78 ? 0.55 : (1 - m) * 0.45);
          cols.push(col.r, col.g, col.b);
        }
        b.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return b;
      });
      const pea = memo('g.pea', () => new THREE.SphereGeometry(0.24, 16, 10));
      const peaMesh = mesh(
        pea,
        memo('m.pea', () => glossy('#5cb83a', 0.35, 0.6)),
      );
      peaMesh.position.y = 0.85;
      return group(
        mesh(
          wrap,
          memo('m.shumai', () =>
            std('#ffffff', 0.52, { vertexColors: true, side: THREE.DoubleSide }),
          ),
        ),
        mesh(
          meat,
          memo('m.shumai_meat', () => std('#ffffff', 0.62, { vertexColors: true })),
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
        const pos = y.attributes.position;
        const center = new THREE.Color('#f29c14');
        const rim = new THREE.Color('#fcd03e');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < pos.count; i++) {
          const r = THREE.MathUtils.clamp(Math.hypot(pos.getX(i), pos.getZ(i)) / 0.62, 0, 1);
          col.copy(center).lerp(rim, Math.pow(r, 1.3));
          cols.push(col.r, col.g, col.b);
        }
        y.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return y;
      });
      return group(
        mesh(
          white,
          memo('m.egg_white', () => glossy('#fbfaf4', 0.3, 0.45)),
        ),
        mesh(
          yolk,
          memo('m.egg_yolk', () => std('#ffffff', 0.68, { vertexColors: true })),
        ),
      );
    },
  },
];

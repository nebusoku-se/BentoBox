// 主菜（おかず）
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { salmonTexture } from '../textures';
import {
  memo,
  std,
  glossy,
  mesh,
  group,
  bumpify,
  roundedPolyShape,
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
    shapes: () => [
      { kind: 'sphere', r: 1.12, pos: [-0.6, -0.17, 0.3] },
      { kind: 'sphere', r: 1.12, pos: [0.6, -0.17, 0.3] },
      { kind: 'sphere', r: 1.12, pos: [0, -0.07, -0.45] },
    ],
    build: () => {
      const g = memo('g.karaage', () => {
        const b = bumpify(new THREE.IcosahedronGeometry(1.5, 3), 0.26, 1.5, 0.06, 3);
        b.scale(1.15, 0.85, 1);
        // 衣の揚げムラ（凸部や上側をこんがり濃いキツネ色に）
        const p = b.attributes.position;
        const light = new THREE.Color('#d88b3d');
        const crisp = new THREE.Color('#974b1a');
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
          memo('m.karaage', () => std('#ffffff', 0.72, { vertexColors: true })),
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
        const b = bumpify(new THREE.LatheGeometry(pts, 48), 0.07, 2.5, 0.03, 4);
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
        memo('m.sauce', () => glossy('#4e1c10', 0.2, 1)),
      );
      sauce.position.y = 0.38;
      return group(
        mesh(
          g,
          memo('m.hamburg', () => std('#7b4527', 0.7)),
        ),
        sauce,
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
    shapes: () => [{ kind: 'box', half: [3.3, 0.85, 0.95], pos: [0, 0, -0.3] }],
    build: () => {
      const body = mesh(
        ebiGeo(),
        memo('m.koromo', () => std('#e3a24a', 0.78)),
      );
      const tailGeo = memo('g.tail', () => {
        const s = new THREE.SphereGeometry(0.5, 16, 10);
        s.scale(1.4, 0.25, 0.7);
        s.translate(0.6, 0, 0);
        return s;
      });
      const tailMat = memo('m.tail', () => glossy('#ea5a34', 0.35, 0.5));
      const g = group(body);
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
    shapes: () => [{ kind: 'box', half: [3.1, 0.8, 1.4] }],
    build: () => {
      const g = memo('g.salmon', () => {
        const shape = roundedPolyShape(
          [
            [-3, -1.15],
            [3, -0.95],
            [2.6, 1.15],
            [-2.8, 1.25],
          ],
          0.45,
        );
        const b = new THREE.ExtrudeGeometry(shape, {
          depth: 1.0,
          bevelEnabled: true,
          bevelThickness: 0.25,
          bevelSize: 0.2,
          bevelSegments: 3,
        });
        b.rotateX(-Math.PI / 2);
        b.center();
        return b;
      });
      const mat = memo('m.salmon', () => {
        const t = salmonTexture();
        t.repeat.set(0.18, 0.18);
        return std('#ffffff', 0.55, { map: t });
      });
      const skinGeo = memo('g.skin', () => new RoundedBoxGeometry(5.4, 1.2, 0.2, 2, 0.08));
      const skin = mesh(
        skinGeo,
        memo('m.skin', () => std('#77706c', 0.45, { metalness: 0.15 })),
      );
      skin.position.set(-0.1, 0, -1.38);
      return group(mesh(g, mat), skin);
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
      return group(
        mesh(
          g,
          memo('m.meatball', () => glossy('#6b3420', 0.35, 0.9)),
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
        return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
      });
      const eyeGeo = memo('g.eye', () => new THREE.SphereGeometry(0.1, 10, 8));
      const eyeMat = memo('m.eye', () => std('#2a1a16', 0.3));
      const mouthGeo = memo('g.mouth', () => new THREE.TorusGeometry(0.12, 0.055, 8, 16));
      const grp = group(
        mesh(
          g,
          memo('m.tako', () => glossy('#e8553e', 0.4, 0.6)),
        ),
      );
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(eyeGeo, eyeMat);
        e.position.set(s * 0.28, 1.05, 0.69);
        grp.add(e);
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
    shapes: () => [{ kind: 'prism', pts: ellipsePts(2.55, 1.95, 12), depth: 1.7, rot: RX }],
    build: () => {
      const g = memo('g.korokke', () => {
        const b = bumpify(puckGeo(2.0, 1.7, 0.4), 0.1, 3.2, 0.07, 8);
        b.scale(1.3, 1, 1);
        // パン粉のこんがりグラデーションと揚げムラ
        const p = b.attributes.position;
        const golden = new THREE.Color('#e2a54b');
        const crisp = new THREE.Color('#b66a24');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const edge = THREE.MathUtils.clamp(Math.hypot(x / 2.6, z / 2.0), 0, 1);
          const grain = 0.5 + 0.5 * Math.sin(x * 5.1 - z * 4.3) * Math.cos(y * 6.2 + x * 3.1);
          col.copy(golden).lerp(crisp, THREE.MathUtils.clamp(edge * 0.45 + grain * 0.35, 0, 1));
          cols.push(col.r, col.g, col.b);
        }
        b.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return b;
      });
      return group(
        mesh(
          g,
          memo('m.korokke', () => std('#ffffff', 0.8, { vertexColors: true })),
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
                roughness: 0.55,
                metalness: 0,
                clearcoat: 0.15,
                clearcoatRoughness: 0.5,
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
];

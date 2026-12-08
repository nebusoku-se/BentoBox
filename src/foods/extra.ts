// その他（アクセント・デザート）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { memo, std, glossy, mesh, group, bumpify, starShape, puckGeo, type FoodDef } from './kit';

export const EXTRA: FoodDef[] = [
  {
    id: 'ume',
    name: '梅干し',
    category: 'アクセント',
    nutri: {},
    colors: { red: 1 },
    amount: 0.15,
    edible: true,
    mass: 0.2,
    round: true,
    pitch: 1.5,
    shapes: () => [{ kind: 'sphere', r: 0.72 }],
    build: () => {
      const g = memo('g.ume', () => {
        const s = bumpify(new THREE.SphereGeometry(0.8, 24, 16), 0.045, 5, 0.01, 7);
        s.scale(1, 0.85, 1);
        return s;
      });
      return group(
        mesh(
          g,
          memo('m.ume', () => glossy('#c0362f', 0.55, 0.4)),
        ),
      );
    },
  },
  {
    id: 'baran',
    name: 'バラン',
    category: 'アクセント',
    nutri: {},
    colors: { green: 0.5 },
    amount: 0.3,
    edible: false,
    mass: 0.3,
    pitch: 1.4,
    shapes: () => [
      { kind: 'box', half: [3, 1.5, 0.12] },
      { kind: 'box', half: [2.6, 0.12, 0.7], pos: [0, -1.38, 0] },
    ],
    build: () => {
      const g = memo('g.baran', () => {
        const s = new THREE.Shape();
        s.moveTo(-3, -1.5);
        s.lineTo(3, -1.5);
        const teeth = 8;
        for (let i = teeth; i >= 0; i--) {
          const x = -3 + (i / teeth) * 6;
          s.lineTo(x, i % 2 === 0 ? 1.5 : -0.1);
        }
        s.closePath();
        const e = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
        e.translate(0, 0, -0.04);
        return e;
      });
      return group(
        mesh(
          g,
          memo('m.baran', () => glossy('#1fae4b', 0.25, 1)),
        ),
      );
    },
  },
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
      const g = memo('g.takuan', () => puckGeo(1.05, 0.32, 0.35, 28));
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
        return bumpify(new THREE.LatheGeometry(curve.getPoints(28), 28), 0.025, 9, 0.01, 5);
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
        for (let i = 0; i < p.count; i += 9) {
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

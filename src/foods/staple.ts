// 主食（ごはん）
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  memo,
  std,
  mesh,
  group,
  bumpify,
  roundedPolyShape,
  ellipsePts,
  denseRoundedBox,
  riceMat,
  puckGeo,
  riceify,
  RX,
  RZ,
  type FoodDef,
} from './kit';

const ONI_TRI: [number, number][] = [
  [0, 2.5],
  [-2.7, -1.9],
  [2.7, -1.9],
];
const oniGeo = () =>
  memo('g.oni', () => {
    const geo = new THREE.ExtrudeGeometry(roundedPolyShape(ONI_TRI, 1.0), {
      depth: 1.8,
      bevelEnabled: true,
      bevelThickness: 0.4,
      bevelSize: 0.35,
      bevelSegments: 4,
      curveSegments: 10,
    });
    geo.translate(0, 0, -0.9);
    geo.computeBoundingBox();
    const cy = (geo.boundingBox!.min.y + geo.boundingBox!.max.y) / 2;
    geo.translate(0, -cy, 0);
    return { geo: bumpify(geo, 0.05, 3, 0.035, 2), cy, bottom: geo.boundingBox!.min.y - cy };
  });

export const STAPLE: FoodDef[] = [
  {
    id: 'rice',
    name: '白米（大）',
    short: '白米',
    category: '主食',
    nutri: { staple: 1.5 },
    colors: { white: 1 },
    amount: 1.6,
    edible: true,
    mass: 3,
    pitch: 0.7,
    shapes: () => [{ kind: 'box', half: [2.95, 1.45, 2.15] }],
    build: () => {
      const g = memo('g.rice', () =>
        bumpify(
          bumpify(denseRoundedBox(6, 3, 4.4, 0.8, 0.24), 0.07, 2.4, 0.05, 1),
          0.045,
          6.5,
          0.03,
          4,
        ),
      );
      return group(
        mesh(
          g,
          memo('m.rice', () => std('#fbf9f2', 0.62)),
        ),
      );
    },
  },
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
          memo('g.rice_s', () => riceify(denseRoundedBox(3.6, 2.4, 3.0, 0.6, 0.22))),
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
        // 胴の部分にも頂点が細かく並ぶカプセル形（粗いと海苔の下の押さえが効かない）
        const b = new THREE.CapsuleGeometry(1.2, 1.4, 10, 40, 14);
        b.rotateZ(Math.PI / 2);
        const r = riceify(b);
        // 海苔を巻く所だけ、ご飯のでこぼこを内側に収める（海苔からはみ出して見えないように）
        const p = r.attributes.position;
        for (let i = 0; i < p.count; i++) {
          if (Math.abs(p.getX(i)) > 0.82) continue;
          const y = p.getY(i);
          const z = p.getZ(i);
          const d = Math.hypot(y, z);
          if (d > 1.16) p.setXYZ(i, p.getX(i), (y / d) * 1.16, (z / d) * 1.16);
        }
        r.computeVertexNormals();
        return r;
      });
      const band = memo('g.tawara_nori', () => {
        const c = new THREE.CylinderGeometry(1.23, 1.23, 1.5, 40, 1, true);
        c.rotateZ(Math.PI / 2);
        return c;
      });
      return group(
        mesh(g, riceMat()),
        mesh(
          band,
          memo('m.nori2', () => std('#1f2a22', 0.6, { side: THREE.DoubleSide })),
        ),
      );
    },
  },
  {
    id: 'onigiri',
    name: 'おにぎり',
    category: '主食',
    nutri: { staple: 1.3 },
    colors: { white: 1 },
    amount: 1.4,
    edible: true,
    mass: 2.6,
    pitch: 0.75,
    shapes: () => {
      const { cy } = oniGeo();
      const c = (2.5 - 1.9 - 1.9) / 3;
      const pts = ONI_TRI.map(([x, y]) => [x * 0.9, c + (y - c) * 0.9 - cy] as [number, number]);
      return [{ kind: 'prism', pts, depth: 2.5 }];
    },
    build: () => {
      const { geo, bottom } = oniGeo();
      const rice = mesh(
        geo,
        memo('m.rice', () => std('#fbf9f2', 0.62)),
      );
      const noriGeo = memo('g.nori', () => new RoundedBoxGeometry(2.6, 1.9, 2.72, 2, 0.08));
      const nori = mesh(
        noriGeo,
        memo('m.nori', () => std('#1f2a22', 0.55)),
      );
      nori.position.y = bottom + 0.9;
      return group(rice, nori);
    },
  },
];

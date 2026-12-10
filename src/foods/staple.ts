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
  riceMat,
  riceify,
  shadeRice,
  RZ,
  type FoodDef,
} from './kit';
import { defaultRiceObject } from './riceSlab';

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
    return {
      geo: shadeRice(bumpify(geo, 0.05, 3, 0.035, 2)),
      cy,
      bottom: geo.boundingBox!.min.y - cy,
    };
  });

export const STAPLE: FoodDef[] = [
  {
    // 敷き詰めるごはん。大きさ（横・奥行き・高さ）を決めて、箱の底に敷く。
    // 置いた形・量はその都度変わるので、ここの値は標準サイズ（6 × 2.5 × 4.4cm）のもの
    id: 'rice',
    name: 'ごはん',
    category: '主食',
    nutri: { staple: 1.5 },
    colors: { white: 1 },
    amount: 1.6,
    edible: true,
    mass: 0,
    pitch: 0.6,
    shapes: () => [{ kind: 'box', half: [3, 1.25, 2.2] }],
    build: () => defaultRiceObject(),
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
      const { cy, bottom } = oniGeo();
      const c = (2.5 - 1.9 - 1.9) / 3;
      const pts = ONI_TRI.map(([x, y]) => [x * 0.9, c + (y - c) * 0.9 - cy] as [number, number]);
      // 見た目の底（ふくらみの分だけ三角より下）まで判定をのばして、下の物にめりこまないように
      const top = Math.max(...pts.map((q) => q[1]));
      const low = Math.min(...pts.map((q) => q[1]));
      const k = (top - bottom) / (top - low);
      return [{ kind: 'prism', pts: pts.map(([x, y]) => [x, top - (top - y) * k]), depth: 2.5 }];
    },
    build: () => {
      const { geo, bottom } = oniGeo();
      const rice = mesh(geo, riceMat());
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

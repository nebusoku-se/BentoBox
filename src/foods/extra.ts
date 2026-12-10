// その他（アクセント・デザート）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { strawberryTexture } from '../textures';
import { memo, std, mesh, group, bumpify, starShape, puckGeo, type FoodDef } from './kit';

/**
 * うさぎりんご：りんごの輪郭を回したくし切り。
 * 皮は V 字にむいて、両側に耳の形を残す。断面は果肉色。
 */
function usagiGeo(): {
  skin: THREE.BufferGeometry;
  flesh: THREE.BufferGeometry;
  half: [number, number, number];
} {
  return memo('g.usagi', () => {
    const prof = new THREE.SplineCurve(
      [
        [0.02, -1.15],
        [0.6, -1.2],
        [1.3, -0.95],
        [1.68, -0.3],
        [1.7, 0.25],
        [1.45, 0.85],
        [0.9, 1.15],
        [0.35, 1.05],
        [0.02, 0.92],
      ].map(([r, y]) => new THREE.Vector2(r, y)),
    ).getPoints(64);
    const SECTOR = 1.0;
    const skin = new THREE.LatheGeometry(prof, 64, -SECTOR / 2, SECTOR);
    const p = skin.attributes.position;
    const red = new THREE.Color('#d42d36');
    const dark = new THREE.Color('#9e1b27');
    const flesh = new THREE.Color('#f8efc6');
    const c = new THREE.Color();
    const cols: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const u = Math.atan2(x, z) / (SECTOR / 2); // -1..1
      const t = (y + 1.2) / 2.35; // 0（下）..1（上）
      // 上に向かって開く V 字の部分だけ皮をむく → 両側の赤い細い帯が耳になる
      const inside = (t - 0.12) * 1.15 - Math.abs(u);
      const k = THREE.MathUtils.smoothstep(inside, -0.025, 0.025);
      // 耳の先端（赤い皮側の上部）をわずかに外側へ反らせてうさぎの耳らしく
      if (k < 0.35 && t > 0.55) {
        const lift = (1 - k / 0.35) * Math.pow((t - 0.55) / 0.45, 1.6) * 0.22;
        const r = Math.hypot(x, z);
        if (r > 0.01) {
          p.setXYZ(i, x + (x / r) * lift, y, z + (z / r) * lift);
        }
      }
      c.copy(red)
        .lerp(dark, Math.max(0, 0.5 - t) * 0.5)
        .lerp(flesh, k);
      cols.push(c.r, c.g, c.b);
    }
    skin.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));

    // くし切りの 2 つの断面
    const shape = new THREE.Shape([
      new THREE.Vector2(0, prof[0].y),
      ...prof,
      new THREE.Vector2(0, prof[prof.length - 1].y),
    ]);
    const faces: THREE.BufferGeometry[] = [];
    for (const phi of [-SECTOR / 2, SECTOR / 2]) {
      const f = new THREE.ShapeGeometry(shape, 24);
      f.rotateY(phi - Math.PI / 2);
      faces.push(f.toNonIndexed());
    }
    const fl = mergeGeometries(faces);

    // 赤い皮を上にして寝かせる（V 字にむいた所と耳が上から見える）
    for (const g of [skin, fl]) g.rotateX(-Math.PI / 2);
    skin.computeBoundingBox();
    const bb = skin.boundingBox!;
    const cx = (bb.min.x + bb.max.x) / 2;
    const cy = (bb.min.y + bb.max.y) / 2;
    const cz = (bb.min.z + bb.max.z) / 2;
    skin.translate(-cx, -cy, -cz);
    fl.translate(-cx, -cy, -cz);
    skin.computeVertexNormals();
    const half: [number, number, number] = [
      ((bb.max.x - bb.min.x) / 2) * 0.9,
      ((bb.max.y - bb.min.y) / 2) * 0.9,
      ((bb.max.z - bb.min.z) / 2) * 0.92,
    ];
    return { skin, flesh: fl, half };
  });
}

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
        const s = bumpify(new THREE.SphereGeometry(0.8, 32, 24), 0.09, 5.5, 0.02, 7);
        s.scale(1, 0.85, 1);
        // 梅干しらしい深いしわの谷間を濃い暗赤色に
        const p = s.attributes.position;
        const hi = new THREE.Color('#c83430');
        const lo = new THREE.Color('#7a181a');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const r = Math.hypot(p.getX(i), p.getY(i) / 0.85, p.getZ(i));
          const t = THREE.MathUtils.clamp((r - 0.72) / 0.16, 0, 1);
          col.copy(lo).lerp(hi, t);
          cols.push(col.r, col.g, col.b);
        }
        s.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return s;
      });
      return group(
        mesh(
          g,
          memo(
            'm.ume',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.62,
                metalness: 0,
                clearcoat: 0.22,
                clearcoatRoughness: 0.45,
              }),
          ),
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
    // 倒れない薄い板。底に足を付けると、ごはんなどのそばに置けなかった
    upright: true,
    shapes: () => [{ kind: 'box', half: [3, 1.5, 0.15] }],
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
        // 付け根から先端に向かって淡い緑グラデーション
        const p = e.attributes.position;
        const base = new THREE.Color('#148c3c');
        const tip = new THREE.Color('#34c759');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const t = THREE.MathUtils.clamp((p.getY(i) + 1.5) / 3.0, 0, 1);
          col.copy(base).lerp(tip, t);
          cols.push(col.r, col.g, col.b);
        }
        e.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return e;
      });
      return group(
        mesh(
          g,
          memo(
            'm.baran',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.22,
                metalness: 0,
                clearcoat: 1,
                clearcoatRoughness: 0.15,
                transparent: true,
                opacity: 0.82,
              }),
          ),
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
      const g = memo('g.takuan', () => {
        const pGeo = puckGeo(1.05, 0.32, 0.35, 32);
        // たくあん特有の皮の濃い黄色〜中心の透き通る淡い黄色グラデーション
        const p = pGeo.attributes.position;
        const center = new THREE.Color('#faea78');
        const skin = new THREE.Color('#dfb010');
        const col = new THREE.Color();
        const cols: number[] = [];
        for (let i = 0; i < p.count; i++) {
          const r = THREE.MathUtils.clamp(Math.hypot(p.getX(i), p.getZ(i)) / 1.05, 0, 1);
          col.copy(center).lerp(skin, Math.pow(r, 2.2));
          cols.push(col.r, col.g, col.b);
        }
        pGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        return pGeo;
      });
      const mat = memo(
        'm.takuan',
        () =>
          new THREE.MeshPhysicalMaterial({
            color: '#ffffff',
            vertexColors: true,
            roughness: 0.32,
            metalness: 0,
            clearcoat: 0.55,
            clearcoatRoughness: 0.2,
          }),
      );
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
    colors: { red: 0.4, white: 0.6 },
    amount: 0.4,
    edible: true,
    mass: 0.4,
    pitch: 1.2,
    shapes: () => {
      const { half } = usagiGeo();
      return [{ kind: 'box', half }];
    },
    build: () => {
      const { skin, flesh } = usagiGeo();
      return group(
        mesh(
          skin,
          memo(
            'm.usagi_skin',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.35,
                metalness: 0,
                clearcoat: 0.6,
                clearcoatRoughness: 0.25,
              }),
          ),
        ),
        mesh(
          flesh,
          memo('m.apple', () => std('#f8efc6', 0.6, { side: THREE.DoubleSide })),
        ),
      );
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
    shapes: () => [
      { kind: 'sphere', r: 0.78, pos: [0, -0.2, 0] },
      // とがった先（球だけだと、先が下の物にめりこむ）
      { kind: 'cyl', rt: 0.55, rb: 0.12, h: 0.5, seg: 8, pos: [0, -0.92, 0] },
    ],
    build: () => {
      const g = memo('g.ichigo', () => {
        const curve = new THREE.SplineCurve(
          [
            [0.01, -1.2],
            [0.3, -1.0],
            [0.55, -0.65],
            [0.75, -0.2],
            [0.82, 0.18],
            [0.7, 0.45],
            [0.35, 0.56],
            [0.01, 0.57],
          ].map(([r, y]) => new THREE.Vector2(r, y)),
        );
        return new THREE.LatheGeometry(curve.getPoints(32), 36);
      });
      const calyx = memo('g.ichigo_calyx', () => {
        const s = new THREE.ExtrudeGeometry(starShape(7, 0.72, 0.22), {
          depth: 0.06,
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.02,
          bevelSegments: 1,
        });
        s.rotateX(-Math.PI / 2);
        // 葉先を少し垂らす
        const p = s.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const r = Math.hypot(p.getX(i), p.getZ(i));
          p.setY(i, p.getY(i) - r * r * 0.18);
        }
        s.computeVertexNormals();
        s.translate(0, 0.6, 0);
        return s;
      });
      const stem = memo('g.ichigo_stem', () => {
        const c = new THREE.CylinderGeometry(0.05, 0.07, 0.35, 8);
        c.rotateZ(0.25);
        c.translate(0.03, 0.78, 0);
        return c;
      });
      const green = memo('m.calyx', () => std('#2e8b3e', 0.45));
      return group(
        mesh(
          g,
          memo(
            'm.ichigo',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                map: strawberryTexture(),
                roughness: 0.28,
                metalness: 0,
                clearcoat: 0.85,
                clearcoatRoughness: 0.15,
              }),
          ),
        ),
        mesh(calyx, green),
        mesh(stem, green),
      );
    },
  },
];

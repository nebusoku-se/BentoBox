// のり弁ののり・ナポリタン・かまぼこ・キャベツ・里いも・がんも・漬物
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noriTexture } from '../../textures';
import { sizes, memo, std, glossy, mesh, group, bumpify, puckGeo, type FoodDef } from '../kit';
import { bits, friedColors, pickle, rng, strands } from './shared';

/** 半球の山の高さ（底は y = -h/2）。d は真ん中からの距離 */
const domeY = (r: number, h: number, d: number) =>
  -h / 2 + h * Math.sqrt(Math.max(0, 1 - (Math.min(d, r) / r) ** 2));

/** 盛り付けの芯になる楕円体（上下どちらからもすじで包むため、中に隠れる丸い芯） */
function domeCore(key: string, r: number, h: number, sz: number, seed: number) {
  return memo(key, () => {
    const g = new THREE.SphereGeometry(1, 36, 18);
    g.scale(r * 0.82, h * 0.44, r * 0.82);
    const b = bumpify(g, 0.04, 3, 0.03, seed);
    b.scale(1, 1, sz);
    return b;
  });
}

/**
 * 山の表面（上面＋下面）に沿わせた細いすじ（パスタ・千切りキャベツ）。
 * swirl ならフォークで巻いたように山のまわりをめぐり、そうでなければ向きばらばらに散る
 */
function surfaceStrands(
  key: string,
  o: {
    n: number;
    r: number;
    h: number;
    sz: number;
    thick: number;
    len: number;
    seed: number;
    swirl: boolean;
  },
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    const steps = 9;
    // 上面だけでなく下面（裏側）にもすじを回して、ひっくり返しても自然な塊にする
    const total = Math.round(o.n * 1.4);
    for (let i = 0; i < total; i++) {
      const underside = i >= o.n;
      const a0 = rnd() * Math.PI * 2;
      const r0 = Math.sqrt(rnd()) * o.r * 0.94;
      let x = Math.cos(a0) * r0;
      let z = Math.sin(a0) * r0;
      let dir = rnd() * Math.PI * 2;
      const sgn = rnd() < 0.5 ? -1 : 1;
      const lift = o.thick * (0.85 + rnd() * 2.2);
      const step = o.len / steps;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= steps; k++) {
        const d = Math.hypot(x, z);
        const surf = Math.sqrt(Math.max(0, 1 - (Math.min(d, o.r) / o.r) ** 2));
        const y = underside ? -o.h * 0.44 * surf - lift * 0.65 : o.h * 0.48 * surf + lift;
        pts.push(new THREE.Vector3(x, y, z));
        if (o.swirl) {
          const a = Math.atan2(z, x) + (sgn * step) / Math.max(d, 0.35);
          const nr = THREE.MathUtils.clamp(d + (rnd() - 0.5) * step * 0.5, 0.1, o.r * 0.98);
          x = Math.cos(a) * nr;
          z = Math.sin(a) * nr;
        } else {
          dir += (rnd() - 0.5) * 0.9;
          x += Math.cos(dir) * step;
          z += Math.sin(dir) * step;
          const nd = Math.hypot(x, z);
          if (nd > o.r * 0.98) {
            x *= (o.r * 0.98) / nd;
            z *= (o.r * 0.98) / nd;
            dir += Math.PI * 0.6;
          }
        }
      }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps * 4, o.thick, 5));
    }
    const g = mergeGeometries(parts);
    g.scale(1, 1, o.sz);
    return g;
  });
}

/** 山の表面に具を置く（表面の向きに合わせて寝かせる） */
function onDome(
  key: string,
  o: { n: number; r: number; h: number; sz: number; seed: number; lift: number },
  make: (rnd: () => number) => THREE.BufferGeometry,
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < o.n; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * o.r * 0.8;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const y = domeY(o.r, o.h, rr);
      // 楕円体の表面の向き
      const n = new THREE.Vector3(x / o.r ** 2, (y + o.h / 2) / o.h ** 2, z / o.r ** 2).normalize();
      const g = make(rnd);
      g.rotateY(rnd() * Math.PI * 2);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, n));
      g.translate(x + n.x * o.lift, y + n.y * o.lift, z + n.z * o.lift);
      for (const k of Object.keys(g.attributes))
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    const g = mergeGeometries(parts);
    g.scale(1, 1, o.sz);
    return g;
  });
}

export const SIDES: FoodDef[] = [
  {
    id: 'nori',
    name: 'のり',
    category: '主食',
    nutri: {},
    colors: {},
    amount: 0,
    edible: true,
    mass: 0.3,
    pitch: 1.2,
    // 薄すぎると床を突き抜け、重い物が乗るとごはんが透けるので、当たり判定は厚め。
    // 見た目は判定の上寄り（上に物が乗って少し沈んでも、ごはんに埋もれない）
    shapes: () => [{ kind: 'box', half: [3.2, 0.13, 2.2] }],
    build: () => {
      const g = memo('g.norisheet', () => {
        const p = new THREE.PlaneGeometry(6.4, 4.4, 40, 28);
        p.rotateX(-Math.PI / 2);
        const a = p.attributes.position;
        const cols: number[] = [];
        const base = new THREE.Color('#1d2b1c');
        const hi = new THREE.Color('#34492c');
        const c = new THREE.Color();
        for (let i = 0; i < a.count; i++) {
          const x = a.getX(i);
          const z = a.getZ(i);
          // ごはんに貼りついた、わずかなしわ
          a.setY(i, 0.09 + 0.02 * Math.sin(x * 2.3 + z * 1.1) * Math.sin(z * 3.1 - x * 0.7));
          const k = 0.5 + 0.5 * Math.sin(x * 9.1 + z * 7.3) * Math.sin(z * 11.7 - x * 5.3);
          c.copy(base).lerp(hi, k * 0.6);
          cols.push(c.r, c.g, c.b);
        }
        p.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        p.computeVertexNormals();
        return p;
      });
      return group(
        mesh(
          g,
          memo('m.norisheet', () => {
            const map = noriTexture();
            map.repeat.set(2, 1.5);
            // 色は海苔の模様に任せる（頂点色も濃い緑なので、掛け合わせると真っ黒になる）
            const m = std('#ffffff', 0.44, { map, side: THREE.DoubleSide });
            // ごはんとの間がわずかなので、奥行きの比べ合いで少しだけ手前に寄せる（点々のちらつき防止）
            m.polygonOffset = true;
            m.polygonOffsetFactor = -1;
            m.polygonOffsetUnits = -4;
            return m;
          }),
        ),
      );
    },
  },
  {
    id: 'napolitan',
    name: 'ナポリタン',
    category: '副菜',
    nutri: { staple: 0.4, veg: 0.2 },
    colors: { red: 0.7, yellow: 0.2, green: 0.1 },
    amount: 0.7,
    edible: true,
    mass: 0.8,
    pitch: 0.95,
    variants: sizes('小さめ', 0.75),
    shapes: () => [{ kind: 'cyl', rt: 1.3, rb: 1.65, h: 1.3, seg: 10 }],
    build: () => {
      const R = 1.55;
      const H = 1.25;
      const dome = { r: R, h: H, sz: 1 };
      const core = domeCore('g.napolitan_core', R, H, 1, 8);
      const pasta = surfaceStrands('g.napolitan2', {
        ...dome,
        n: 115,
        thick: 0.082,
        len: 2.4,
        seed: 7,
        swirl: true,
      });
      const sausage = onDome(
        'g.napolitan_sausage',
        { ...dome, n: 5, seed: 3, lift: 0.16 },
        () => new THREE.CylinderGeometry(0.27, 0.27, 0.1, 16),
      );
      const pepper = onDome('g.napolitan_pepper2', { ...dome, n: 7, seed: 5, lift: 0.14 }, () => {
        const t = new THREE.TorusGeometry(0.2, 0.045, 5, 12, Math.PI * 1.3);
        t.rotateX(Math.PI / 2);
        return t;
      });
      const onion = onDome('g.napolitan_onion', { ...dome, n: 5, seed: 9, lift: 0.13 }, () => {
        const t = new THREE.TorusGeometry(0.28, 0.04, 4, 10, Math.PI * 0.7);
        t.rotateX(Math.PI / 2);
        return t;
      });
      return group(
        mesh(
          core,
          memo('m.napolitan_core', () => glossy('#c24a20', 0.45, 0.4)),
        ),
        mesh(
          pasta,
          memo('m.napolitan', () => glossy('#d85a2a', 0.35, 0.6)),
        ),
        mesh(
          sausage,
          memo('m.napolitan_sausage', () => glossy('#cf6a55', 0.4, 0.4)),
        ),
        mesh(
          pepper,
          memo('m.pepper', () => glossy('#3c8a2e', 0.35, 0.5)),
        ),
        mesh(
          onion,
          memo('m.onion', () => glossy('#f0e2bf', 0.4, 0.4)),
        ),
      );
    },
  },
  {
    id: 'kamaboko',
    name: 'かまぼこ',
    category: '副菜',
    nutri: { main: 0.3 },
    colors: { red: 0.4, white: 0.6 },
    amount: 0.4,
    edible: true,
    mass: 0.5,
    pitch: 1.2,
    // 2 切れを少し倒して並べたもの
    shapes: () => [{ kind: 'box', half: [1.45, 0.8, 0.75] }],
    build: () => {
      // 板に乗った半円の断面：外側がピンク、中が白
      const arch = (k: number) => {
        const s = new THREE.Shape();
        s.moveTo(-1.4 * k, 0);
        s.lineTo(1.4 * k, 0);
        s.absellipse(0, 0, 1.4 * k, 1.5 * k, 0, Math.PI, false);
        s.closePath();
        return s;
      };
      const pink = memo('g.kamaboko_pink', () => {
        const e = new THREE.ExtrudeGeometry(arch(1), {
          depth: 0.44,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.03,
          bevelSegments: 2,
          curveSegments: 28,
        });
        e.translate(0, -0.75, -0.22);
        return e;
      });
      const white = memo('g.kamaboko_white', () => {
        const e = new THREE.ExtrudeGeometry(arch(0.84), {
          depth: 0.48,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.02,
          bevelSegments: 2,
          curveSegments: 28,
        });
        e.translate(0, -0.75, -0.24);
        return e;
      });
      const pm = memo('m.kamaboko_pink', () => glossy('#ee7a96', 0.32, 0.4));
      const wm = memo('m.kamaboko_white', () => glossy('#fcf9f2', 0.3, 0.35));
      const slice = () => group(mesh(pink, pm), mesh(white, wm));
      const a = slice();
      a.position.z = -0.33;
      a.rotation.x = -0.18;
      const b = slice();
      b.position.z = 0.33;
      b.rotation.x = -0.18;
      return group(a, b);
    },
  },
  {
    id: 'cabbage',
    name: '千切りキャベツ',
    short: 'キャベツ',
    category: '副菜',
    nutri: { veg: 0.6 },
    colors: { green: 0.7, white: 0.3 },
    amount: 0.6,
    edible: true,
    mass: 0.4,
    pitch: 0.9,
    variants: sizes('小さめ', 0.75),
    shapes: () => [{ kind: 'box', half: [2.0, 0.4, 1.5], pos: [0, 0.05, 0] }],
    build: () => {
      const dome = { r: 1.95, h: 1.05, sz: 0.78 };
      const core = domeCore('g.cabbage_core', dome.r, dome.h, dome.sz, 18);
      const light = surfaceStrands('g.cabbage_a2', {
        ...dome,
        n: 270,
        thick: 0.034,
        len: 1.1,
        seed: 17,
        swirl: false,
      });
      const green = surfaceStrands('g.cabbage_b2', {
        ...dome,
        n: 110,
        thick: 0.034,
        len: 1.0,
        seed: 19,
        swirl: false,
      });
      return group(
        mesh(
          core,
          memo('m.cabbage_core', () => std('#dde9b4', 0.7)),
        ),
        mesh(
          light,
          memo('m.cabbage_a', () => std('#f4f5da', 0.6)),
        ),
        mesh(
          green,
          memo('m.cabbage_b', () => std('#b4d47a', 0.6)),
        ),
      );
    },
  },
  {
    id: 'satoimo',
    name: '里芋の煮物',
    short: '里芋',
    category: '副菜',
    nutri: { veg: 0.5 },
    colors: { white: 0.5, brown: 0.5 },
    amount: 0.5,
    edible: true,
    mass: 0.7,
    pitch: 0.95,
    shapes: () => [{ kind: 'box', half: [1.55, 0.6, 1.3] }],
    build: () => {
      // 六方むき風の面取りシルエット＋煮汁が染みた縁の醤油色とほくほくクリーム色
      const g = memo('g.satoimo_v2', () => {
        const parts: THREE.BufferGeometry[] = [];
        const lay: [number, number, number][] = [
          [-0.72, 0, -0.45],
          [0.74, 0, -0.32],
          [0, 0.04, 0.58],
        ];
        const inner = new THREE.Color('#efe4cc');
        const glaze = new THREE.Color('#a66e38');
        const col = new THREE.Color();
        lay.forEach(([x, y, z], i) => {
          const e = puckGeo(0.76, 1.05, 0.48, 28);
          // わずかに六角面取りっぽく
          const p = e.attributes.position;
          const cols: number[] = [];
          for (let k = 0; k < p.count; k++) {
            const px = p.getX(k);
            const py = p.getY(k);
            const pz = p.getZ(k);
            const a = Math.atan2(pz, px);
            const hex = 0.94 + 0.06 * Math.cos(a * 6);
            p.setXYZ(k, px * hex * 1.08, py * 0.92, pz * hex * 0.94);
            // 端や下面ほど煮汁が濃く染みている
            const edge = THREE.MathUtils.clamp(
              Math.hypot(px / 0.76, py / 0.55, pz / 0.76) * 0.65 + (0.4 - py) * 0.35,
              0,
              1,
            );
            col.copy(inner).lerp(glaze, THREE.MathUtils.clamp(edge, 0, 1));
            cols.push(col.r, col.g, col.b);
          }
          e.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
          e.computeVertexNormals();
          e.rotateY(i * 1.3);
          e.translate(x, y, z);
          parts.push(e);
        });
        return mergeGeometries(parts);
      });
      return group(
        mesh(
          g,
          memo(
            'm.satoimo',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.24,
                clearcoat: 0.85,
                clearcoatRoughness: 0.16,
              }),
          ),
        ),
      );
    },
  },
  {
    id: 'ganmo',
    name: 'がんもどき',
    short: 'がんも',
    category: '副菜',
    nutri: { main: 0.4, veg: 0.2 },
    colors: { brown: 1 },
    amount: 0.6,
    edible: true,
    mass: 0.7,
    pitch: 0.95,
    shapes: () => [{ kind: 'cyl', rt: 1.45, rb: 1.45, h: 1.2, seg: 12 }],
    build: () => {
      const g = memo('g.ganmo', () => {
        const b = bumpify(puckGeo(1.45, 1.2, 0.4), 0.09, 4, 0.05, 71);
        return friedColors(b, '#c98a45', '#8c5624', [1.45, 1.45], { color: '#e46c2a', rate: 0.05 });
      });
      return group(
        mesh(
          g,
          memo(
            'm.ganmo',
            () =>
              new THREE.MeshPhysicalMaterial({
                color: '#ffffff',
                vertexColors: true,
                roughness: 0.5,
                clearcoat: 0.6,
                clearcoatRoughness: 0.3,
              }),
          ),
        ),
      );
    },
  },
  pickle('benishoga', '紅しょうが', { red: 1 }, 1.4, () =>
    group(
      mesh(
        domeCore('g.benishoga_core', 0.78, 0.56, 1, 22),
        memo('m.benishoga_core', () => glossy('#c92a4c', 0.4, 0.45)),
      ),
      mesh(
        strands('g.benishoga', { n: 34, r: 0.92, h: 0.72, thick: 0.042, len: 0.65, seed: 23 }),
        memo('m.benishoga', () => glossy('#e23a5e', 0.35, 0.5)),
      ),
    ),
  ),
  pickle('shibazuke', 'しば漬け', { red: 0.7, green: 0.3 }, 1.4, () =>
    group(
      mesh(
        domeCore('g.shibazuke_core', 0.82, 0.58, 1, 28),
        memo('m.shibazuke_core', () => glossy('#732252', 0.45, 0.4)),
      ),
      mesh(
        bits(
          'g.shibazuke',
          { n: 36, r: 0.92, h: 0.72, size: 1, seed: 29 },
          (rnd) => new THREE.CylinderGeometry(0.16 + rnd() * 0.08, 0.16 + rnd() * 0.08, 0.07, 7),
        ),
        memo('m.shibazuke', () => glossy('#8f2d66', 0.38, 0.45)),
      ),
      mesh(
        bits(
          'g.shibazuke_b',
          { n: 10, r: 0.82, h: 0.72, size: 1, seed: 31 },
          () => new THREE.CylinderGeometry(0.14, 0.14, 0.07, 7),
        ),
        memo('m.shibazuke_b', () => std('#5f8a3a', 0.45)),
      ),
    ),
  ),
  pickle('fukujin', '福神漬け', { red: 1 }, 1.4, () =>
    group(
      mesh(
        domeCore('g.fukujin_core', 0.82, 0.58, 1, 36),
        memo('m.fukujin_core', () => glossy('#962818', 0.35, 0.75)),
      ),
      mesh(
        bits('g.fukujin', { n: 40, r: 0.92, h: 0.72, size: 1, seed: 37 }, (rnd) =>
          rnd() < 0.5
            ? new THREE.CylinderGeometry(0.15, 0.15, 0.07, 6)
            : new THREE.CylinderGeometry(0.13, 0.13, 0.07, 8),
        ),
        memo('m.fukujin', () => glossy('#b83420', 0.3, 0.8)),
      ),
    ),
  ),
  pickle('kombu', '昆布の佃煮', { brown: 0.3 }, 1.3, () =>
    group(
      mesh(
        domeCore('g.kombu_core', 0.8, 0.52, 1, 40),
        memo('m.kombu_core', () => glossy('#1a120b', 0.25, 1)),
      ),
      mesh(
        bits(
          'g.kombu',
          { n: 32, r: 0.9, h: 0.62, size: 1, seed: 41 },
          (rnd) => new THREE.BoxGeometry(0.32 + rnd() * 0.14, 0.05, 0.14),
        ),
        memo('m.kombu', () => glossy('#241910', 0.22, 1)),
      ),
    ),
  ),
];

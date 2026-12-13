// お弁当屋さんのおかずで共通に使う形・色の部品
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { memo, group, type FoodDef } from '../kit';

/** 揚げ衣の色ムラ（こんがり色と、揚げ色の濃いところ） */
export function friedColors(
  g: THREE.BufferGeometry,
  light: string,
  dark: string,
  extent: [number, number],
  speck?: { color: string; rate: number },
): THREE.BufferGeometry {
  const p = g.attributes.position;
  const a = new THREE.Color(light);
  const b = new THREE.Color(dark);
  const sp = speck ? new THREE.Color(speck.color) : null;
  const c = new THREE.Color();
  const cols: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const edge = THREE.MathUtils.clamp(Math.hypot(x / extent[0], z / extent[1]), 0, 1);
    const grain = 0.5 + 0.5 * Math.sin(x * 5.1 - z * 4.3) * Math.cos(y * 6.2 + x * 3.1);
    c.copy(a).lerp(b, THREE.MathUtils.clamp(edge * 0.4 + grain * 0.35, 0, 1));
    if (sp && speck) {
      // 青のりの粒：ところどころ緑の点
      const h = Math.sin(x * 91.7 + y * 47.3 + z * 63.1) * 43758.5;
      if (h - Math.floor(h) < speck.rate) c.copy(sp);
    }
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

/** 決まった並びの乱数（同じ見た目を毎回作れるように） */
export function rng(seed: number) {
  let x = seed;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}

/** ふんわり盛った細いすじ（パスタ・キャベツ・紅しょうがなど） */
export function strands(
  key: string,
  o: { n: number; r: number; h: number; thick: number; len: number; seed: number },
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < o.n; i++) {
      const pts: THREE.Vector3[] = [];
      let a = rnd() * Math.PI * 2;
      let rr = Math.sqrt(rnd()) * o.r;
      const steps = 5;
      for (let k = 0; k < steps; k++) {
        // 山の形：真ん中ほど高く
        const y = o.h * (1 - (rr / o.r) ** 2) * (0.35 + 0.65 * rnd()) - o.h * 0.35;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr));
        a += ((rnd() - 0.5) * o.len) / Math.max(0.4, rr);
        rr = THREE.MathUtils.clamp(rr + (rnd() - 0.5) * o.len * 0.8, 0.1, o.r);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      parts.push(new THREE.TubeGeometry(curve, 28, o.thick, 5, false));
    }
    return mergeGeometries(parts);
  });
}

/** 小さなかけらを山に盛る（漬物・具の粒） */
export function bits(
  key: string,
  o: { n: number; r: number; h: number; size: number; seed: number },
  make: (rnd: () => number) => THREE.BufferGeometry,
) {
  return memo(key, () => {
    const rnd = rng(o.seed);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < o.n; i++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * o.r;
      const g = make(rnd);
      g.scale(o.size, o.size, o.size);
      g.rotateX(rnd() * Math.PI);
      g.rotateY(rnd() * Math.PI);
      const y = o.h * (1 - (rr / o.r) ** 2) * (0.4 + 0.6 * rnd()) - o.h * 0.4;
      g.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
      for (const k of Object.keys(g.attributes))
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    return mergeGeometries(parts);
  });
}

/** 漬物など小さな山の定義 */
export function pickle(
  id: string,
  name: string,
  colors: FoodDef['colors'],
  pitch: number,
  look: () => THREE.Object3D,
): FoodDef {
  return {
    id,
    name,
    category: 'アクセント',
    nutri: {},
    colors,
    amount: 0.2,
    edible: true,
    mass: 0.25,
    pitch,
    shapes: () => [{ kind: 'cyl', rt: 0.75, rb: 1.05, h: 0.7, seg: 10 }],
    build: () => group(look()),
  };
}

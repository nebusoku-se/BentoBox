// ソース（なぞってかける）と薬味（パラパラ散らす）
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { memo, type FoodDef } from './kit';

export interface ToppingStyle {
  kind: 'sauce' | 'sprinkle';
  color: string;
  /** 粒・しずくの大きさ（cm） */
  r: number;
  roughness: number;
  clearcoat: number;
  /** ソース：しずくを置く間隔。薬味：1 回に散らす数 */
  spacing: number;
  count: number;
  /** ソース：しずくのつぶれ具合（高さ ÷ 幅） */
  flat: number;
  /** 薬味：散らす半径 */
  spread: number;
  shape: 'drop' | 'flake' | 'ring' | 'grain';
}

const S = (o: Partial<ToppingStyle> & Pick<ToppingStyle, 'kind' | 'color' | 'r' | 'shape'>) =>
  ({
    roughness: 0.4,
    clearcoat: 0,
    spacing: 0.14,
    count: 0,
    flat: 0.45,
    spread: 1.2,
    ...o,
  }) as ToppingStyle;

export const TOPPING_STYLE: Record<string, ToppingStyle> = {
  worcester: S({
    kind: 'sauce',
    color: '#3b1c0e',
    r: 0.15,
    flat: 0.35,
    roughness: 0.15,
    clearcoat: 1,
    spacing: 0.11,
    shape: 'drop',
  }),
  ketchup: S({
    kind: 'sauce',
    color: '#c9231c',
    r: 0.2,
    flat: 0.45,
    roughness: 0.25,
    clearcoat: 0.8,
    spacing: 0.13,
    shape: 'drop',
  }),
  mayo: S({
    kind: 'sauce',
    color: '#fff3cf',
    r: 0.2,
    flat: 0.5,
    roughness: 0.45,
    clearcoat: 0.3,
    spacing: 0.13,
    shape: 'drop',
  }),
  curry: S({
    kind: 'sauce',
    color: '#8c5317',
    r: 0.75,
    flat: 0.24,
    roughness: 0.22,
    clearcoat: 1,
    spacing: 0.24,
    shape: 'drop',
  }),
  katsuobushi: S({
    kind: 'sprinkle',
    color: '#d9a06a',
    r: 0.3,
    roughness: 0.7,
    count: 16,
    spread: 1.3,
    shape: 'flake',
  }),
  negi: S({
    kind: 'sprinkle',
    color: '#5fae3a',
    r: 0.13,
    roughness: 0.5,
    count: 18,
    spread: 1.2,
    shape: 'ring',
  }),
  aonori: S({
    kind: 'sprinkle',
    color: '#2f5a1d',
    r: 0.07,
    roughness: 0.8,
    count: 70,
    spread: 1.3,
    shape: 'grain',
  }),
  cheese: S({
    kind: 'sprinkle',
    color: '#f5eccb',
    r: 0.065,
    roughness: 0.8,
    count: 70,
    spread: 1.3,
    shape: 'grain',
  }),
};

export function toppingMaterial(id: string): THREE.Material {
  const s = TOPPING_STYLE[id];
  return memo(
    `m.top_${id}`,
    () =>
      new THREE.MeshPhysicalMaterial({
        color: s.color,
        roughness: s.roughness,
        metalness: 0,
        clearcoat: s.clearcoat,
        clearcoatRoughness: 0.2,
        side: s.shape === 'flake' ? THREE.DoubleSide : THREE.FrontSide,
      }),
  );
}

/** しずく・粒 1 つ分の形（原点中心、+Y が表面の外向き） */
export function toppingPiece(id: string, variant = 0): THREE.BufferGeometry {
  const s = TOPPING_STYLE[id];
  return memo(`g.top_${id}_${variant % 4}`, () => {
    let g: THREE.BufferGeometry;
    switch (s.shape) {
      case 'drop':
        g = new THREE.SphereGeometry(s.r, 12, 8);
        g.scale(1, s.flat, 1);
        break;
      case 'flake': {
        // 薄く削った、ふちの不ぞろいな片
        const sh = new THREE.Shape();
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = s.r * (0.6 + 0.4 * Math.abs(Math.sin(a * (2 + variant) + variant)));
          const x = Math.cos(a) * rr * 1.3;
          const y = Math.sin(a) * rr * 0.8;
          if (i === 0) sh.moveTo(x, y);
          else sh.lineTo(x, y);
        }
        g = new THREE.ShapeGeometry(sh);
        g.rotateX(-Math.PI / 2);
        // 少し反らせる
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getX(i) ** 2 * 0.6);
        g.computeVertexNormals();
        break;
      }
      case 'ring':
        g = new THREE.TorusGeometry(s.r, s.r * 0.35, 6, 12);
        g.rotateX(Math.PI / 2);
        break;
      case 'grain':
        g = new THREE.IcosahedronGeometry(s.r * (0.8 + (variant % 3) * 0.2), 0);
        g.scale(1.3, 0.6, 1);
        break;
    }
    return g;
  });
}

/** トレイのアイコン用：ソースは小さな線、薬味は小さな山 */
function previewObject(id: string): THREE.Group {
  const s = TOPPING_STYLE[id];
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  if (s.kind === 'sauce') {
    const n = id === 'curry' ? 8 : 18;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = (t - 0.5) * (id === 'curry' ? 2.6 : 2.4);
      const z = Math.sin(t * Math.PI * 3) * (id === 'curry' ? 0.4 : 0.5);
      parts.push(
        toppingPiece(id)
          .clone()
          .applyMatrix4(m.makeTranslation(x, 0, z)),
      );
    }
  } else {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = Math.min(s.count, 40);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 1.0;
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rnd() - 0.5) * 0.8, rnd() * Math.PI, (rnd() - 0.5) * 0.8),
      );
      m.compose(
        new THREE.Vector3(Math.cos(a) * r, (1 - r) * 0.5 + rnd() * 0.1, Math.sin(a) * r),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      parts.push(toppingPiece(id, i).clone().applyMatrix4(m));
    }
  }
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(
    mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p))),
    toppingMaterial(id),
  );
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

const T = (
  id: string,
  name: string,
  colors: FoodDef['colors'],
  pitch: number,
  short?: string,
): FoodDef => ({
  id,
  name,
  short,
  category: 'ソース',
  nutri: {},
  colors,
  amount: 0.15,
  edible: true,
  mass: 0,
  pitch,
  shapes: () => [],
  build: () => previewObject(id),
});

export const TOPPINGS: FoodDef[] = [
  T('worcester', 'ウスターソース', { brown: 1 }, 0.9, 'ソース'),
  T('ketchup', 'ケチャップ', { red: 1 }, 1.0),
  T('mayo', 'マヨネーズ', { white: 0.7, yellow: 0.3 }, 1.1, 'マヨ'),
  T('curry', 'カレー', { brown: 0.6, yellow: 0.4 }, 0.8),
  T('katsuobushi', 'かつおぶし', { brown: 1 }, 1.3, 'かつお節'),
  T('negi', '刻みねぎ', { green: 1 }, 1.3, 'ねぎ'),
  T('aonori', '青のり', { green: 1 }, 1.4),
  T('cheese', '粉チーズ', { white: 0.6, yellow: 0.4 }, 1.4, 'チーズ'),
];

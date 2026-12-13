// 入れ物と飾り：アルミカップ（中に食材を入れられる）、魚のしょうゆ入れ、ピック
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { memo, std, mesh, group, type FoodDef, type ShapeSpec } from './kit';

// ---------- アルミカップ ----------

/** カップの大きさ（cm）：上の半径・底の半径・高さ */
const CUP = { top: 2.3, bottom: 1.7, h: 1.8 };

/** 縁の形：丸か、角の丸い四角（向き a での半径の倍率） */
function outline(square: boolean, a: number): number {
  if (!square) return 1;
  // 角の丸い四角（スーパー楕円）
  const n = 5;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n) * 0.9;
}

/** ひだの付いたアルミカップ（側面は少し外に開き、縁は軽く外へ折れる） */
function cupGeo(square: boolean): THREE.BufferGeometry {
  return memo(`g.alucup_${square ? 'sq' : 'round'}`, () => {
    const SEG = 160;
    const ROWS = 10;
    const PLEATS = 40;
    const pos: number[] = [];
    const idx: number[] = [];
    // 側面：下から上へ。上の方ほどひだが深く、縁でわずかに外へ反る
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const y = -CUP.h / 2 + t * CUP.h;
      const base = CUP.bottom + (CUP.top - CUP.bottom) * t + (t > 0.9 ? (t - 0.9) * 2.2 : 0);
      for (let k = 0; k < SEG; k++) {
        const a = (k / SEG) * Math.PI * 2;
        const pleat = 1 + 0.025 * (0.3 + 0.7 * t) * Math.cos(a * PLEATS);
        const rr = base * outline(square, a) * pleat;
        pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let k = 0; k < SEG; k++) {
        const a = r * SEG + k;
        const b = r * SEG + ((k + 1) % SEG);
        idx.push(a, b, a + SEG, b, b + SEG, a + SEG);
      }
    }
    // 底：側面のいちばん下の輪を中心でふさぐ。中央は少し持ち上げる
    // （箱の床と同じ高さだと、床が透けてちらつく）
    const center = pos.length / 3;
    pos.push(0, -CUP.h / 2 + 0.1, 0);
    for (let k = 0; k < SEG; k++) idx.push(center, (k + 1) % SEG, k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** 中に物が入る当たり判定：底の板と、まわりを囲む壁 */
function cupShapes(square: boolean): ShapeSpec[] {
  const shapes: ShapeSpec[] = [
    {
      kind: 'box',
      half: [CUP.bottom * 0.75, 0.08, CUP.bottom * 0.75],
      pos: [0, -CUP.h / 2 + 0.08, 0],
    },
  ];
  // 壁は上下 2 段（上に向かって広がる形に合わせる）
  const N = 10;
  for (const [t, y] of [
    [0.2, -CUP.h / 4],
    [square ? 0.7 : 0.85, CUP.h / 4],
  ]) {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = (CUP.bottom + (CUP.top - CUP.bottom) * t) * outline(square, a);
      const w = ((2 * Math.PI * r) / N) * 0.58;
      shapes.push({
        kind: 'box',
        half: [w, CUP.h / 4, 0.06],
        pos: [Math.cos(a) * r, y, Math.sin(a) * r],
        rot: [0, Math.PI / 2 - a, 0],
      });
    }
  }
  return shapes;
}

function cupDef(id: string, name: string, color: string, square = false): FoodDef {
  const silver = color === 'silver';
  return {
    id,
    name,
    short: name.replace('アルミカップ', 'カップ'),
    category: 'アクセント',
    nutri: {},
    // 色付きのカップは少しだけ彩りになる
    colors: silver
      ? {}
      : { [color === 'red' ? 'red' : color === 'green' ? 'green' : 'yellow']: 0.4 },
    amount: silver ? 0 : 0.2,
    edible: false,
    mass: 0.5,
    pitch: 1.6,
    variants: [
      { label: 'ふつう' },
      { label: '小さめ', scale: 0.76 },
      { label: 'ミニ', scale: 0.58 },
    ],
    shapes: () => cupShapes(square),
    build: () => {
      const hex = { silver: '#dfe2e6', red: '#d0373f', green: '#3aa35a', yellow: '#e9b92c' }[
        color
      ]!;
      return group(
        mesh(
          cupGeo(square),
          memo(`m.alucup_${color}`, () =>
            std(hex, silver ? 0.28 : 0.32, {
              metalness: silver ? 0.9 : 0.6,
              side: THREE.DoubleSide,
            }),
          ),
        ),
      );
    },
  };
}

// ---------- 魚のしょうゆ入れ ----------

function shoyuGeo(): { body: THREE.BufferGeometry; soy: THREE.BufferGeometry } {
  return memo('g.shoyu', () => {
    // 魚の胴：横に長い回転体（頭が右、尾が左）
    const prof = [
      [0.02, -1.5],
      [0.35, -1.2],
      [0.62, -0.5],
      [0.68, 0.2],
      [0.55, 0.9],
      [0.3, 1.35],
      [0.18, 1.5],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const lathe = new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(30), 24);
    lathe.scale(1, 1, 0.8);
    lathe.rotateZ(-Math.PI / 2);
    // 尾びれ
    const tail = new THREE.Shape();
    tail.moveTo(0, 0);
    tail.lineTo(-0.8, 0.55);
    tail.quadraticCurveTo(-0.6, 0, -0.8, -0.55);
    tail.closePath();
    const tg = new THREE.ExtrudeGeometry(tail, { depth: 0.08, bevelEnabled: false });
    tg.translate(-1.4, 0, -0.04);
    const body = mergeGeometries([lathe.toNonIndexed(), tg.toNonIndexed()]);
    body.computeVertexNormals();
    // 中のしょうゆ（胴の下半分に溜まっている）
    const soy = new THREE.SphereGeometry(0.55, 20, 12);
    soy.scale(2.1, 0.55, 0.8);
    soy.translate(0, -0.18, 0);
    return { body, soy };
  });
}

// ---------- ピック ----------

function pickDef(kind: 'flag' | 'heart'): FoodDef {
  const STICK = 3.0;
  const buildPick = (alt = false) => {
    const stick = memo('g.pick_stick', () => {
      const c = new THREE.CylinderGeometry(0.05, 0.03, STICK, 8);
      return c;
    });
    const g = group(
      mesh(
        stick,
        memo('m.pick_stick', () => std('#f4f1ea', 0.4)),
      ),
    );
    if (kind === 'flag') {
      const cloth = memo('g.pick_flag', () => {
        const p = new THREE.PlaneGeometry(1.5, 1.0, 12, 4);
        // 風になびくように少し波打たせる
        const a = p.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const x = a.getX(i);
          a.setZ(i, Math.sin((x + 0.75) * 3) * 0.08);
        }
        p.computeVertexNormals();
        p.translate(0.75, 0, 0);
        return p;
      });
      const dot = memo('g.pick_flag_dot', () => {
        const c = new THREE.CircleGeometry(0.28, 24);
        c.translate(0.75, 0, 0.1);
        return c;
      });
      const f = mesh(
        cloth,
        memo(alt ? 'm.pick_flag_b' : 'm.pick_flag', () =>
          std(alt ? '#3b7dd8' : '#fbfbf7', 0.6, { side: THREE.DoubleSide }),
        ),
      );
      f.position.y = STICK / 2 - 0.45;
      const d = mesh(
        dot,
        memo(alt ? 'm.pick_flag_dot_b' : 'm.pick_flag_dot', () =>
          std(alt ? '#f8d247' : '#d6283a', 0.5, { side: THREE.DoubleSide }),
        ),
      );
      d.position.y = STICK / 2 - 0.45;
      g.add(f, d);
    } else {
      const heart = memo('g.pick_heart', () => {
        const s = new THREE.Shape();
        s.moveTo(0, -0.55);
        s.bezierCurveTo(-0.15, -0.35, -0.75, -0.1, -0.7, 0.25);
        s.bezierCurveTo(-0.65, 0.6, -0.15, 0.62, 0, 0.3);
        s.bezierCurveTo(0.15, 0.62, 0.65, 0.6, 0.7, 0.25);
        s.bezierCurveTo(0.75, -0.1, 0.15, -0.35, 0, -0.55);
        const e = new THREE.ExtrudeGeometry(s, {
          depth: 0.12,
          bevelEnabled: true,
          bevelThickness: 0.05,
          bevelSize: 0.05,
          bevelSegments: 2,
        });
        e.translate(0, 0, -0.06);
        return e;
      });
      const h = mesh(
        heart,
        memo(
          alt ? 'm.pick_heart_y' : 'm.pick_heart',
          () =>
            new THREE.MeshPhysicalMaterial({
              color: alt ? '#f7c93b' : '#ff5f8f',
              roughness: 0.2,
              clearcoat: 1,
              clearcoatRoughness: 0.1,
            }),
        ),
      );
      h.position.y = STICK / 2 + 0.3;
      g.add(h);
    }
    return g;
  };
  return {
    id: `pick_${kind}`,
    name: kind === 'flag' ? '旗ピック' : 'ハートピック',
    category: 'アクセント',
    nutri: {},
    colors: kind === 'flag' ? { red: 0.2, white: 0.1 } : { red: 0.3 },
    amount: 0.1,
    edible: false,
    mass: 0.1,
    pitch: 1.7,
    // 食材に刺したように立つ（倒れない）
    upright: true,
    variants:
      kind === 'flag'
        ? [{ label: '日の丸' }, { label: 'あお', build: () => buildPick(true) }]
        : [{ label: 'ピンク' }, { label: 'きいろ', build: () => buildPick(true) }],
    shapes: () => [
      { kind: 'box', half: [0.06, STICK / 2, 0.06] },
      { kind: 'box', half: [0.7, 0.5, 0.05], pos: [kind === 'flag' ? 0.7 : 0, STICK / 2, 0] },
    ],
    build: () => buildPick(false),
  };
}

export const CUPS: FoodDef[] = [
  cupDef('alucup', 'アルミカップ', 'silver'),
  cupDef('alucup_red', 'アルミカップ赤', 'red'),
  cupDef('alucup_green', 'アルミカップ緑', 'green'),
  cupDef('alucup_yellow', 'アルミカップ黄', 'yellow'),
  cupDef('alucup_sq', 'アルミカップ四角', 'silver', true),
  {
    id: 'shoyu',
    name: 'しょうゆ入れ',
    category: 'アクセント',
    nutri: {},
    colors: {},
    amount: 0,
    edible: false,
    mass: 0.2,
    pitch: 1.6,
    shapes: () => [
      { kind: 'box', half: [1.72, 0.65, 0.52], pos: [0.13, 0, 0] },
      // 尾びれ
      { kind: 'box', half: [0.4, 0.5, 0.1], pos: [-1.8, 0, 0] },
    ],
    build: () => {
      const { body, soy } = shoyuGeo();
      const cap = memo('g.shoyu_cap', () => {
        const c = new THREE.CylinderGeometry(0.22, 0.22, 0.4, 16);
        c.rotateZ(Math.PI / 2);
        c.translate(1.65, 0, 0);
        return c;
      });
      const shell = mesh(
        body,
        memo(
          'm.shoyu',
          () =>
            new THREE.MeshPhysicalMaterial({
              color: '#f2f6f4',
              roughness: 0.08,
              metalness: 0,
              clearcoat: 1,
              transparent: true,
              opacity: 0.42,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
        ),
      );
      shell.renderOrder = 1;
      return group(
        mesh(
          soy,
          memo('m.shoyu_soy', () => std('#3a1d10', 0.2)),
        ),
        shell,
        mesh(
          cap,
          memo('m.shoyu_cap', () => std('#d8312f', 0.4)),
        ),
      );
    },
  },
  pickDef('flag'),
  pickDef('heart'),
];

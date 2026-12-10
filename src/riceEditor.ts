// ごはんの段階：最初にごはんを敷き、つまみで大きさ・高さ・位置を直す
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { Stage } from './scene';
import type { Bento } from './boxes';
import {
  FOOD_BY_ID,
  polyArea,
  polyCentroid,
  riceSlabBody,
  riceSlabGeometry,
  riceSlabMat,
  type FoodDef,
  type P2,
} from './foods';
import { riceFootprint, type RiceRect } from './rice';
import { placedOf, type Placed } from './placed';
import type { Fx } from './fx';
import * as sfx from './audio';

/** ごはん編集が Game から借りるもの */
export interface RiceHost {
  readonly stage: Stage;
  readonly world: CANNON.World;
  readonly canvas: HTMLCanvasElement;
  readonly foodMat: CANNON.Material;
  readonly fx: Fx;
  bento(): Bento;
  /** つまみを出してよいか（ごはんの段階で遊んでいる最中） */
  editing(): boolean;
  pointerRay(e: PointerEvent): THREE.Ray;
  /** 敷き直したとき：上の食材を起こし、しばらく暴れないようにする */
  settle(): void;
  onRiceChange(): void;
}

/** ごはんのつまみのアイコン（白い丸にオレンジの矢印） */
function gripSprite(kind: 'resize' | 'height' | 'move'): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.shadowColor = 'rgba(90,50,20,0.35)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 62, 50, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#e8915a';
  ctx.lineWidth = 7;
  ctx.stroke();
  // 矢印（両端に三角）
  const arrow = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.strokeStyle = '#d0682f';
    ctx.fillStyle = '#d0682f';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    for (const [ax, ay, bx, by] of [
      [x1, y1, x2, y2],
      [x2, y2, x1, y1],
    ]) {
      const a = Math.atan2(ay - by, ax - bx);
      ctx.beginPath();
      ctx.moveTo(ax + Math.cos(a) * 6, ay + Math.sin(a) * 6);
      ctx.lineTo(ax - Math.cos(a - 0.6) * 18, ay - Math.sin(a - 0.6) * 18);
      ctx.lineTo(ax - Math.cos(a + 0.6) * 18, ay - Math.sin(a + 0.6) * 18);
      ctx.closePath();
      ctx.fill();
    }
  };
  if (kind === 'resize') arrow(40, 86, 88, 38);
  else if (kind === 'height') arrow(64, 28, 64, 96);
  else {
    arrow(30, 62, 98, 62);
    arrow(64, 28, 64, 96);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }),
  );
  sp.scale.setScalar(2.6);
  sp.renderOrder = 10;
  sp.visible = false;
  return sp;
}

export class RiceEditor {
  /** ごはんの長方形（無しなら null） */
  rect: RiceRect | null = null;
  /** 敷いたごはん（採点・物理用。置いた食材の一覧とは別に持つ） */
  item: Placed | null = null;
  readonly obj = new THREE.Group();
  /** つまみ：角＝大きさ、前の角＝高さ、真ん中＝移動（いつもカメラを向く丸いアイコン） */
  private corner = gripSprite('resize');
  private top = gripSprite('height');
  private mover = gripSprite('move');
  private drag: {
    kind: 'corner' | 'height' | 'move';
    start: RiceRect;
    x: number;
    y: number;
    px: number;
    pz: number;
  } | null = null;
  private raycaster = new THREE.Raycaster();
  private host: RiceHost;

  constructor(host: RiceHost) {
    this.host = host;
    this.mover.scale.setScalar(2.0);
    // 壁や食材の陰でも見えるよう、つまみはいつも手前に描く
    host.stage.scene.add(this.obj, this.corner, this.top, this.mover);
  }

  /** ごはんを無しにする */
  clear(): void {
    this.rect = null;
    this.rebuild(true);
  }

  /** ごはんの長方形を決める（はみ出しや小さすぎは直す） */
  set(r: RiceRect, commit = true): void {
    const bento = this.host.bento();
    const b = bento.bounds;
    const MIN = 2;
    const maxH = Math.floor((bento.rimY - bento.floorTop) * 2) / 2;
    const x0 = THREE.MathUtils.clamp(Math.min(r.x0, r.x1 - MIN), b.minX, b.maxX - MIN);
    const z0 = THREE.MathUtils.clamp(Math.min(r.z0, r.z1 - MIN), b.minZ, b.maxZ - MIN);
    this.rect = {
      x0,
      z0,
      x1: THREE.MathUtils.clamp(r.x1, x0 + MIN, b.maxX),
      z1: THREE.MathUtils.clamp(r.z1, z0 + MIN, b.maxZ),
      h: THREE.MathUtils.clamp(r.h, 1, maxH),
    };
    this.rebuild(commit);
  }

  /** ごはんの大きさ（横・奥行き・高さ cm） */
  get size(): { x: number; z: number; h: number } | null {
    const r = this.rect;
    if (!r) return null;
    // 仕切りや壁で切り抜いたあとの、実際に敷かれている範囲で測る
    const poly = riceFootprint(this.host.bento(), r);
    if (!poly) return { x: r.x1 - r.x0, z: r.z1 - r.z0, h: r.h };
    const xs = poly.map((q) => q[0]);
    const zs = poly.map((q) => q[1]);
    return {
      x: Math.max(...xs) - Math.min(...xs),
      z: Math.max(...zs) - Math.min(...zs),
      h: r.h,
    };
  }

  /** ごはんの見た目（と、commit なら当たり判定）を作り直す */
  private rebuild(commit: boolean): void {
    const bento = this.host.bento();
    const world = this.host.world;
    const r = this.rect;
    // ごはん本体だけ作り直す（上にかけたソースなどは残す。ごはん無しなら全部片づける）
    for (const c of [...this.obj.children]) {
      if (r && !c.userData.slab) continue;
      this.obj.remove(c);
      if (c instanceof THREE.Mesh && c.userData.slab) c.geometry.dispose();
    }
    const poly = r ? riceFootprint(bento, r) : null;
    let local: P2[] = [];
    let cx = 0;
    let cz = 0;
    if (r && poly) {
      [cx, cz] = polyCentroid(poly);
      local = poly.map(([x, z]) => [x - cx, z - cz] as P2);
      const m = new THREE.Mesh(riceSlabGeometry(local, r.h), riceSlabMat());
      m.castShadow = m.receiveShadow = true;
      m.userData.slab = true;
      this.obj.add(m);
      this.obj.position.set(cx, bento.floorTop + r.h / 2, cz);
    }
    if (commit) {
      if (this.item) {
        world.removeBody(this.item.body);
        this.item = null;
      }
      if (r && poly) {
        const def = FOOD_BY_ID.get('rice')!;
        // 量（体積）に応じて栄養・色の重みを決める（標準 6 × 2.5 × 4.4cm = 66cm³）
        const k = (Math.abs(polyArea(local)) * r.h) / 66;
        const d: FoodDef = { ...def, nutri: { staple: 1.5 * k }, amount: 1.6 * k };
        const body = riceSlabBody(local, r.h, this.obj.position, this.host.foodMat);
        world.addBody(body);
        this.item = placedOf(d, this.obj, body);
      }
      // 上に乗っている食材があれば、置き直しに合わせて動けるように
      this.host.settle();
    }
    this.updateGrips();
    this.host.onRiceChange();
  }

  /** つまみの位置（角：手前右＝大きさ、手前左＝高さ、真ん中＝移動） */
  updateGrips(): void {
    const r = this.rect;
    const show = this.host.editing() && !!r && this.obj.children.length > 0;
    this.corner.visible = this.top.visible = this.mover.visible = show;
    if (!show || !r) return;
    const bento = this.host.bento();
    const poly = riceFootprint(bento, r)!;
    const top = bento.floorTop + r.h + 0.6;
    const c = this.obj.position;
    // 切り抜いた形のうち、(tx, tz) にいちばん近い角を、つかみやすいよう少し内側に
    const cornerNear = (tx: number, tz: number): [number, number] => {
      let best = poly[0];
      let bd = Infinity;
      for (const p of poly) {
        const d = Math.hypot(p[0] - tx, p[1] - tz);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      const dx = c.x - best[0];
      const dz = c.z - best[1];
      const dl = Math.hypot(dx, dz) || 1;
      const pull = Math.min(1.1, dl * 0.35);
      return [best[0] + (dx / dl) * pull, best[1] + (dz / dl) * pull];
    };
    const [rx, rz] = cornerNear(r.x1, r.z1);
    const [hx, hz] = cornerNear(r.x0, r.z1);
    this.corner.position.set(rx, top, rz);
    this.top.position.set(hx, top, hz);
    this.mover.position.set(c.x, top, c.z);
  }

  /** つまみかごはん本体を触ったか（触っていたらドラッグを始める） */
  grab(e: PointerEvent): boolean {
    if (!this.rect) return false;
    const { canvas, stage } = this.host;
    const rect = canvas.getBoundingClientRect();
    const near = (o: THREE.Object3D) => {
      const v = o.getWorldPosition(new THREE.Vector3()).project(stage.camera);
      const sx = rect.left + ((v.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - v.y) / 2) * rect.height;
      return Math.hypot(sx - e.clientX, sy - e.clientY);
    };
    let kind: 'corner' | 'height' | 'move' | null = null;
    const dc = near(this.corner);
    const dh = near(this.top);
    const dm = near(this.mover);
    const dmin = Math.min(dc, dh, dm);
    if (dmin < 36) kind = dmin === dc ? 'corner' : dmin === dh ? 'height' : 'move';
    else {
      this.raycaster.ray.copy(this.host.pointerRay(e));
      if (this.raycaster.intersectObject(this.obj, true).length) kind = 'move';
    }
    if (!kind) return false;
    const hit = this.pointerOnPlane(e, this.host.bento().floorTop + this.rect.h);
    this.drag = {
      kind,
      start: { ...this.rect },
      x: e.clientX,
      y: e.clientY,
      px: hit?.x ?? 0,
      pz: hit?.z ?? 0,
    };
    sfx.click();
    return true;
  }

  private pointerOnPlane(e: PointerEvent, y: number): THREE.Vector3 | null {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    return this.host.pointerRay(e).intersectPlane(plane, new THREE.Vector3());
  }

  move(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    const s0 = d.start;
    const bento = this.host.bento();
    if (d.kind === 'height') {
      // 上にドラッグで高く、下で低く（0.5cm 刻み）
      const h = Math.round((s0.h + (d.y - e.clientY) * 0.04) * 2) / 2;
      this.set({ ...s0, h }, false);
      return;
    }
    const p = this.pointerOnPlane(e, bento.floorTop + s0.h);
    if (!p) return;
    if (d.kind === 'corner') {
      // 反対側の角は動かさずに、手前右の角を指に合わせる
      this.set({ ...s0, x1: p.x, z1: p.z }, false);
    } else {
      const b = bento.bounds;
      const w = s0.x1 - s0.x0;
      const dd = s0.z1 - s0.z0;
      const x0 = THREE.MathUtils.clamp(s0.x0 + p.x - d.px, b.minX, b.maxX - w);
      const z0 = THREE.MathUtils.clamp(s0.z0 + p.z - d.pz, b.minZ, b.maxZ - dd);
      this.set({ ...s0, x0, x1: x0 + w, z0, z1: z0 + dd }, false);
    }
  }

  end(): void {
    if (!this.drag || !this.rect) return;
    this.drag = null;
    this.set(this.rect, true);
    sfx.squish();
    const t = this.obj.position;
    this.host.fx.pop(t.x, this.host.bento().floorTop + this.rect.h, t.z, 0.5);
  }
}

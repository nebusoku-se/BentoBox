import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from './config';
import { createStage, type Stage } from './scene';
import { BOXES, buildBento, buildLid, disposeBento, type Bento } from './boxes';
import { FOOD_BY_ID, makeBody, setBodyScale, type FoodDef } from './foods';
import * as sfx from './audio';
import type { ItemState, ScoreInput } from './scoring';

export type Mode = 'title' | 'play' | 'shoot' | 'result';

interface Placed {
  def: FoodDef;
  obj: THREE.Object3D;
  body: CANNON.Body;
  lastSound: number;
  lastRoll: number;
  /** 見た目と当たり判定の大きさ（押し込むと縮み、離すと戻る） */
  scale: number;
  bodyScale: number;
  /** ほぼ静止している時間（細かい震えが続く食材を眠らせるため） */
  still: number;
}

interface Cam {
  yaw: number;
  pitch: number;
  dist: number;
}

const TITLE_PITCH = 0.62;
const SHOT = { yaw: 0.42, pitch: 0.86 };

export class Game {
  readonly stage: Stage;
  readonly world: CANNON.World;
  mode: Mode = 'title';
  bento!: Bento;
  boxIndex = 0;
  placed: Placed[] = [];
  selected: FoodDef | null = null;
  /** 画面上下の UI が覆う高さ（px） */
  insets = { top: 0, bottom: 0 };
  onChange: (() => void) | null = null;
  onShot: ((photo: HTMLCanvasElement) => void) | null = null;
  /** フタが閉まった瞬間（浮いたかどうか） */
  onLid: ((floating: boolean) => void) | null = null;
  /** 記念写真を撮る直前（録画を止めるため） */
  onBeforeCapture: (() => void) | null = null;
  private lid: THREE.Group | null = null;
  private lidRest = 0;
  private lidFloat = false;
  private lidShut = false;
  /** ここで指を離すと置くのをやめる領域（画面座標） */
  cancelRect: (() => DOMRect | null) | null = null;
  /** 配置ドラッグの状態が変わったとき */
  onPlaceDrag: ((state: 'none' | 'drag' | 'cancel') => void) | null = null;

  private ghost: THREE.Object3D | null = null;
  private ghostBaseY = 0;
  private ghostXZ: { x: number; z: number } | null = null;
  private yawStep = 0;
  private tilted = false;
  /** ゴーストの向きの目標（表示はここへ滑らかに回る） */
  private ghostTarget = new THREE.Quaternion();
  private ghostHiddenUntil = 0;
  private replaceT = 0;
  private overCancel = false;
  private dragMoved = false;
  /** 押し込みモード */
  pushMode = false;
  /** 押し込み中の食材と、指の位置（水平面上） */
  private pressed: Placed | null = null;
  private pressTo: { x: number; z: number } | null = null;
  /** この時刻まではまわりの食材が飛ばないよう速さを抑える */
  private calmUntil = 0;
  private pusher: THREE.Mesh;
  private marker: THREE.Mesh;
  /** 着地予測：落ちて最初に止まる位置の半透明の影と、そこまでの点線 */
  private landing: THREE.Object3D | null = null;
  private landingY = 0;
  private guide = new THREE.Group();
  private landingMat = new THREE.MeshBasicMaterial({
    color: '#3f6fc0',
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  private foodMat = new CANNON.Material('food');
  private boxMat = new CANNON.Material('box');
  private cam: Cam = { yaw: 0, pitch: TITLE_PITCH, dist: 60 };
  private camGoal: Cam = { yaw: 0, pitch: TITLE_PITCH, dist: 60 };
  private time = 0;
  private physicsOn = true;
  private shootT = -1;
  private drag: { id: number; x: number; y: number; kind: 'cam' | 'place' | 'push' } | null = null;
  private raycaster = new THREE.Raycaster();
  private rayResult = new CANNON.RaycastResult();
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.stage = createStage(canvas);
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, CONFIG.gravity, 0),
      allowSleep: true,
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 12;
    this.world.defaultContactMaterial.friction = 0.5;
    this.world.defaultContactMaterial.restitution = 0.1;
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.foodMat, this.foodMat, { friction: 0.6, restitution: 0.05 }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.foodMat, this.boxMat, { friction: 0.45, restitution: 0.12 }),
    );
    const ground = new CANNON.Body({ mass: 0, material: this.boxMat });
    ground.addShape(new CANNON.Plane());
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(ground);

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.marker.renderOrder = 2;
    this.marker.visible = false;
    this.stage.scene.add(this.marker);

    const dotGeo = new THREE.SphereGeometry(0.13, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#d9482b' });
    for (let i = 0; i < 8; i++) this.guide.add(new THREE.Mesh(dotGeo, dotMat));
    this.guide.visible = false;
    this.stage.scene.add(this.guide);

    // 押し込みの目印（指先の丸）
    this.pusher = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1),
      new THREE.MeshStandardMaterial({
        color: '#ff9a62',
        roughness: 0.5,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    );
    this.pusher.renderOrder = 3;
    this.pusher.visible = false;
    this.stage.scene.add(this.pusher);

    this.setBox(0);
    this.bindPointer();
  }

  // ---------- 弁当箱 ----------

  setBox(index: number): void {
    this.clearFoods();
    if (this.bento) disposeBento(this.bento, this.world);
    this.boxIndex = (index + BOXES.length) % BOXES.length;
    this.bento = buildBento(BOXES[this.boxIndex], this.world, this.boxMat);
    this.stage.scene.add(this.bento.group);
    this.updateCamGoal();
  }

  // ---------- モード ----------

  startPlay(): void {
    this.mode = 'play';
    this.physicsOn = true;
    this.clearFoods();
    // タイトルで回っていたカメラを近い向きから戻す
    this.cam.yaw = Math.atan2(Math.sin(this.cam.yaw), Math.cos(this.cam.yaw));
    this.camGoal.yaw = 0;
    this.camGoal.pitch = CONFIG.cameraPitch;
    this.updateCamGoal();
  }

  toTitle(): void {
    this.select(null);
    this.clearFoods();
    this.mode = 'title';
    this.physicsOn = true;
    this.camGoal.pitch = TITLE_PITCH;
    this.updateCamGoal();
    this.fillSample();
  }

  /** タイトル用の見本弁当（箱の大きさに合わせて並べる） */
  fillSample(): void {
    this.clearFoods();
    let hx = 0;
    let hz = 0;
    for (const [x, z] of this.bento.inner) {
      hx = Math.max(hx, Math.abs(x));
      hz = Math.max(hz, Math.abs(z));
    }
    const plan: [string, number, number, number][] = [
      ['lettuce', 0.42, -0.5, 0],
      ['rice', -0.5, -0.3, 0],
      ['ume', -0.5, -0.3, 0],
      ['tamago', -0.62, 0.55, 2],
      ['tamago', -0.3, 0.55, 2],
      ['karaage', 0.3, -0.5, 0],
      ['karaage', 0.62, -0.42, 3],
      ['broccoli', 0.3, 0.5, 0],
      ['tomato', 0.68, 0.35, 0],
      ['tako', 0.48, 0.12, 1],
    ];
    for (const [id, u, v, yaw] of plan) {
      const def = FOOD_BY_ID.get(id);
      if (!def) continue;
      let x = u * hx * 0.85;
      let z = v * hz * 0.85;
      for (let i = 0; i < 6 && !this.bento.contains(x, z, -1); i++) {
        x *= 0.85;
        z *= 0.85;
      }
      this.dropAt(def, x, z, yaw);
    }
  }

  resumePlay(): void {
    this.mode = 'play';
    this.physicsOn = true;
    this.camGoal.yaw = 0;
    this.camGoal.pitch = CONFIG.cameraPitch;
    this.updateCamGoal();
  }

  finish(): boolean {
    if (this.mode !== 'play' || this.placed.length === 0) return false;
    this.select(null);
    this.mode = 'shoot';
    this.physicsOn = false;
    this.shootT = 0;
    // フタ：箱に収まった食材のいちばん高いところで止まる
    let top = this.bento.rimY;
    for (const p of this.placed) {
      const c = p.body.position;
      if (!this.bento.contains(c.x, c.z, 0.3)) continue;
      top = Math.max(top, new THREE.Box3().setFromObject(p.obj).max.y);
    }
    this.lidFloat = top > this.bento.rimY + CONFIG.overflowMargin;
    this.lidRest = this.lidFloat ? top - 0.15 : this.bento.rimY;
    this.lidShut = false;
    this.lid = buildLid(this.bento.def);
    this.lid.position.y = this.lidRest + 18;
    this.stage.scene.add(this.lid);
    this.camGoal.yaw = SHOT.yaw;
    this.camGoal.pitch = SHOT.pitch;
    this.updateCamGoal();
    this.camGoal.dist *= 0.95;
    return true;
  }

  // ---------- 食材の操作 ----------

  setPushMode(on: boolean): void {
    if (on) this.select(null);
    this.pushMode = on;
    this.pressed = null;
    this.pressTo = null;
    this.pusher.visible = false;
  }

  select(def: FoodDef | null): void {
    if (def) this.pushMode = false;
    if (this.ghost) {
      this.ghost.removeFromParent();
      this.ghost = null;
    }
    if (this.landing) {
      this.landing.removeFromParent();
      this.landing = null;
    }
    this.selected = def;
    this.marker.visible = false;
    if (!def) return;
    this.landing = def.build();
    this.landing.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.material = this.landingMat;
        o.castShadow = false;
        o.receiveShadow = false;
        o.renderOrder = 1;
      }
    });
    this.landing.visible = false;
    this.stage.scene.add(this.landing);
    this.ghost = def.build();
    this.ghost.visible = false;
    this.stage.scene.add(this.ghost);
    this.ghostTarget.copy(this.ghostQuat());
    this.ghost.quaternion.copy(this.ghostTarget);
    // 選んだ時点で箱の上に浮かべておく（向きを確かめてから置けるように）
    const at = this.ghostXZ ?? { x: 0, z: 0 };
    this.placeGhost(at.x, at.z);
  }

  /** 現在の回転角（度） */
  get rotationDeg(): number {
    return Math.round((this.yawStep * CONFIG.rotateStep * 180) / Math.PI);
  }

  get isTilted(): boolean {
    return this.tilted;
  }

  rotate(): void {
    this.yawStep = (this.yawStep + 1) % 8;
    sfx.click();
    this.refreshGhost();
  }

  tilt(): void {
    this.tilted = !this.tilted;
    sfx.click();
    this.refreshGhost();
  }

  private refreshGhost(): void {
    this.ghostTarget.copy(this.ghostQuat());
    if (this.ghost && !this.overCancel) {
      const at = this.ghostXZ ?? { x: 0, z: 0 };
      this.placeGhost(at.x, at.z);
    }
  }

  get full(): boolean {
    return this.placed.length >= CONFIG.maxFoods;
  }

  undo(): void {
    const p = this.placed.pop();
    if (!p) return;
    this.removePlaced(p);
    this.wakeAll();
    sfx.undo();
    this.onChange?.();
  }

  reset(): void {
    if (this.placed.length === 0) return;
    this.clearFoods();
    sfx.whoosh();
    this.onChange?.();
  }

  /** 指定位置に食材を落とす（開発用・自動テスト用にも使う） */
  dropAt(def: FoodDef, x: number, z: number, yawStep = 0, tilted = false): boolean {
    const prev = { sel: this.selected, yaw: this.yawStep, tilt: this.tilted };
    this.select(def);
    this.yawStep = yawStep;
    this.tilted = tilted;
    this.ghostTarget.copy(this.ghostQuat());
    this.ghostHiddenUntil = 0;
    this.placeGhost(x, z);
    const ok = this.drop();
    this.yawStep = prev.yaw;
    this.tilted = prev.tilt;
    this.select(prev.sel);
    this.ghostHiddenUntil = 0;
    return ok;
  }

  private ghostQuat(): THREE.Quaternion {
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.yawStep * CONFIG.rotateStep,
    );
    if (this.tilted)
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    return q;
  }

  private surfaceY(x: number, z: number): number {
    const hit = this.world.raycastClosest(
      new CANNON.Vec3(x, 80, z),
      new CANNON.Vec3(x, -2, z),
      { skipBackfaces: true },
      this.rayResult,
    );
    return hit ? this.rayResult.hitPointWorld.y : 0;
  }

  private placeGhost(x: number, z: number): void {
    const g = this.ghost;
    if (!g) return;
    const shown = g.quaternion.clone();
    g.position.set(0, 0, 0);
    g.quaternion.copy(this.ghostTarget);
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g);
    g.quaternion.copy(shown);
    const hx = Math.max(-bb.min.x, bb.max.x) * 0.8;
    const hz = Math.max(-bb.min.z, bb.max.z) * 0.8;
    // 食材の下の面を 5×5 点で調べ、いちばん高いところに最初に当たるとみなす
    let top = 0;
    let center = 0;
    for (const sx of [-1, -0.5, 0, 0.5, 1]) {
      for (const sz of [-1, -0.5, 0, 0.5, 1]) {
        const y = this.surfaceY(x + sx * hx, z + sz * hz);
        top = Math.max(top, y);
        if (sx === 0 && sz === 0) center = y;
      }
    }
    this.landingY = top - bb.min.y;
    this.ghostBaseY = this.landingY + CONFIG.dropClearance + 2.6;
    if (this.landing) {
      this.landing.position.set(x, this.landingY, z);
      this.landing.quaternion.copy(this.ghostTarget);
    }
    g.position.set(x, this.ghostBaseY, z);
    const show = this.time >= this.ghostHiddenUntil;
    g.visible = show;
    this.ghostXZ = { x, z };
    this.marker.position.set(x, center + 0.08, z);
    this.marker.scale.setScalar(Math.max(Math.max(hx, hz) / 0.8, 0.9));
    this.marker.visible = show;
  }

  private drop(): boolean {
    const g = this.ghost;
    const def = this.selected;
    if (!g || !def || !g.visible || this.overCancel) return false;
    if (this.mode !== 'play' && this.mode !== 'title') return false;
    if (this.full) return false;
    const body = makeBody(def, this.foodMat);
    body.position.set(g.position.x, this.ghostBaseY, g.position.z);
    const q = this.ghostTarget;
    body.quaternion.set(q.x, q.y, q.z, q.w);
    g.quaternion.copy(q);
    body.velocity.set(0, -6, 0);
    this.world.addBody(body);
    const p: Placed = {
      def,
      obj: g,
      body,
      lastSound: -1,
      lastRoll: 0,
      scale: 1,
      bodyScale: 1,
      still: 0,
    };
    body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v > 1.2 && this.time - p.lastSound > 0.09) {
        p.lastSound = this.time;
        if (this.mode !== 'title') sfx.pop(def.pitch, Math.min(1, v / 14));
      }
    });
    this.placed.push(p);
    // 次のゴースト
    // 次のゴースト：落ちた食材が収まるまで少し隠す
    this.ghost = def.build();
    this.ghost.visible = false;
    this.ghost.quaternion.copy(this.ghostTarget);
    this.stage.scene.add(this.ghost);
    this.marker.visible = false;
    this.ghostHiddenUntil = this.time + 0.45;
    this.onChange?.();
    return true;
  }

  private removePlaced(p: Placed): void {
    if (this.pressed === p) this.endPress();
    this.world.removeBody(p.body);
    p.obj.removeFromParent();
  }

  private clearFoods(): void {
    for (const p of this.placed) this.removePlaced(p);
    this.placed = [];
  }

  private wakeAll(): void {
    for (const p of this.placed) p.body.wakeUp();
  }

  // ---------- 入力 ----------

  private bindPointer(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'play' || this.drag) return;
      c.setPointerCapture(e.pointerId);
      if (e.button === 2) return;
      this.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        kind: this.selected ? 'place' : this.pushMode ? 'push' : 'cam',
      };
      if (this.pushMode) this.startPress(e);
      this.overCancel = false;
      this.dragMoved = false;
      if (this.selected) this.pointerToGhost(e);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.mode !== 'play') return;
      if (this.drag && this.drag.id === e.pointerId) {
        if (this.drag.kind === 'push') {
          this.movePress(e);
        } else if (this.drag.kind === 'cam') {
          const dx = e.clientX - this.drag.x;
          const dy = e.clientY - this.drag.y;
          this.camGoal.yaw = THREE.MathUtils.clamp(this.camGoal.yaw - dx * 0.006, -0.7, 0.7);
          this.camGoal.pitch = THREE.MathUtils.clamp(this.camGoal.pitch + dy * 0.005, 0.5, 1.4);
          this.drag.x = e.clientX;
          this.drag.y = e.clientY;
        } else {
          if (
            !this.dragMoved &&
            Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 10
          ) {
            this.dragMoved = true;
          }
          const r = this.cancelRect?.();
          this.overCancel =
            !!r &&
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom;
          if (this.overCancel) {
            if (this.ghost) this.ghost.visible = false;
            this.marker.visible = false;
          } else {
            this.pointerToGhost(e);
          }
          if (this.dragMoved) this.onPlaceDrag?.(this.overCancel ? 'cancel' : 'drag');
        }
      } else if (!this.drag && e.pointerType === 'mouse' && this.selected) {
        this.pointerToGhost(e);
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const kind = this.drag.kind;
      this.drag = null;
      if (kind === 'push') this.endPress();
      if (kind === 'place') {
        if (this.overCancel || e.type !== 'pointerup') {
          // 取り下げ：元の位置に浮かべ直す
          this.overCancel = false;
          if (e.type === 'pointerup') sfx.undo();
          this.refreshGhost();
        } else {
          this.drop();
        }
        this.onPlaceDrag?.('none');
      }
      this.overCancel = false;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.mode === 'play' && this.selected) this.rotate();
    });
  }

  /** 画面上の点の先にある物体表面 */
  private pointerHit(e: PointerEvent): { x: number; y: number; z: number } | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.stage.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;
    const hit = this.world.raycastClosest(
      new CANNON.Vec3(o.x, o.y, o.z),
      new CANNON.Vec3(o.x + d.x * 300, o.y + d.y * 300, o.z + d.z * 300),
      { skipBackfaces: true },
      this.rayResult,
    );
    if (!hit) return null;
    const h = this.rayResult.hitPointWorld;
    return { x: h.x, y: h.y, z: h.z };
  }

  // ---------- 押し込み ----------
  // 指の下の食材を1つだけつかみ、縮めながら指の方へゆっくり沈める。
  // 離すとじわっと元の大きさに戻り、隙間にはまる。

  private startPress(e: PointerEvent): void {
    if (!this.pointerHit(e)) return;
    const body = this.rayResult.body;
    const p = this.placed.find((q) => q.body === body);
    if (!p) return;
    this.pressed = p;
    this.pressTo = { x: p.body.position.x, z: p.body.position.z };
    sfx.squish();
  }

  private movePress(e: PointerEvent): void {
    const p = this.pressed;
    if (!p) return;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.stage.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.body.position.y);
    const v = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (v) this.pressTo = { x: v.x, z: v.z };
  }

  private endPress(): void {
    if (this.pressed) {
      this.calmUntil = this.time + 0.9;
      sfx.squish();
    }
    this.pressed = null;
    this.pressTo = null;
    this.pusher.visible = false;
  }

  private applyPush(dt: number): void {
    const p = this.pressed;
    if (p && this.pressTo) {
      const b = p.body;
      b.wakeUp();
      p.scale = Math.max(0.72, p.scale - dt * 1.6);
      // 指の方へ水平に寄せる（速さに上限）
      let vx = (this.pressTo.x - b.position.x) * 5;
      let vz = (this.pressTo.z - b.position.z) * 5;
      const l = Math.hypot(vx, vz);
      if (l > 5) {
        vx *= 5 / l;
        vz *= 5 / l;
      }
      b.velocity.x += (vx - b.velocity.x) * 0.3;
      b.velocity.z += (vz - b.velocity.z) * 0.3;
      b.velocity.y = Math.min(b.velocity.y, -4);
      b.angularVelocity.scale(0.85, b.angularVelocity);
      const top = new THREE.Box3().setFromObject(p.obj).max.y;
      const pulse = 1 + Math.sin(this.time * 16) * 0.08;
      this.pusher.position.set(b.position.x, top + 0.1, b.position.z);
      this.pusher.scale.set(1.1 * pulse, 1, 1.1 * pulse);
      this.pusher.visible = true;
    }
    const calm = !!p || this.time < this.calmUntil;
    for (const q of this.placed) {
      if (q !== p && q.scale < 1) {
        q.scale = Math.min(1, q.scale + dt * 0.9);
        q.body.wakeUp();
      }
      if (Math.abs(q.scale - q.bodyScale) > 0.02 || (q.scale === 1 && q.bodyScale !== 1)) {
        setBodyScale(q.body, q.def, q.scale);
        q.bodyScale = q.scale;
      }
      if (calm && q !== p) {
        // まわりが吹っ飛ばないように
        const v = q.body.velocity;
        const s = v.length();
        if (s > 4) v.scale(4 / s, v);
        const w = q.body.angularVelocity;
        const ws = w.length();
        if (ws > 6) w.scale(6 / ws, w);
      }
    }
  }

  private pointerToGhost(e: PointerEvent): void {
    if (!this.ghost) return;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.stage.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;
    const hit = this.world.raycastClosest(
      new CANNON.Vec3(o.x, o.y, o.z),
      new CANNON.Vec3(o.x + d.x * 300, o.y + d.y * 300, o.z + d.z * 300),
      { skipBackfaces: true },
      this.rayResult,
    );
    if (!hit) return;
    let x = this.rayResult.hitPointWorld.x;
    let z = this.rayResult.hitPointWorld.z;
    const lim = this.bento.radius + 3;
    const l = Math.hypot(x, z);
    if (l > lim) {
      x *= lim / l;
      z *= lim / l;
    }
    this.placeGhost(x, z);
  }

  // ---------- 採点用 ----------

  evaluate(): ScoreInput {
    const b = this.bento;
    const items = this.placed.map((p) => {
      const c = p.body.position;
      const bb = new THREE.Box3().setFromObject(p.obj);
      const inside = b.contains(c.x, c.z, 0.3) && c.y > b.floorTop - 0.3;
      const state: ItemState = !inside
        ? 'out'
        : bb.max.y > b.rimY + CONFIG.overflowMargin
          ? 'over'
          : 'in';
      return { def: p.def, state };
    });
    const bodies = new Map(this.placed.map((p) => [p.body, p]));
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of b.inner) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const depth = b.rimY - b.floorTop;
    let sum = 0;
    let n = 0;
    const st = CONFIG.fillStep;
    for (let x = minX + st / 2; x < maxX; x += st) {
      for (let z = minZ + st / 2; z < maxZ; z += st) {
        if (!b.contains(x, z, -0.3)) continue;
        const hit = this.world.raycastClosest(
          new CANNON.Vec3(x, b.rimY + 40, z),
          new CANNON.Vec3(x, b.floorTop - 0.2, z),
          { skipBackfaces: true },
          this.rayResult,
        );
        if (hit && b.dividerBodies.has(this.rayResult.body!)) continue;
        n++;
        if (hit && bodies.has(this.rayResult.body!)) {
          // 箱の深さの 55% まで埋まっていれば「ぎっしり」とみなす
          sum += THREE.MathUtils.clamp(
            (this.rayResult.hitPointWorld.y - b.floorTop) / (depth * 0.55),
            0,
            1,
          );
        }
      }
    }
    return { items, fill: n ? sum / n : 0 };
  }

  // ---------- カメラ ----------

  private fitDistance(aspect: number, availFrac: number, pitch: number): number {
    const cam = this.stage.camera;
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const R = this.bento.radius + 1.0;
    const halfH = R * Math.sin(pitch) + this.bento.rimY * Math.cos(pitch) * 0.6;
    return Math.max(R / (tv * aspect), halfH / (tv * availFrac)) + R * Math.cos(pitch) * 0.4;
  }

  updateCamGoal(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const avail = Math.max(0.3, (h - this.insets.top - this.insets.bottom) / h);
    const k = this.mode === 'title' ? 1.12 : 1.0;
    this.camGoal.dist = this.fitDistance(w / h, avail, this.camGoal.pitch) * k;
  }

  private applyCamera(c: Cam, aspect: number, offsetY: number, fullW: number, fullH: number) {
    const cam = this.stage.camera;
    const ty = this.bento.rimY * 0.35;
    cam.position.set(
      Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist,
      ty + Math.sin(c.pitch) * c.dist,
      Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist,
    );
    cam.lookAt(0, ty, 0);
    cam.aspect = aspect;
    if (offsetY !== 0) cam.setViewOffset(fullW, fullH, 0, offsetY, fullW, fullH);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.stage.renderer.setSize(w, h, false);
    this.updateCamGoal();
  }

  /** 斜め上からの記念写真 */
  photo(w = CONFIG.photoSize.w, h = CONFIG.photoSize.h): HTMLCanvasElement {
    return this.capture(w, h);
  }

  private capture(w: number, h: number): HTMLCanvasElement {
    const r = this.stage.renderer;
    const prevPR = r.getPixelRatio();
    const size = r.getSize(new THREE.Vector2());
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    const shot: Cam = {
      yaw: SHOT.yaw,
      pitch: SHOT.pitch,
      dist: this.fitDistance(w / h, 0.9, SHOT.pitch) * 0.98,
    };
    this.applyCamera(shot, w / h, 0, w, h);
    r.render(this.stage.scene, this.stage.camera);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(r.domElement, 0, 0, w, h);
    r.setPixelRatio(prevPR);
    r.setSize(size.x, size.y, false);
    return c;
  }

  // ---------- 毎フレーム ----------

  frame(dt: number): void {
    this.time += dt;
    if (this.mode === 'title') this.camGoal.yaw += dt * 0.35;

    if (this.physicsOn) {
      if (this.mode === 'play') this.applyPush(dt);
      this.world.step(CONFIG.fixedStep, dt, CONFIG.maxSubSteps);
    }
    for (const p of this.placed) {
      const b = p.body;
      p.obj.position.set(b.position.x, b.position.y, b.position.z);
      p.obj.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      // 積み重なると目に見えないほどの震えが続いて眠れないので、しばらく静かなら眠らせる
      if (this.physicsOn && b.sleepState === CANNON.Body.AWAKE && p !== this.pressed) {
        const e = b.velocity.lengthSquared() + b.angularVelocity.lengthSquared();
        p.still = e < 1.0 ? p.still + dt : 0;
        if (p.still > 1.5) {
          b.sleep();
          p.still = 0;
        }
      }
      if (p.scale < 1 || p.obj.scale.x !== 1) {
        // 押されている間は少し平たく
        const flat = p === this.pressed ? 0.9 : 1;
        p.obj.scale.set(p.scale, p.scale * flat, p.scale);
      }
      if (
        this.physicsOn &&
        p.def.round &&
        b.sleepState === CANNON.Body.AWAKE &&
        b.angularVelocity.length() > 3 &&
        Math.abs(b.velocity.y) < 0.8 &&
        this.time - p.lastRoll > 0.11
      ) {
        p.lastRoll = this.time;
        sfx.roll(p.def.pitch);
      }
    }

    if (this.ghost && this.mode === 'play' && !this.drag) {
      this.replaceT += dt;
      // 下の食材が動いても浮かぶ高さが合うように、ときどき置き直す
      if (this.replaceT > 0.25 || (!this.ghost.visible && this.time >= this.ghostHiddenUntil)) {
        this.replaceT = 0;
        const at = this.ghostXZ ?? { x: 0, z: 0 };
        this.placeGhost(at.x, at.z);
      }
    }
    if (this.ghost?.visible) {
      this.ghost.quaternion.slerp(this.ghostTarget, 1 - Math.exp(-dt * 14));
      this.ghost.position.y = this.ghostBaseY + Math.sin(this.time * 5) * 0.15;
      const m = this.marker.material as THREE.MeshBasicMaterial;
      m.opacity = 0.6 + Math.sin(this.time * 6) * 0.25;
    }
    // 着地予測の影と点線
    const guideOn = !!this.ghost?.visible && this.marker.visible && this.mode === 'play';
    if (this.landing) this.landing.visible = guideOn;
    this.guide.visible = guideOn;
    if (guideOn && this.ghost) {
      const from = this.ghostBaseY - 0.6;
      const to = this.landingY + 0.6;
      const n = this.guide.children.length;
      this.landingMat.opacity = 0.3 + Math.sin(this.time * 6) * 0.08;
      this.guide.children.forEach((d, i) => {
        const k = (i + ((this.time * 2) % 1)) / n;
        d.position.set(this.ghost!.position.x, from + (to - from) * k, this.ghost!.position.z);
        d.visible = from > to;
      });
    }

    const k = 1 - Math.exp(-dt * 7);
    this.cam.yaw += (this.camGoal.yaw - this.cam.yaw) * k;
    this.cam.pitch += (this.camGoal.pitch - this.cam.pitch) * k;
    this.cam.dist += (this.camGoal.dist - this.cam.dist) * k;

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.applyCamera(this.cam, w / h, (this.insets.bottom - this.insets.top) / 2, w, h);
    this.stage.renderer.render(this.stage.scene, this.stage.camera);

    if (this.mode === 'shoot') {
      this.shootT += dt;
      this.animateLid(this.shootT);
      if (this.shootT > 2.3) {
        this.mode = 'result';
        this.lid?.removeFromParent();
        this.lid = null;
        this.onBeforeCapture?.();
        const photo = this.capture(CONFIG.photoSize.w, CONFIG.photoSize.h);
        this.onShot?.(photo);
      }
    }
  }

  /** フタが降りてきて閉まり、また開いて去っていく */
  private animateLid(t: number): void {
    const lid = this.lid;
    if (!lid) return;
    const DOWN = 0.55;
    const HOLD = 1.45;
    const UP = 2.05;
    if (t < DOWN) {
      const k = t / DOWN;
      lid.position.y = this.lidRest + 18 * (1 - k * k);
      lid.rotation.set(0, 0, 0);
    } else if (t < HOLD) {
      if (!this.lidShut) {
        this.lidShut = true;
        sfx.lid(this.lidFloat);
        this.onLid?.(this.lidFloat);
      }
      const u = t - DOWN;
      const bounce = Math.exp(-u * 9) * Math.abs(Math.sin(u * 22)) * 0.35;
      lid.position.y = this.lidRest + bounce;
      if (this.lidFloat) {
        // 浮いたフタがぐらぐら
        const w = Math.exp(-u * 1.5);
        lid.rotation.z = Math.sin(u * 13) * 0.07 * w + 0.04;
        lid.rotation.x = Math.cos(u * 11) * 0.05 * w;
      }
    } else {
      const k = Math.min(1, (t - HOLD) / (UP - HOLD));
      lid.position.y = this.lidRest + 22 * k * k;
      lid.position.z = -10 * k * k;
      lid.rotation.x = -0.6 * k;
      if (t > UP) lid.visible = false;
    }
  }

  /** 開発用：カメラを即座に目標へ */
  snapCamera(): void {
    Object.assign(this.cam, this.camGoal);
  }
}

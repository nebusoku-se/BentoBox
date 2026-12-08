import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from './config';
import { createStage, type Stage } from './scene';
import { BOXES, buildBento, buildLid, disposeBento, type Bento } from './boxes';
import { FOOD_BY_ID, makeBody, setBodyScale, type FoodDef, type Scale3 } from './foods';
import * as sfx from './audio';
import type { ScoreInput } from './scoring';
import { measureBento } from './measure';
import { animateLid, LID_TOTAL, type LidAnim } from './lid';

export type Mode = 'title' | 'play' | 'shoot' | 'result';

interface Placed {
  def: FoodDef;
  obj: THREE.Object3D;
  body: CANNON.Body;
  lastSound: number;
  lastRoll: number;
  /** 見た目と当たり判定の大きさ（押し込むと縮み、離すと戻る） */
  scale: number;
  /** ごはんを箱に合わせて広げた倍率（ボディの座標軸ごと） */
  fit: Scale3;
  fitAnim: { from: Scale3; to: Scale3; p0: CANNON.Vec3; p1: CANNON.Vec3; t: number } | null;
  fitted: boolean;
  /** 当たり判定を今どの倍率で作ってあるか */
  bodyScale: Scale3;
  /** ほぼ静止している時間（細かい震えが続く食材を眠らせるため） */
  still: number;
}

interface Cam {
  yaw: number;
  pitch: number;
  dist: number;
}

/** 対応端末で軽く震わせる */
function buzz(ms: number): void {
  navigator.vibrate?.(ms);
}

/** 箱に合わせて広がるごはん */
const FIT_IDS = new Set(['rice', 'rice_s', 'rice_round', 'rice_oval']);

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
  /** 視点を回すドラッグが始まった／終わった */
  onCamDrag: ((active: boolean) => void) | null = null;
  private lidAnim: LidAnim | null = null;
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
  /** 押したまま動かした距離（一定ごとに「むにっ」と鳴らす） */
  private pressTravel = 0;
  private pressLast: { x: number; z: number } | null = null;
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
  /** ぎゅっで押している食材だけ滑りやすくする（強く押しつけても横に動かせるように） */
  private slipMat = new CANNON.Material('slip');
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
    for (const m of [this.foodMat, this.boxMat]) {
      this.world.addContactMaterial(
        new CANNON.ContactMaterial(this.slipMat, m, { friction: 0.04, restitution: 0 }),
      );
    }
    this.world.addEventListener('preStep', () => this.drivePress());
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
    const { minX, maxX, minZ, maxZ } = this.bento.bounds;
    const hx = Math.max(-minX, maxX);
    const hz = Math.max(-minZ, maxZ);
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
    const float = top > this.bento.rimY + CONFIG.overflowMargin;
    const rest = float ? top - 0.15 : this.bento.rimY;
    const obj = buildLid(this.bento.def);
    obj.position.y = rest + 18;
    this.stage.scene.add(obj);
    this.lidAnim = { obj, rest, float, shut: false };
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
    this.endPress();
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
      fit: { x: 1, y: 1, z: 1 },
      fitAnim: null,
      fitted: false,
      bodyScale: { x: 1, y: 1, z: 1 },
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
      // 箱の外（フチから少し離れた所）を触ったら、食材を持っていても視点を回す
      let kind: 'place' | 'push' | 'cam' = 'cam';
      if (this.selected) kind = this.inCameraZone(e) ? 'cam' : 'place';
      else if (this.pushMode) kind = this.startPress(e) ? 'push' : 'cam';
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, kind };
      this.overCancel = false;
      this.dragMoved = false;
      if (kind === 'cam') this.onCamDrag?.(true);
      if (kind === 'place') this.pointerToGhost(e);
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
        if (!this.inCameraZone(e)) this.pointerToGhost(e);
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const kind = this.drag.kind;
      this.drag = null;
      if (kind === 'cam') this.onCamDrag?.(false);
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
  /** 画面上の点から 3D 空間への光線 */
  private pointerRay(e: PointerEvent): THREE.Ray {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.stage.camera);
    return this.raycaster.ray;
  }

  /** 光線を物理世界に当てる（当たった物と位置は this.rayResult に入る） */
  private castRay(ray: THREE.Ray): boolean {
    const o = ray.origin;
    const d = ray.direction;
    return this.world.raycastClosest(
      new CANNON.Vec3(o.x, o.y, o.z),
      new CANNON.Vec3(o.x + d.x * 300, o.y + d.y * 300, o.z + d.z * 300),
      { skipBackfaces: true },
      this.rayResult,
    );
  }

  /** 画面上の点の先にある物体表面 */
  private pointerHit(e: PointerEvent): { x: number; y: number; z: number } | null {
    if (!this.castRay(this.pointerRay(e))) return null;
    const h = this.rayResult.hitPointWorld;
    return { x: h.x, y: h.y, z: h.z };
  }

  // ---------- 押し込み ----------
  // 指の下の食材を1つだけつかみ、縮めながら指の方へゆっくり沈める。
  // 離すとじわっと元の大きさに戻り、隙間にはまる。

  private startPress(e: PointerEvent): boolean {
    if (!this.pointerHit(e)) return false;
    const body = this.rayResult.body;
    const p = this.placed.find((q) => q.body === body);
    if (!p) return false;
    this.pressed = p;
    p.body.material = this.slipMat;
    // 滑りやすくして押しつけると回り出して止まらないので、押している間は回転を止める
    p.body.fixedRotation = true;
    p.body.angularVelocity.setZero();
    p.body.updateMassProperties();
    this.pressTo = { x: p.body.position.x, z: p.body.position.z };
    this.pressTravel = 0;
    this.pressLast = { ...this.pressTo };
    sfx.squish();
    buzz(15);
    return true;
  }

  /** 指の先が箱の外（フチから少し離れた所）か */
  private inCameraZone(e: PointerEvent): boolean {
    const h = this.pointerHit(e);
    if (!h) return true;
    return !this.bento.contains(h.x, h.z, this.bento.def.wall + 1.2);
  }

  private movePress(e: PointerEvent): void {
    const p = this.pressed;
    if (!p) return;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -p.body.position.y);
    const v = this.pointerRay(e).intersectPlane(plane, new THREE.Vector3());
    if (v) this.pressTo = { x: v.x, z: v.z };
  }

  private endPress(): void {
    if (this.pressed) {
      const b = this.pressed.body;
      b.material = this.foodMat;
      b.fixedRotation = false;
      b.angularVelocity.setZero();
      b.updateMassProperties();
      this.pressed.fitted = false;
      this.calmUntil = this.time + 0.9;
      sfx.squish();
    }
    this.pressed = null;
    this.pressTo = null;
    this.pusher.visible = false;
  }

  /**
   * 押している食材を指の方へ動かし、下へ押しつける。
   * 物理の細かい 1 ステップごとに呼ぶ（1 コマに 1 回だと、残りのステップで摩擦に止められる）
   */
  private drivePress(): void {
    const p = this.pressed;
    if (!p || !this.pressTo || this.mode !== 'play') return;
    const b = p.body;
    // 指が箱の外へ出ても、引っぱるのは箱の内側まで（壁を突き抜けないように）
    let tx = this.pressTo.x;
    let tz = this.pressTo.z;
    for (let i = 0; i < 12 && !this.bento.contains(tx, tz, -1); i++) {
      tx *= 0.9;
      tz *= 0.9;
    }
    const MAX = 10;
    let vx = (tx - b.position.x) * 9;
    let vz = (tz - b.position.z) * 9;
    const l = Math.hypot(vx, vz);
    if (l > MAX) {
      vx *= MAX / l;
      vz *= MAX / l;
    }
    b.velocity.x += (vx - b.velocity.x) * 0.5;
    b.velocity.z += (vz - b.velocity.z) * 0.5;
    // 下への押しつけは「力」で（速度を上書きすると床を突き抜ける）
    b.applyForce(new CANNON.Vec3(0, -b.mass * 220, 0), b.position);
    b.angularVelocity.setZero();
  }

  private applyPush(dt: number): void {
    const p = this.pressed;
    if (p && this.pressTo) {
      const b = p.body;
      b.wakeUp();
      p.scale = Math.max(0.7, p.scale - dt * 1.8);
      // 動かした距離に応じて「むにっ」と鳴らし、少し震わせる
      if (this.pressLast) {
        this.pressTravel += Math.hypot(
          b.position.x - this.pressLast.x,
          b.position.z - this.pressLast.z,
        );
      }
      this.pressLast = { x: b.position.x, z: b.position.z };
      if (this.pressTravel > 1.3) {
        this.pressTravel = 0;
        sfx.squish();
        buzz(8);
      }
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
      const eff = { x: q.scale * q.fit.x, y: q.scale * q.fit.y, z: q.scale * q.fit.z };
      const bs = q.bodyScale;
      const diff = Math.max(Math.abs(eff.x - bs.x), Math.abs(eff.y - bs.y), Math.abs(eff.z - bs.z));
      const settled = q.scale === 1 && !q.fitAnim && diff > 1e-6;
      if (diff > 0.015 || settled) {
        setBodyScale(q.body, q.def, eff);
        q.bodyScale = eff;
      }
      if (calm && q !== p) {
        // まわりが吹っ飛ばないように
        const v = q.body.velocity;
        const s = v.length();
        if (s > 4) v.scale(4 / s, v);
        const w = q.body.angularVelocity;
        const ws = w.length();
        if (ws > 3) w.scale(3 / ws, w);
      }
    }
  }

  private pointerToGhost(e: PointerEvent): void {
    if (!this.ghost) return;
    if (!this.castRay(this.pointerRay(e))) return;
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
    return measureBento(this.world, this.bento, this.placed);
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
      this.updateRiceFit(p, dt);
      const f = p.fit;
      if (p.scale < 1 || f.x !== 1 || f.z !== 1 || p.obj.scale.x !== 1) {
        // 押されている間は少し平たく
        let flat = 1;
        let wide = 1;
        if (p === this.pressed) {
          const w = Math.sin(this.time * 18) * 0.035;
          flat = 0.84 + w;
          wide = 1.06 - w * 0.5;
        }
        p.obj.scale.set(p.scale * wide * f.x, p.scale * flat * f.y, p.scale * wide * f.z);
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
    // 霧はカメラから一定以上離れた所だけ（タイトルでカメラが遠いと箱まで霞んでいた）
    const fog = this.stage.scene.fog;
    if (fog instanceof THREE.Fog) {
      fog.near = this.cam.dist + 30;
      fog.far = this.cam.dist + 140;
    }

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.applyCamera(this.cam, w / h, (this.insets.bottom - this.insets.top) / 2, w, h);
    this.stage.renderer.render(this.stage.scene, this.stage.camera);

    if (this.mode === 'shoot') {
      this.shootT += dt;
      if (this.lidAnim) {
        animateLid(this.lidAnim, this.shootT, (floating) => {
          sfx.lid(floating);
          this.onLid?.(floating);
        });
      }
      if (this.shootT > LID_TOTAL) {
        this.mode = 'result';
        this.lidAnim?.obj.removeFromParent();
        this.lidAnim = null;
        const photo = this.capture(CONFIG.photoSize.w, CONFIG.photoSize.h);
        this.onShot?.(photo);
      }
    }
  }

  // ---------- ごはんを箱に合わせて広げる ----------

  /** 落ち着いたごはんを、まわりのすき間に合わせて少し広げる（アニメーション付き） */
  private updateRiceFit(p: Placed, dt: number): void {
    const b = p.body;
    if (p.fitAnim) {
      const a = p.fitAnim;
      a.t = Math.min(1, a.t + dt / 0.35);
      const k = 1 - Math.pow(1 - a.t, 3);
      p.fit = {
        x: a.from.x + (a.to.x - a.from.x) * k,
        y: a.from.y + (a.to.y - a.from.y) * k,
        z: a.from.z + (a.to.z - a.from.z) * k,
      };
      b.position.set(
        a.p0.x + (a.p1.x - a.p0.x) * k,
        a.p0.y + (a.p1.y - a.p0.y) * k,
        a.p0.z + (a.p1.z - a.p0.z) * k,
      );
      if (a.t >= 1) {
        p.fitAnim = null;
        b.wakeUp();
      }
      return;
    }
    if (
      p.fitted ||
      !FIT_IDS.has(p.def.id) ||
      !this.physicsOn ||
      this.mode !== 'play' ||
      p === this.pressed
    )
      return;
    const resting = b.sleepState === CANNON.Body.SLEEPING || p.still > 0.6;
    if (!resting) return;
    p.fitted = true;
    const r = this.computeFit(p);
    if (!r) return;
    p.fitAnim = { from: { ...p.fit }, to: r.fit, p0: b.position.clone(), p1: r.pos, t: 0 };
    sfx.squish();
  }

  /** 壁やまわりの食材までの距離を測って、広げる倍率と、ずらす位置を決める */
  private computeFit(p: Placed): { fit: Scale3; pos: CANNON.Vec3 } | null {
    const b = p.body;
    const q = b.quaternion;
    const up = q.vmult(new CANNON.Vec3(0, 1, 0));
    if (up.y < 0.95) return null; // 立てたり倒したりしているときは広げない
    const c = b.position;
    if (!this.bento.contains(c.x, c.z, 0)) return null;
    const flat = (v: CANNON.Vec3) => {
      v.y = 0;
      v.normalize();
      return v;
    };
    const ax = flat(q.vmult(new CANNON.Vec3(1, 0, 0)));
    const az = flat(q.vmult(new CANNON.Vec3(0, 0, 1)));

    const s0 = p.def.shapes()[0];
    let hx: number;
    let hz: number;
    let hy: number;
    let round = false;
    if (s0.kind === 'box') [hx, hy, hz] = s0.half;
    else if (s0.kind === 'cyl') {
      hx = hz = s0.rt;
      hy = s0.h / 2;
      round = true;
    } else if (s0.kind === 'prism') {
      hx = Math.max(...s0.pts.map(([x]) => Math.abs(x)));
      hz = Math.max(...s0.pts.map(([, y]) => Math.abs(y)));
      hy = s0.depth / 2;
      round = true;
    } else return null;
    const cur = p.fit;
    const MAXF = 1.3;
    const GAP = 0.15;

    // 中心から dir 方向に、高さと横位置を変えて何本か測り、いちばん近い障害物までの距離
    const dist = (dir: CANNON.Vec3, side: CANNON.Vec3, sideHalf: number) => {
      let d = 30;
      for (const lat of [-0.7, 0, 0.7]) {
        for (const h of [-0.4, 0.3]) {
          const from = new CANNON.Vec3(
            c.x + side.x * lat * sideHalf,
            c.y + h * hy * cur.y,
            c.z + side.z * lat * sideHalf,
          );
          const to = new CANNON.Vec3(from.x + dir.x * 30, from.y, from.z + dir.z * 30);
          if (this.world.raycastClosest(from, to, { skipBackfaces: true }, this.rayResult)) {
            d = Math.min(d, this.rayResult.distance);
          }
        }
      }
      return d;
    };

    if (round) {
      // 丸・小判：形を保ったまま一様に広げる
      let f = MAXF;
      for (let i = 0; i < 8; i++) {
        const t = (i / 8) * Math.PI * 2;
        const dir = new CANNON.Vec3(
          ax.x * Math.cos(t) + az.x * Math.sin(t),
          0,
          ax.z * Math.cos(t) + az.z * Math.sin(t),
        );
        const r = 1 / Math.sqrt((Math.cos(t) / hx) ** 2 + (Math.sin(t) / hz) ** 2);
        let d = 30;
        for (const h of [-0.4, 0.3]) {
          const from = new CANNON.Vec3(c.x, c.y + h * hy * cur.y, c.z);
          const to = new CANNON.Vec3(from.x + dir.x * 30, from.y, from.z + dir.z * 30);
          if (this.world.raycastClosest(from, to, { skipBackfaces: true }, this.rayResult)) {
            d = Math.min(d, this.rayResult.distance);
          }
        }
        f = Math.min(f, (d - GAP) / r);
      }
      f = Math.max(f, cur.x);
      if (f < cur.x * 1.03) return null;
      return { fit: { x: f, y: cur.y, z: f }, pos: c.clone() };
    }

    // 四角いごはん：縦横それぞれ、両側のすき間を埋めるように広げ、必要なら広い方へずらす
    const axis = (
      dir: CANNON.Vec3,
      side: CANNON.Vec3,
      half: number,
      sideHalf: number,
      now: number,
    ) => {
      const dP = dist(dir, side, sideHalf);
      const dN = dist(new CANNON.Vec3(-dir.x, 0, -dir.z), side, sideHalf);
      let nh = Math.min((dP + dN) / 2 - GAP, half * MAXF);
      nh = Math.max(nh, half * now);
      let shift = 0;
      if (dP - GAP < nh) shift = -(nh - (dP - GAP));
      else if (dN - GAP < nh) shift = nh - (dN - GAP);
      return { f: nh / half, shift };
    };
    const X = axis(ax, az, hx, hz * cur.z, cur.x);
    const Z = axis(az, ax, hz, hx * cur.x, cur.z);
    if (X.f < cur.x * 1.03 && Z.f < cur.z * 1.03) return null;
    const pos = new CANNON.Vec3(
      c.x + ax.x * X.shift + az.x * Z.shift,
      c.y,
      c.z + ax.z * X.shift + az.z * Z.shift,
    );
    return { fit: { x: X.f, y: cur.y, z: Z.f }, pos };
  }

  /** 開発用：カメラを即座に目標へ */
  snapCamera(): void {
    Object.assign(this.cam, this.camGoal);
  }
}

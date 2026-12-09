import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from './config';
import { createStage, type Stage } from './scene';
import { BOXES, buildBento, buildLid, disposeBento, type Bento } from './boxes';
import {
  FOOD_BY_ID,
  makeBody,
  polyArea,
  polyCentroid,
  riceSlabBody,
  riceSlabGeometry,
  riceSlabMat,
  setBodyScale,
  type FoodDef,
  type P2,
} from './foods';
import { riceFootprint, type RiceSize } from './rice';
import * as sfx from './audio';
import type { ScoreInput } from './scoring';
import { measureBento } from './measure';
import { animateLid, LID_TOTAL, type LidAnim } from './lid';
import { Fx } from './fx';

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

/** 対応端末で軽く震わせる */
function buzz(ms: number): void {
  navigator.vibrate?.(ms);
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
  /** 視点を回すドラッグが始まった／終わった */
  onCamDrag: ((active: boolean) => void) | null = null;
  private lidAnim: LidAnim | null = null;
  /** ここで指を離すと置くのをやめる領域（画面座標） */
  cancelRect: (() => DOMRect | null) | null = null;
  /** 配置・押し込みドラッグの状態が変わったとき */
  onPlaceDrag: ((state: 'none' | 'drag' | 'push' | 'cancel') => void) | null = null;
  /** 押し込みから取り除いたとき */
  onRemove: (() => void) | null = null;

  private ghost: THREE.Object3D | null = null;
  private ghostBaseY = 0;
  private ghostXZ: { x: number; z: number } | null = null;
  /** 横回転（縦軸まわり）と縦回転（横軸まわり）の段数。1 段 = 45° */
  private yawStep = 0;
  private pitchStep = 0;

  /** 敷き詰めるごはんの大きさ（cm） */
  riceSize: RiceSize = { x: 8, y: 2.5, z: 6 };
  /** ごはんを置く予定の形（重心を原点にした底面）と位置 */
  private ricePreview: {
    poly: P2[];
    cx: number;
    cz: number;
    baseY: number;
    h: number;
    key: string;
  } | null = null;
  private riceGhostMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.6,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  /** 敷いた直後に「ぽふっ」と膨らむ演出 */
  private riceAppear: { obj: THREE.Object3D; t: number }[] = [];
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
    color: '#e8915a',
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  private guideDotMat = new THREE.MeshBasicMaterial({ color: '#e8915a' });
  private fx = new Fx();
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
    for (let i = 0; i < 8; i++) this.guide.add(new THREE.Mesh(dotGeo, this.guideDotMat));
    this.guide.visible = false;
    this.stage.scene.add(this.guide);
    this.stage.scene.add(this.fx.group);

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
      if (id === 'rice') {
        const prev = this.riceSize;
        this.riceSize = { x: hx * 0.95, y: 2.5, z: hz * 2 };
        this.dropAt(def, -hx * 0.5, 0);
        this.riceSize = prev;
        continue;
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
    if (this.mode !== 'play') return false;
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
    this.ricePreview = null;
    if (!def) return;
    if (def.id === 'rice') {
      this.ghost = new THREE.Group();
      this.ghost.visible = false;
      this.stage.scene.add(this.ghost);
      const at = this.ghostXZ ?? { x: 0, z: 0 };
      this.placeGhost(at.x, at.z);
      return;
    }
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

  /** 横回転の角度（度） */
  get rotationDeg(): number {
    return Math.round((this.yawStep * CONFIG.rotateStep * 180) / Math.PI);
  }

  /** 縦回転の角度（度） */
  get pitchDeg(): number {
    return Math.round((this.pitchStep * CONFIG.rotateStep * 180) / Math.PI);
  }

  /** 横回転：縦軸まわりに 45° */
  rotate(): void {
    this.yawStep = (this.yawStep + 1) % 8;
    sfx.click();
    this.refreshGhost();
  }

  /** 縦回転：横軸まわりに 45° */
  rotateVertical(): void {
    this.pitchStep = (this.pitchStep + 1) % 8;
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
  dropAt(def: FoodDef, x: number, z: number, yawStep = 0, pitchStep = 0): boolean {
    const prev = { sel: this.selected, yaw: this.yawStep, pitch: this.pitchStep };
    this.select(def);
    this.yawStep = yawStep;
    this.pitchStep = pitchStep;
    this.ghostTarget.copy(this.ghostQuat());
    this.ghostHiddenUntil = 0;
    this.placeGhost(x, z);
    const ok = this.drop();
    this.yawStep = prev.yaw;
    this.pitchStep = prev.pitch;
    this.select(prev.sel);
    this.ghostHiddenUntil = 0;
    return ok;
  }

  private ghostQuat(): THREE.Quaternion {
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      this.yawStep * CONFIG.rotateStep,
    );
    if (this.pitchStep) {
      q.multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          this.pitchStep * CONFIG.rotateStep,
        ),
      );
    }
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
    if (this.isRiceSel) {
      this.placeRiceGhost(x, z);
      return;
    }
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
    // 少し高めに浮かべて、着地の影と点線を見やすくする
    this.ghostBaseY = this.landingY + CONFIG.dropClearance + 4;
    // 着地予測の色：フチの高さに収まるなら緑、はみ出しそうなら赤
    const willOverflow = this.landingY + bb.max.y > this.bento.rimY + CONFIG.overflowMargin;
    const guideColor = willOverflow ? '#e5533d' : '#3fa34d';
    this.landingMat.color.set(guideColor);
    this.guideDotMat.color.set(guideColor);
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
    if (def.id === 'rice') return this.dropRice(def);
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
        if (this.mode !== 'title') {
          const str = Math.min(1, v / 14);
          sfx.pop(def.pitch, str);
          if (v > 3.2) this.fx.pop(body.position.x, body.position.y, body.position.z, str);
        }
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
          const r = this.cancelRect?.();
          this.overCancel =
            !!r &&
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom;
          this.onPlaceDrag?.(this.overCancel ? 'cancel' : 'push');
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
      if (kind === 'push') {
        const target = this.pressed;
        const remove = this.overCancel && e.type === 'pointerup' && !!target;
        this.endPress(!remove);
        if (remove && target) {
          const idx = this.placed.indexOf(target);
          if (idx >= 0) this.placed.splice(idx, 1);
          this.removePlaced(target);
          this.wakeAll();
          sfx.undo();
          this.onRemove?.();
          this.onChange?.();
        }
        this.onPlaceDrag?.('none');
      }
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
    if (p.body.mass === 0) return false; // 敷いたごはんは動かさない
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
    this.fx.squish(p.body.position.x, p.body.position.y, p.body.position.z);
    buzz(15);
    this.onPlaceDrag?.('push');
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

  private endPress(playSound = true): void {
    if (this.pressed) {
      const b = this.pressed.body;
      b.material = this.foodMat;
      b.fixedRotation = false;
      b.angularVelocity.setZero();
      b.updateMassProperties();
      this.calmUntil = this.time + 0.9;
      if (playSound) sfx.squish();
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
        this.fx.squish(b.position.x, b.position.y, b.position.z);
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

  /** コンボ成立時のエフェクト */
  burstCombo(): void {
    this.fx.combo(this.bento.rimY);
  }

  /** 視点を正面の初期角度に戻す */
  resetCamera(): void {
    this.camGoal.yaw = 0;
    this.camGoal.pitch = CONFIG.cameraPitch;
    this.updateCamGoal();
  }

  get isCameraMoved(): boolean {
    return (
      Math.abs(this.camGoal.yaw) > 0.08 || Math.abs(this.camGoal.pitch - CONFIG.cameraPitch) > 0.08
    );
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
      if (p.scale < 1 || p.obj.scale.x !== 1) {
        // 押されている間は少し平たく
        let flat = 1;
        let wide = 1;
        if (p === this.pressed) {
          const w = Math.sin(this.time * 18) * 0.035;
          flat = 0.84 + w;
          wide = 1.06 - w * 0.5;
        }
        p.obj.scale.set(p.scale * wide, p.scale * flat, p.scale * wide);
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
    // 敷いたごはんが「ぽふっ」と膨らむ
    for (const a of this.riceAppear) {
      a.t = Math.min(1, a.t + dt / 0.28);
      const k = 1 - Math.pow(1 - a.t, 3);
      a.obj.scale.set(1, 0.35 + 0.65 * k + Math.sin(a.t * Math.PI) * 0.12, 1);
    }
    this.riceAppear = this.riceAppear.filter((a) => a.t < 1);

    if (this.ghost?.visible && !this.isRiceSel) {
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

    this.fx.update(dt);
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

  // ---------- 敷き詰めるごはん ----------

  private get isRiceSel(): boolean {
    return this.selected?.id === 'rice';
  }

  /** ごはんの大きさを変える（横・奥行きは 1cm、高さは 0.5cm 刻み） */
  setRiceSize(size: Partial<RiceSize>): void {
    const b = this.bento.bounds;
    const maxX = Math.ceil(b.maxX - b.minX);
    const maxZ = Math.ceil(b.maxZ - b.minZ);
    const maxY = Math.floor((this.bento.rimY - this.bento.floorTop) * 2) / 2;
    const n = { ...this.riceSize, ...size };
    this.riceSize = {
      x: THREE.MathUtils.clamp(Math.round(n.x), 2, maxX),
      y: THREE.MathUtils.clamp(Math.round(n.y * 2) / 2, 1, maxY),
      z: THREE.MathUtils.clamp(Math.round(n.z), 2, maxZ),
    };
    if (this.isRiceSel) {
      const at = this.ghostXZ ?? { x: 0, z: 0 };
      this.placeGhost(at.x, at.z);
    }
  }

  /** 箱（またはマス）いっぱいの大きさ */
  get riceFullSize(): { x: number; z: number } {
    const b = this.bento.bounds;
    return { x: Math.ceil(b.maxX - b.minX), z: Math.ceil(b.maxZ - b.minZ) };
  }

  /** 底面の下にある、敷いたごはんのいちばん高い所（無ければ箱の底） */
  private riceBase(poly: P2[], cx: number, cz: number): number {
    const riceBodies = new Set(this.placed.filter((p) => p.body.mass === 0).map((p) => p.body));
    let top = this.bento.floorTop;
    const pts: P2[] = [[cx, cz], ...poly.map(([x, z]) => [cx + x * 0.85, cz + z * 0.85] as P2)];
    for (const [x, z] of pts) {
      this.world.raycastAll(
        new CANNON.Vec3(x, 80, z),
        new CANNON.Vec3(x, this.bento.floorTop - 0.1, z),
        { skipBackfaces: true },
        (r) => {
          if (r.body && riceBodies.has(r.body)) top = Math.max(top, r.hitPointWorld.y);
        },
      );
    }
    return top;
  }

  /** 敷く予定のごはんを半透明で見せる */
  private placeRiceGhost(x: number, z: number): void {
    const g = this.ghost;
    if (!g) return;
    this.ghostXZ = { x, z };
    this.marker.visible = false;
    const poly = riceFootprint(this.bento, x, z, this.riceSize);
    if (!poly) {
      g.visible = false;
      this.ricePreview = null;
      return;
    }
    const [cx, cz] = polyCentroid(poly);
    const local = poly.map(([px, pz]) => [px - cx, pz - cz] as P2);
    const h = this.riceSize.y;
    const baseY = this.riceBase(local, cx, cz);
    const key = local.map(([a, b]) => `${a.toFixed(2)},${b.toFixed(2)}`).join(';') + `|${h}`;
    if (!this.ricePreview || this.ricePreview.key !== key) {
      for (const c of [...g.children]) {
        g.remove(c);
        if (c instanceof THREE.Mesh) c.geometry.dispose();
      }
      if (!this.riceGhostMat.map) this.riceGhostMat.map = riceSlabMat().map;
      const m = new THREE.Mesh(riceSlabGeometry(local, h), this.riceGhostMat);
      m.renderOrder = 1;
      g.add(m);
    }
    this.ricePreview = { poly: local, cx, cz, baseY, h, key };
    g.position.set(cx, baseY + h / 2, cz);
    g.quaternion.identity();
    // フチを超える高さになるなら赤みを帯びさせる
    const over = baseY + h > this.bento.rimY + CONFIG.overflowMargin;
    this.riceGhostMat.color.set(over ? '#ffb0a0' : '#ffffff');
    g.visible = this.time >= this.ghostHiddenUntil;
  }

  /** ごはんを敷く（動かない土台になる） */
  private dropRice(def: FoodDef): boolean {
    const pv = this.ricePreview;
    if (!pv) return false;
    // 量（体積）に応じて栄養・色の重みを決める（標準 6 × 2.5 × 4.4cm = 66cm³）
    const k = (Math.abs(polyArea(pv.poly)) * pv.h) / 66;
    const d: FoodDef = { ...def, nutri: { staple: 1.5 * k }, amount: 1.6 * k };
    const pos = { x: pv.cx, y: pv.baseY + pv.h / 2, z: pv.cz };
    const body = riceSlabBody(pv.poly, pv.h, pos, this.foodMat);
    this.world.addBody(body);
    const obj = new THREE.Group();
    const m = new THREE.Mesh(riceSlabGeometry(pv.poly, pv.h), riceSlabMat());
    m.castShadow = m.receiveShadow = true;
    obj.add(m);
    obj.position.set(pos.x, pos.y, pos.z);
    this.stage.scene.add(obj);
    this.placed.push({
      def: d,
      obj,
      body,
      lastSound: -1,
      lastRoll: 0,
      scale: 1,
      bodyScale: 1,
      still: 0,
    });
    // 下に食材があれば押し上げられるので、しばらく暴れないように抑える
    this.wakeAll();
    this.calmUntil = this.time + 1.2;
    this.riceAppear.push({ obj, t: 0 });
    if (this.mode !== 'title') {
      sfx.pop(0.55, 0.6);
      this.fx.pop(pv.cx, pv.baseY + pv.h, pv.cz, 0.5);
    }
    this.ricePreview = null;
    this.ghostHiddenUntil = this.time + 0.3;
    if (this.ghost) this.ghost.visible = false;
    this.onChange?.();
    return true;
  }

  /** 開発用：カメラを即座に目標へ */
  snapCamera(): void {
    Object.assign(this.cam, this.camGoal);
  }
}

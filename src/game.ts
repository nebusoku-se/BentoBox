import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from './config';
import { createStage, type Stage } from './scene';
import { BOXES, buildBento, buildLid, disposeBento, type Bento } from './boxes';
import { FOOD_BY_ID, makeBody, type FoodDef } from './foods';
import { riceFootprint, type RiceRect } from './rice';
import { RiceEditor } from './riceEditor';
import { placedOf, type Placed } from './placed';
import { DecoTool, type DecoPart } from './deco';
import * as sfx from './audio';
import type { ScoreInput } from './scoring';
import { measureBento } from './measure';
import { animateLid, LID_TOTAL, type LidAnim } from './lid';
import { Fx } from './fx';
import { pressUnder, restoreAll } from './press';

/** 戻す・進むの単位 */
/** 置いた食材ひとつの位置と向き */
type Pose = { p: Placed; pos: CANNON.Vec3; quat: CANNON.Quaternion };
/** others：置く・置き直す直前の、ほかの食材の位置（戻すとき、はじかれた食材も元へ戻す） */
type Move = {
  kind: 'move';
  p: Placed;
  pos: CANNON.Vec3;
  quat: CANNON.Quaternion;
  others: Pose[];
};
/** 全消し：消す前の食材とソース・履歴をまるごと持っておき、「戻す」で元に戻す */
type Wipe = { kind: 'reset'; placed: Placed[]; poses: Pose[]; history: Action[] };
type Action =
  | { kind: 'food'; p: Placed; others: Pose[] }
  | { kind: 'deco'; def: FoodDef; parts: DecoPart[] }
  | Move
  | Wipe;
type RedoItem =
  | {
      kind: 'food';
      p: Placed;
      def: FoodDef;
      obj: THREE.Object3D;
      pos: CANNON.Vec3;
      quat: CANNON.Quaternion;
      others: Pose[];
    }
  | { kind: 'deco'; def: FoodDef; parts: DecoPart[] }
  | Move
  | { kind: 'reset' };

export type Mode = 'title' | 'play' | 'shoot' | 'result';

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
  /** タイトルの見本弁当をテンポよく1つずつ落とすためのキュー */
  private sampleQueue: { def: FoodDef; x: number; z: number; yaw: number }[] = [];
  private sampleTimer = 0;
  /** ここで指を離すと置くのをやめる領域（画面座標） */
  cancelRect: (() => DOMRect | null) | null = null;
  /** 配置・つまんだ食材のドラッグの状態が変わったとき */
  onPlaceDrag: ((state: 'none' | 'drag' | 'hold' | 'cancel') => void) | null = null;
  /** 置いた食材をつまんだ・置いたとき（表示の更新用） */
  onHold: ((holding: boolean) => void) | null = null;
  /** つまんだ食材を取り除いたとき */
  onRemove: (() => void) | null = null;

  /** 遊びの段階：最初にごはんを詰めて、次におかず */
  phase: 'rice' | 'okazu' = 'okazu';
  onPhase: ((phase: 'rice' | 'okazu') => void) | null = null;
  /** ごはんの大きさが変わったとき（表示の更新用） */
  onRiceChange: (() => void) | null = null;
  /** ごはんの敷き方・つまみ */
  private riceEd: RiceEditor;
  /** ソース・薬味 */
  private deco: DecoTool;

  // ---------- 置く前のゴースト・着地予測 ----------
  private ghost: THREE.Object3D | null = null;
  private ghostBaseY = 0;
  private ghostXZ: { x: number; z: number } | null = null;
  /** 横回転（縦軸まわり）と縦回転（横軸まわり）の段数。1 段 = 45° */
  private yawStep = 0;
  private pitchStep = 0;
  /** ゴーストの向きの目標（表示はここへ滑らかに回る） */
  private ghostTarget = new THREE.Quaternion();
  private ghostHiddenUntil = 0;
  private replaceT = 0;
  private overCancel = false;
  private dragMoved = false;
  /** つまんで持ち上げている、置いた食材（離すと置き直す） */
  private held: {
    p: Placed;
    pos: CANNON.Vec3;
    quat: CANNON.Quaternion;
    base: THREE.Quaternion;
    steps: [number, number];
  } | null = null;
  /** この押下でつまみ上げた（動かさずに離したら、浮かせたまま待つ） */
  private pickedNow = false;
  /** この時刻までは、まわりの食材が飛ばないよう速さを抑える（ごはんを敷き直したとき） */
  private calmUntil = 0;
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
  readonly fx = new Fx();
  readonly foodMat = new CANNON.Material('food');
  private boxMat = new CANNON.Material('box');
  private cam: Cam = { yaw: 0, pitch: TITLE_PITCH, dist: 60 };
  private camGoal: Cam = { yaw: 0, pitch: TITLE_PITCH, dist: 60 };
  private time = 0;
  private physicsOn = true;
  private shootT = -1;
  private drag: {
    id: number;
    x: number;
    y: number;
    kind: 'cam' | 'place' | 'rice' | 'deco';
  } | null = null;
  private raycaster = new THREE.Raycaster();
  private rayResult = new CANNON.RaycastResult();
  readonly canvas: HTMLCanvasElement;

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
    for (let i = 0; i < 8; i++) this.guide.add(new THREE.Mesh(dotGeo, this.guideDotMat));
    this.guide.visible = false;
    this.stage.scene.add(this.guide);
    this.stage.scene.add(this.fx.group);

    this.deco = new DecoTool({
      world: this.world,
      time: () => this.time,
      decoParent: (body) => this.decoParent(body),
      pointerHit: (e) => this.pointerHit(e),
      commit: (def, parts) => {
        this.history.push({ kind: 'deco', def, parts });
        this.redoStack = [];
        this.onChange?.();
      },
    });
    this.riceEd = new RiceEditor({
      stage: this.stage,
      world: this.world,
      canvas,
      foodMat: this.foodMat,
      fx: this.fx,
      bento: () => this.bento,
      editing: () => this.phase === 'rice' && this.mode === 'play',
      pointerRay: (e) => this.pointerRay(e),
      settle: () => {
        this.liftOutOfRice();
        this.wakeAll();
        this.calmUntil = this.time + 1.2;
      },
      onRiceChange: () => this.onRiceChange?.(),
    });

    this.setBox(0);
    this.bindPointer();
  }

  // ---------- 弁当箱 ----------

  setBox(index: number): void {
    this.clearFoods();
    this.clearRice();
    if (this.bento) disposeBento(this.bento, this.world);
    this.boxIndex = (index + BOXES.length) % BOXES.length;
    this.bento = buildBento(BOXES[this.boxIndex], this.world, this.boxMat);
    this.stage.scene.add(this.bento.group);
    this.updateCamGoal();
  }

  // ---------- モード ----------

  /** フタの演出の途中で別の画面へ移ったときも、フタを残さない */
  private dropLid(): void {
    this.lidAnim?.obj.removeFromParent();
    this.lidAnim = null;
  }

  startPlay(): void {
    this.dropLid();
    this.mode = 'play';
    this.physicsOn = true;
    this.clearFoods();
    this.clearRice();
    // 最初は左半分（仕切りのある箱は左手前の1マス）にごはんを敷いた状態から
    this.setRice(this.defaultRice());
    this.setPhase('rice');
    // タイトルで回っていたカメラを近い向きから戻す
    this.cam.yaw = Math.atan2(Math.sin(this.cam.yaw), Math.cos(this.cam.yaw));
    this.camGoal.yaw = 0;
    this.camGoal.pitch = CONFIG.cameraPitch;
    this.updateCamGoal();
  }

  toTitle(): void {
    this.dropLid();
    this.select(null);
    this.phase = 'okazu';
    this.clearFoods();
    this.mode = 'title';
    this.physicsOn = true;
    this.camGoal.pitch = TITLE_PITCH;
    this.updateCamGoal();
    this.fillSample();
  }

  /** タイトル用の見本弁当（箱の形に合わせてきれいに並べ、テンポよくポンポン落とす） */
  fillSample(): void {
    this.clearFoods();
    this.clearRice();
    this.sampleQueue = [];
    this.sampleTimer = 0.08;
    const b = this.bento.bounds;
    const id = this.bento.def.id;
    const hx = Math.max(-b.minX, b.maxX);
    const hz = Math.max(-b.minZ, b.maxZ);

    // ごはんを敷く（遊ぶときと同じ場所）
    this.setRice(this.defaultRice());

    // 弁当箱ごとの重ならない見本配置 [食材id, x, z, yawStep]
    const plan: [string, number, number, number][] =
      id === 'shokado'
        ? [
            // 左下：ごはん＋梅干し
            ['ume', -3.6, 3.6, 0],
            // 左上：焼き鮭＋卵焼き
            ['salmon', -3.8, -4.6, 0],
            ['tamago', -3.6, -1.8, 2],
            // 右上：唐揚げ2個＋ブロッコリー
            ['karaage', 2.4, -4.8, 1],
            ['karaage', 5.0, -4.2, 3],
            ['broccoli', 3.6, -1.8, 0],
            // 右下：タコさん＋プチトマト2個
            ['tako', 2.6, 3.6, 1],
            ['tomato', 5.2, 2.4, 0],
            ['tomato', 5.2, 4.8, 0],
          ]
        : id === 'wappa'
          ? [
              ['ume', -3.2, 0, 0],
              ['karaage', 2.4, -3.0, 1],
              ['karaage', 4.4, -1.2, 3],
              ['tamago', 1.6, 1.4, 2],
              ['broccoli', 4.0, 1.8, 0],
              ['tomato', 2.0, 4.0, 0],
              ['tako', 0.8, -4.2, 1],
            ]
          : id === 'alumi'
            ? [
                ['ume', -4.2, 0, 0],
                ['tamago', 1.2, -1.8, 2],
                ['karaage', 4.2, -1.8, 1],
                ['broccoli', 1.4, 1.8, 0],
                ['tako', 4.4, 1.6, 1],
                ['tomato', 6.8, 0, 0],
              ]
            : id === 'konbini'
              ? [
                  // 左：ごはん＋梅干し・たくあん
                  ['ume', -5.2, 1.5, 0],
                  ['takuan', -5.0, 4.0, 1],
                  // 右奥：焼き鮭＋唐揚げ
                  ['salmon', 1.9, -3.2, 0],
                  ['karaage', 6.6, -3.0, 1],
                  // 右手前の小部屋：卵焼き／ナポリタン
                  ['tamago', 1.0, 3.6, 2],
                  ['napolitan', 6.1, 3.6, 0],
                ]
              : [
                  // 定番パステル長方形
                  ['ume', -4.4, 0, 0],
                  ['karaage', 2.0, -2.8, 1],
                  ['karaage', 5.2, -2.6, 3],
                  ['tamago', 1.8, 2.6, 2],
                  ['broccoli', 4.8, 2.6, 0],
                  ['tomato', 6.8, 0.2, 0],
                  ['tako', 3.8, 0.1, 1],
                ];

    // 見本の配置は小さめの箱で決めたので、コンビニ弁当以外は箱の大きさに合わせて広げる
    const k = id === 'konbini' ? 1 : 1.1;
    for (const [foodId, px, pz, yaw] of plan) {
      const rawX = px * k;
      const rawZ = pz * k;
      const def = FOOD_BY_ID.get(foodId);
      if (!def) continue;
      let x = THREE.MathUtils.clamp(rawX, -hx * 0.85, hx * 0.85);
      let z = THREE.MathUtils.clamp(rawZ, -hz * 0.85, hz * 0.85);
      for (let i = 0; i < 6 && !this.bento.contains(x, z, -0.8); i++) {
        x *= 0.88;
        z *= 0.88;
      }
      this.sampleQueue.push({ def, x, z, yaw });
    }
  }

  /** 見本弁当用に、着地位置の少し上からキビキビ落とす */
  private placeSampleItem(def: FoodDef, x: number, z: number, yawStep: number): void {
    const obj = def.build();
    const q = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yawStep * CONFIG.rotateStep,
    );
    obj.quaternion.copy(q);
    obj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(obj);
    const hx = Math.max(-bb.min.x, bb.max.x) * 0.7;
    const hz = Math.max(-bb.min.z, bb.max.z) * 0.7;
    let top = this.bento.floorTop;
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        top = Math.max(top, this.surfaceY(x + sx * hx, z + sz * hz));
      }
    }
    const y = top - bb.min.y + 4.5;
    const body = makeBody(def, this.foodMat);
    body.position.set(x, y, z);
    body.quaternion.set(q.x, q.y, q.z, q.w);
    body.velocity.set(0, -18, 0);
    this.world.addBody(body);
    obj.position.set(x, y, z);
    this.stage.scene.add(obj);
    this.placed.push(placedOf(def, obj, body));
  }

  resumePlay(): void {
    this.dropLid();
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
    for (const p of this.allItems) {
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

  select(def: FoodDef | null): void {
    this.putBack();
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
    if (!def || def.category === 'ソース') return;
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

  /** 回転を 0° に戻す（別の食材を選んだとき） */
  resetRotation(): void {
    this.yawStep = 0;
    this.pitchStep = 0;
    this.refreshGhost();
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

  /** 置いた順の履歴（食材とソース・薬味）と、「戻す」で取り消したもの */
  private history: Action[] = [];

  private decoParts(): DecoPart[] {
    const parts: DecoPart[] = [];
    for (const a of this.history) if (a.kind === 'deco') parts.push(...a.parts);
    return parts;
  }

  private pressDeco(p: Placed): void {
    const parts = this.decoParts();
    if (parts.length) pressUnder(p.body, p.obj, parts);
  }

  /** 食材が外れた・動いたとき：押しつぶしたソースを元の形に戻し、いま箱にある食材で押し直す */
  private repress(): void {
    const parts = this.decoParts();
    if (!parts.length) return;
    restoreAll(parts);
    for (const p of this.placed) pressUnder(p.body, p.obj, parts);
  }
  private redoStack: RedoItem[] = [];

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** p 以外の置いた食材の、いまの位置と向き */
  private posesExcept(p: Placed | null): Pose[] {
    return this.placed
      .filter((q) => q !== p)
      .map((q) => ({ p: q, pos: q.body.position.clone(), quat: q.body.quaternion.clone() }));
  }

  /** 記録した位置へ戻す（もう箱にない食材は飛ばす） */
  private applyPoses(poses: Pose[]): void {
    for (const { p, pos, quat } of poses) {
      if (!this.placed.includes(p)) continue;
      const b = p.body;
      b.position.copy(pos);
      b.quaternion.copy(quat);
      b.velocity.setZero();
      b.angularVelocity.setZero();
      p.obj.position.set(pos.x, pos.y, pos.z);
      p.obj.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    }
  }

  undo(): void {
    this.putBack();
    const a = this.history.pop();
    if (!a) return;
    if (a.kind === 'reset') {
      this.restoreWipe(a);
      this.redoStack.push({ kind: 'reset' });
    } else if (a.kind === 'move') {
      const after = this.posesExcept(a.p);
      const back = this.swapMove(a);
      this.applyPoses(a.others);
      this.redoStack.push({ ...back, others: after });
    } else if (a.kind === 'food') {
      const i = this.placed.indexOf(a.p);
      if (i >= 0) this.placed.splice(i, 1);
      this.redoStack.push({
        kind: 'food',
        p: a.p,
        def: a.p.def,
        obj: a.p.obj,
        pos: a.p.body.position.clone(),
        quat: a.p.body.quaternion.clone(),
        others: this.posesExcept(a.p),
      });
      this.removePlaced(a.p);
      this.applyPoses(a.others);
      this.wakeAll();
    } else {
      for (const pt of a.parts) pt.parent.remove(pt.mesh);
      this.redoStack.push(a);
    }
    sfx.undo();
    this.onChange?.();
  }

  /** 戻したものを、戻す前の位置・向きに置き直す（食材にかかったソースも一緒に戻る） */
  redo(): void {
    this.putBack();
    const r = this.redoStack.pop();
    if (!r) return;
    if (r.kind === 'reset') {
      this.wipe();
    } else if (r.kind === 'move') {
      if (!this.placed.includes(r.p)) return;
      const before = this.posesExcept(r.p);
      const back = this.swapMove(r);
      this.applyPoses(r.others);
      this.history.push({ ...back, others: before });
    } else if (r.kind === 'food') {
      if (this.full) {
        this.redoStack.push(r);
        return;
      }
      const body = makeBody(r.def, this.foodMat);
      body.position.copy(r.pos);
      body.quaternion.copy(r.quat);
      this.world.addBody(body);
      r.obj.position.set(r.pos.x, r.pos.y, r.pos.z);
      r.obj.quaternion.set(r.quat.x, r.quat.y, r.quat.z, r.quat.w);
      this.stage.scene.add(r.obj);
      const before = this.posesExcept(null);
      this.applyPoses(r.others);
      const np = this.addPlaced(r.def, r.obj, body);
      this.history.push({ kind: 'food', p: np, others: before });
      // 置き直しの「進む」は、新しく作り直した方を動かす
      for (const m of this.redoStack) {
        if (m.kind === 'move' && m.p === r.p) m.p = np;
        if (m.kind === 'move' || m.kind === 'food')
          for (const o of m.others) if (o.p === r.p) o.p = np;
      }
      this.wakeAll();
    } else {
      for (const pt of r.parts) pt.parent.add(pt.mesh);
      this.history.push(r);
    }
    sfx.select();
    this.onChange?.();
  }

  /** 置き直しを入れ替える（戻す・進むの両方で使う）。逆向きの記録を返す */
  private swapMove(m: Move): Move {
    const b = m.p.body;
    const back: Move = {
      kind: 'move',
      p: m.p,
      pos: b.position.clone(),
      quat: b.quaternion.clone(),
      others: [],
    };
    b.position.copy(m.pos);
    b.quaternion.copy(m.quat);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    this.wakeAll();
    return back;
  }

  /** 全消し（「戻す」で元に戻せる） */
  reset(): void {
    this.putBack();
    if (this.placed.length === 0 && !this.history.some((a) => a.kind === 'deco')) return;
    this.wipe();
    this.redoStack = [];
    sfx.whoosh();
    this.onChange?.();
  }

  /** 食材とソースを箱から外し、あとで戻せるように履歴へまとめて積む */
  private wipe(): void {
    this.deco.clear();
    const wipe: Wipe = {
      kind: 'reset',
      placed: this.placed,
      poses: this.posesExcept(null),
      history: this.history,
    };
    for (const a of this.history) {
      if (a.kind === 'deco') for (const pt of a.parts) pt.parent.remove(pt.mesh);
    }
    for (const p of this.placed) this.removePlaced(p);
    this.placed = [];
    this.history = [wipe];
  }

  private restoreWipe(w: Wipe): void {
    this.placed = [...w.placed];
    for (const p of this.placed) {
      this.world.addBody(p.body);
      this.stage.scene.add(p.obj);
    }
    this.applyPoses(w.poses);
    this.history = w.history;
    for (const a of this.history) {
      if (a.kind === 'deco') for (const pt of a.parts) pt.parent.add(pt.mesh);
    }
    this.wakeAll();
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
      // 縦回転は、画面の奥行き方向（カメラに向かう水平な軸）まわり。
      // 画面の上で時計の針のように回るので、俵むすびなどの棒も縦に立てられる
      const a = this.cam.yaw;
      const axis = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      q.premultiply(
        new THREE.Quaternion().setFromAxisAngle(axis, this.pitchStep * CONFIG.rotateStep),
      );
    }
    // つまんだ食材は、今の向きを基準に回す
    if (this.held) q.multiply(this.held.base);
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
    if (!g || !g.visible || this.overCancel) return false;
    if (this.mode !== 'play' && this.mode !== 'title') return false;
    if (this.held) return this.dropHeld();
    if (!def) return false;
    if (this.full) return false;
    if (def.id === 'rice') return false; // ごはんはごはんの段階で敷く
    const body = makeBody(def, this.foodMat);
    body.position.set(g.position.x, this.ghostBaseY, g.position.z);
    const q = this.ghostTarget;
    body.quaternion.set(q.x, q.y, q.z, q.w);
    g.quaternion.copy(q);
    body.velocity.set(0, -6, 0);
    const others = this.posesExcept(null);
    this.world.addBody(body);
    this.history.push({ kind: 'food', p: this.addPlaced(def, g, body), others });
    this.redoStack = []; // 新しく置いたら「進む」はできなくなる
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

  // ---------- つまむ（置いた食材を持ち上げて置き直す） ----------

  get holding(): boolean {
    return !!this.held;
  }

  /** 指の下の置いた食材をつまみ上げ、ゴーストとして浮かせる */
  private pickUp(e: PointerEvent): boolean {
    if (!this.pointerHit(e)) return false;
    const p = this.placed.find((q) => q.body === this.rayResult.body);
    if (!p) return false;
    const body = p.body;
    const i = this.placed.indexOf(p);
    this.placed.splice(i, 1);
    this.world.removeBody(body);
    this.wakeAll();
    const base = new THREE.Quaternion(
      body.quaternion.x,
      body.quaternion.y,
      body.quaternion.z,
      body.quaternion.w,
    );
    this.held = {
      p,
      pos: body.position.clone(),
      quat: body.quaternion.clone(),
      base,
      steps: [this.yawStep, this.pitchStep],
    };
    this.yawStep = 0;
    this.pitchStep = 0;
    // 着地の影：同じ形を半透明で
    this.landing = p.def.build();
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
    this.ghost = p.obj;
    this.ghostTarget.copy(base);
    this.ghostHiddenUntil = 0;
    this.placeGhost(body.position.x, body.position.z);
    sfx.select();
    buzz(10);
    this.onHold?.(true);
    return true;
  }

  /** つまんでいた食材を、ゴーストの位置から落として置き直す */
  private dropHeld(): boolean {
    const h = this.held;
    const g = this.ghost;
    if (!h || !g) return false;
    const b = h.p.body;
    const q = this.ghostTarget;
    b.position.set(g.position.x, this.ghostBaseY, g.position.z);
    b.quaternion.set(q.x, q.y, q.z, q.w);
    b.velocity.set(0, -6, 0);
    b.angularVelocity.setZero();
    this.world.addBody(b);
    b.wakeUp();
    g.quaternion.copy(q);
    this.placed.push(h.p);
    this.history.push({
      kind: 'move',
      p: h.p,
      pos: h.pos,
      quat: h.quat,
      others: this.posesExcept(h.p),
    });
    this.redoStack = [];
    this.endHold();
    this.onChange?.();
    return true;
  }

  /** つまむのをやめて、元の位置へそのまま戻す */
  private putBack(): void {
    const h = this.held;
    if (!h) return;
    const b = h.p.body;
    b.position.copy(h.pos);
    b.quaternion.copy(h.quat);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    this.world.addBody(b);
    this.placed.push(h.p);
    h.p.obj.position.set(h.pos.x, h.pos.y, h.pos.z);
    h.p.obj.quaternion.set(h.quat.x, h.quat.y, h.quat.z, h.quat.w);
    this.endHold();
  }

  /** つまんでいた食材を取り除く（下のトレイへ捨てたとき） */
  private discardHeld(): void {
    const h = this.held;
    if (!h) return;
    h.p.obj.removeFromParent();
    this.history = this.history.filter((a) => !('p' in a && a.p === h.p));
    this.redoStack = this.redoStack.filter((a) => !('p' in a && a.p === h.p));
    this.endHold();
    this.wakeAll();
  }

  private endHold(): void {
    const h = this.held;
    if (!h) return;
    [this.yawStep, this.pitchStep] = h.steps;
    this.held = null;
    this.ghost = null;
    this.ghostXZ = null;
    this.landing?.removeFromParent();
    this.landing = null;
    this.marker.visible = false;
    this.guide.visible = false;
    this.ghostTarget.copy(this.ghostQuat());
    this.onHold?.(false);
  }

  /** 置いた食材として登録する（着地の音・粒の演出つき） */
  private addPlaced(def: FoodDef, obj: THREE.Object3D, body: CANNON.Body): Placed {
    const p = placedOf(def, obj, body);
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
    return p;
  }

  private removePlaced(p: Placed): void {
    this.world.removeBody(p.body);
    p.obj.removeFromParent();
  }

  private clearFoods(): void {
    if (this.held) this.discardHeld();
    this.deco.clear();
    // 箱やごはんにかけたソースも片づける（食材にかけた分は食材と一緒に消える）
    for (const a of this.history) {
      if (a.kind === 'deco') for (const pt of a.parts) pt.parent.remove(pt.mesh);
    }
    for (const p of this.placed) this.removePlaced(p);
    this.placed = [];
    this.history = [];
    this.redoStack = [];
  }

  /** 食材が外れた・動いたあと：みんなを起こし、押しつぶしたソースも置き直す */
  private wakeAll(): void {
    for (const p of this.placed) p.body.wakeUp();
    this.repress();
  }

  // ---------- 入力 ----------

  private bindPointer(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'play' || this.drag) return;
      c.setPointerCapture(e.pointerId);
      if (e.button === 2) return;
      // ごはんの段階：つまみ・ごはん本体をつかむ。それ以外は視点
      if (this.phase === 'rice') {
        const grab = this.riceEd.grab(e);
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, kind: grab ? 'rice' : 'cam' };
        if (!grab) this.onCamDrag?.(true);
        return;
      }
      // 箱の外（フチから少し離れた所）を触ったら、食材を持っていても視点を回す
      // 何も持っていなければ、置いた食材をつまみ上げる
      let kind: 'place' | 'cam' | 'deco' = 'cam';
      this.pickedNow = false;
      if (this.selected?.category === 'ソース') kind = this.inCameraZone(e) ? 'cam' : 'deco';
      else if (this.selected || this.held) kind = this.inCameraZone(e) ? 'cam' : 'place';
      else if (this.pickUp(e)) {
        kind = 'place';
        this.pickedNow = true;
      }
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, kind };
      this.overCancel = false;
      this.dragMoved = false;
      if (kind === 'cam') this.onCamDrag?.(true);
      if (kind === 'place' && !this.pickedNow) this.pointerToGhost(e);
      if (kind === 'deco' && this.selected) this.deco.start(this.selected, e);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.mode !== 'play') return;
      if (this.drag && this.drag.id === e.pointerId) {
        if (this.drag.kind === 'rice') {
          this.riceEd.move(e);
        } else if (this.drag.kind === 'deco') {
          this.deco.move(e);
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
          } else if (this.dragMoved || !this.pickedNow) {
            this.pointerToGhost(e);
          }
          if (this.dragMoved) {
            this.onPlaceDrag?.(this.overCancel ? 'cancel' : this.held ? 'hold' : 'drag');
          }
        }
      } else if (
        !this.drag &&
        e.pointerType === 'mouse' &&
        (this.held || (this.selected && this.selected.category !== 'ソース'))
      ) {
        if (!this.inCameraZone(e)) this.pointerToGhost(e);
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const kind = this.drag.kind;
      this.drag = null;
      if (kind === 'rice') this.riceEd.end();
      if (kind === 'deco') this.deco.end();
      if (kind === 'cam') this.onCamDrag?.(false);
      if (kind === 'place') {
        if (this.overCancel && e.type === 'pointerup' && this.held) {
          // つまんだ食材を下のトレイへ：取り除く
          this.discardHeld();
          sfx.undo();
          this.onRemove?.();
          this.onChange?.();
        } else if (this.held && this.pickedNow && (this.overCancel || e.type !== 'pointerup')) {
          this.putBack();
        } else if (this.held && this.pickedNow && !this.dragMoved) {
          // つまんだだけ：浮かせたまま。回転ボタンで向きを変えてから、タップした所へ置ける
          this.placeGhost(this.ghostXZ?.x ?? 0, this.ghostXZ?.z ?? 0);
        } else if (this.overCancel || e.type !== 'pointerup') {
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
      if (this.mode === 'play' && (this.selected || this.held)) this.rotate();
    });
  }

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

  /** 箱の外（フチから少し離れた所）か */
  private inCameraZone(e: PointerEvent): boolean {
    const h = this.pointerHit(e);
    if (!h) return true;
    return !this.bento.contains(h.x, h.z, this.bento.def.wall + 1.2);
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
    const r = measureBento(this.world, this.bento, this.allItems);
    for (const { def, inside } of this.liveDecoEntries()) {
      r.items.push({ def, state: inside ? 'in' : 'out' });
    }
    return r;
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
    if (this.mode === 'title') {
      this.camGoal.yaw += dt * 0.35;
      if (this.sampleQueue.length > 0) {
        this.sampleTimer -= dt;
        if (this.sampleTimer <= 0) {
          this.sampleTimer = 0.065;
          const next = this.sampleQueue.shift()!;
          this.placeSampleItem(next.def, next.x, next.z, next.yaw);
        }
      }
    } else if (this.sampleQueue.length > 0) {
      this.sampleQueue = [];
    }

    if (this.physicsOn) {
      if (this.time < this.calmUntil) {
        for (const q of this.placed) {
          const v = q.body.velocity;
          const sp = v.length();
          if (sp > 4) v.scale(4 / sp, v);
          const w = q.body.angularVelocity;
          const ws = w.length();
          if (ws > 3) w.scale(3 / ws, w);
        }
      }
      this.world.step(CONFIG.fixedStep, dt, CONFIG.maxSubSteps);
      this.deco.update(dt);
    }
    for (const p of this.placed) {
      const b = p.body;
      p.obj.position.set(b.position.x, b.position.y, b.position.z);
      p.obj.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      // 積み重なると目に見えないほどの震えが続いて眠れないので、しばらく静かなら眠らせる
      if (this.physicsOn && b.sleepState === CANNON.Body.AWAKE) {
        const e = b.velocity.lengthSquared() + b.angularVelocity.lengthSquared();
        p.still = e < 1.0 ? p.still + dt : 0;
        if (p.still > 1.5) {
          b.sleep();
          p.still = 0;
        }
      }
      // 落ち着いたら、下じきになったソース・薬味を底の下へ押しつぶす
      const asleep = b.sleepState === CANNON.Body.SLEEPING;
      if (asleep && !p.asleep) this.pressDeco(p);
      p.asleep = asleep;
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
        this.dropLid();
        const photo = this.capture(CONFIG.photoSize.w, CONFIG.photoSize.h);
        this.onShot?.(photo);
      }
    }
  }

  // ---------- 今入っているもの ----------

  /** 今入っている食材（ごはんを含む）と箱内にかかったソース・薬味。コンボや色の表示用 */
  get liveDefs(): FoodDef[] {
    const decos = this.liveDecoEntries()
      .filter((d) => d.inside)
      .map((d) => d.def);
    return [...this.allItems.map((p) => p.def), ...decos];
  }

  /** 今も見えているソース・薬味（箱の内側にかかったかどうかも判定） */
  private liveDecoEntries(): { def: FoodDef; inside: boolean }[] {
    const attached = (o: THREE.Object3D) => {
      let x: THREE.Object3D | null = o;
      while (x) {
        if (x === this.stage.scene) return true;
        x = x.parent;
      }
      return false;
    };
    const isInsideParent = (parent: THREE.Object3D): boolean => {
      if (parent === this.stage.scene) return false;
      if (parent === this.bento.group || parent === this.riceEd.obj) return true;
      const p = this.placed.find((q) => q.obj === parent);
      if (!p) return false;
      const c = p.body.position;
      return this.bento.contains(c.x, c.z, 0.3) && c.y > this.bento.floorTop - 0.3;
    };
    const out: { def: FoodDef; inside: boolean }[] = [];
    for (const a of this.history) {
      if (a.kind !== 'deco') continue;
      const liveParts = a.parts.filter((pt) => attached(pt.mesh));
      if (!liveParts.length) continue;
      const inside = liveParts.some((pt) => isInsideParent(pt.parent));
      out.push({ def: a.def, inside });
    }
    return out;
  }

  /** 置いた食材とごはんをまとめたもの（採点・フタの高さ用） */
  private get allItems(): Placed[] {
    const rice = this.riceEd.item;
    return rice ? [rice, ...this.placed] : this.placed;
  }

  // ---------- ごはん（最初に詰める。中身は RiceEditor） ----------

  setPhase(phase: 'rice' | 'okazu'): void {
    this.phase = phase;
    if (phase === 'rice') {
      this.select(null);
    }
    this.riceEd.updateGrips();
    this.onPhase?.(phase);
  }

  /** ごはんの長方形（無しなら null） */
  get rice(): RiceRect | null {
    return this.riceEd.rect;
  }

  /** ごはんを無しにする */
  clearRice(): void {
    this.riceEd.clear();
  }

  /**
   * ごはんを広げた・高くしたとき：中に埋まった食材を、ごはんの上へ持ち上げる
   * （深くめり込んだ物は物理では押し出されず、見えないまま数に入ってしまう）
   */
  private liftOutOfRice(): void {
    const r = this.riceEd.rect;
    const poly = r ? riceFootprint(this.bento, r) : null;
    if (!r || !poly) return;
    const top = this.bento.floorTop + r.h;
    const inside = (x: number, z: number) => {
      let c = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i];
        const [xj, zj] = poly[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
      }
      return c;
    };
    const box = new THREE.Box3();
    for (const p of this.placed) {
      const c = p.body.position;
      if (!inside(c.x, c.z)) continue;
      p.obj.updateMatrixWorld(true);
      box.setFromObject(p.obj);
      if (box.min.y >= top - 0.15) continue;
      const dy = top - box.min.y + 0.05;
      c.y += dy;
      p.obj.position.y += dy;
      p.body.velocity.setZero();
      p.body.angularVelocity.setZero();
    }
  }

  /** はじめに敷くごはんの範囲 */
  defaultRice(): RiceRect {
    const b = this.bento.bounds;
    const r = this.bento.def.rice;
    return {
      x0: b.minX,
      x1: r?.x1 ?? (b.minX + b.maxX) / 2,
      z0: r?.z0 ?? b.minZ,
      z1: b.maxZ,
      h: 2.5,
    };
  }

  /** ごはんの長方形を決める（はみ出しや小さすぎは直す） */
  setRice(r: RiceRect, commit = true): void {
    this.riceEd.set(r, commit);
  }

  /** ごはんの大きさ（横・奥行き・高さ cm） */
  get riceSize(): { x: number; z: number; h: number } | null {
    return this.riceEd.size;
  }

  // ---------- ソース・薬味（中身は DecoTool） ----------

  /** 当たった物の見た目（ソースはこの子にして、一緒に動くようにする） */
  private decoParent(body: CANNON.Body | null): THREE.Object3D {
    if (!body) return this.stage.scene;
    const p = this.placed.find((q) => q.body === body);
    if (p) return p.obj;
    const rice = this.riceEd.item;
    if (rice && rice.body === body) return rice.obj;
    if (this.bento.bodies.includes(body)) return this.bento.group;
    return this.stage.scene;
  }

  /** 開発用：カメラを即座に目標へ */
  snapCamera(): void {
    Object.assign(this.cam, this.camGoal);
  }
}

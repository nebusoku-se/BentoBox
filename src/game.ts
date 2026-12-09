import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
  type FoodDef,
  type P2,
} from './foods';
import { riceFootprint, type RiceRect } from './rice';
import {
  saucePool,
  sauceRibbon,
  TOPPING_STYLE,
  toppingMaterial,
  toppingPiece,
} from './foods/toppings';

/** ソース・薬味 1 回分の見た目（くっついた食材などの子になる） */
type DecoPart = { mesh: THREE.Mesh; parent: THREE.Object3D };
/** ソースの帯 1 本（くっつく物が変わるごとに分かれる）。点と法線はくっつく物の座標 */
type SauceRun = {
  def: FoodDef;
  seed: number;
  parent: THREE.Object3D;
  pts: THREE.Vector3[];
  ns: THREE.Vector3[];
  mesh: THREE.Mesh | null;
  /** 注ぐソース：点ごとの注いだ時間・今の広がり・広がれる上限 */
  amt: number[];
  rad: number[];
  cap: number[];
  builtAt: number;
};
/** 戻す・進むの単位 */
type Move = { kind: 'move'; p: Placed; pos: CANNON.Vec3; quat: CANNON.Quaternion };
type Action =
  { kind: 'food'; p: Placed } | { kind: 'deco'; def: FoodDef; parts: DecoPart[] } | Move;
type RedoItem =
  | {
      kind: 'food';
      p: Placed;
      def: FoodDef;
      obj: THREE.Object3D;
      pos: CANNON.Vec3;
      quat: CANNON.Quaternion;
    }
  | { kind: 'deco'; def: FoodDef; parts: DecoPart[] }
  | Move;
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
  /** ほぼ静止している時間（細かい震えが続く食材を眠らせるため） */
  still: number;
}

interface Cam {
  yaw: number;
  pitch: number;
  dist: number;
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
  /** 配置・つまんだ食材のドラッグの状態が変わったとき */
  onPlaceDrag: ((state: 'none' | 'drag' | 'hold' | 'cancel') => void) | null = null;
  /** 置いた食材をつまんだ・置いたとき（表示の更新用） */
  onHold: ((holding: boolean) => void) | null = null;
  /** つまんだ食材を取り除いたとき */
  onRemove: (() => void) | null = null;

  private ghost: THREE.Object3D | null = null;
  private ghostBaseY = 0;
  private ghostXZ: { x: number; z: number } | null = null;
  /** 横回転（縦軸まわり）と縦回転（横軸まわり）の段数。1 段 = 45° */
  private yawStep = 0;
  private pitchStep = 0;

  // ---------- ごはん ----------
  /** 遊びの段階：最初にごはんを詰めて、次におかず */
  phase: 'rice' | 'okazu' = 'okazu';
  onPhase: ((phase: 'rice' | 'okazu') => void) | null = null;
  /** ごはんの大きさが変わったとき（表示の更新用） */
  onRiceChange: (() => void) | null = null;
  /** ごはんの長方形（無しなら null） */
  rice: RiceRect | null = null;
  /** 敷いたごはん（採点・物理用。置いた食材の一覧とは別に持つ） */
  private riceItem: Placed | null = null;
  private riceObj = new THREE.Group();
  /** 角のつまみ（大きさ）と、上のつまみ（高さ） */
  /** つまみ：角＝大きさ、前の角＝高さ、真ん中＝移動（いつもカメラを向く丸いアイコン） */
  private riceCorner: THREE.Sprite;
  private riceTop: THREE.Sprite;
  private riceMove: THREE.Sprite;
  private riceDrag: {
    kind: 'corner' | 'height' | 'move';
    start: RiceRect;
    x: number;
    y: number;
    px: number;
    pz: number;
  } | null = null;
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
  private fx = new Fx();
  private foodMat = new CANNON.Material('food');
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
    for (let i = 0; i < 8; i++) this.guide.add(new THREE.Mesh(dotGeo, this.guideDotMat));
    this.guide.visible = false;
    this.stage.scene.add(this.guide);
    this.stage.scene.add(this.fx.group);

    // ごはんのつまみ（壁や食材の陰でも見えるよう、いつも手前に描く）
    this.riceCorner = gripSprite('resize');
    this.riceTop = gripSprite('height');
    this.riceMove = gripSprite('move');
    this.riceMove.scale.setScalar(2.0);
    this.stage.scene.add(this.riceObj, this.riceCorner, this.riceTop, this.riceMove);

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

  startPlay(): void {
    this.mode = 'play';
    this.physicsOn = true;
    this.clearFoods();
    this.clearRice();
    // 最初は左半分にごはんを敷いた状態から
    const b = this.bento.bounds;
    this.setRice({ x0: b.minX, x1: (b.minX + b.maxX) / 2, z0: b.minZ, z1: b.maxZ, h: 2.5 });
    this.setPhase('rice');
    // タイトルで回っていたカメラを近い向きから戻す
    this.cam.yaw = Math.atan2(Math.sin(this.cam.yaw), Math.cos(this.cam.yaw));
    this.camGoal.yaw = 0;
    this.camGoal.pitch = CONFIG.cameraPitch;
    this.updateCamGoal();
  }

  toTitle(): void {
    this.select(null);
    this.phase = 'okazu';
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
    this.clearRice();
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
        const b = this.bento.bounds;
        this.setRice({ x0: b.minX, x1: (b.minX + b.maxX) / 2, z0: b.minZ, z1: b.maxZ, h: 2.5 });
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
  private redoStack: RedoItem[] = [];

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): void {
    this.putBack();
    const a = this.history.pop();
    if (!a) return;
    if (a.kind === 'move') {
      this.redoStack.push(this.swapMove(a));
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
      });
      this.removePlaced(a.p);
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
    if (r.kind === 'move') {
      if (!this.placed.includes(r.p)) return;
      this.history.push(this.swapMove(r));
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
      const np = this.addPlaced(r.def, r.obj, body);
      this.history.push({ kind: 'food', p: np });
      // 置き直しの「進む」は、新しく作り直した方を動かす
      for (const m of this.redoStack) if (m.kind === 'move' && m.p === r.p) m.p = np;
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
    };
    b.position.copy(m.pos);
    b.quaternion.copy(m.quat);
    b.velocity.setZero();
    b.angularVelocity.setZero();
    this.wakeAll();
    return back;
  }

  reset(): void {
    if (this.history.length === 0 && !this.held) return;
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
    this.world.addBody(body);
    this.history.push({ kind: 'food', p: this.addPlaced(def, g, body) });
    this.redoStack = []; // 新しく置いたら「進む」はできなくなる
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
    this.history.push({ kind: 'move', p: h.p, pos: h.pos, quat: h.quat });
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
    const p: Placed = {
      def,
      obj,
      body,
      lastSound: -1,
      lastRoll: 0,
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
    return p;
  }

  private removePlaced(p: Placed): void {
    this.world.removeBody(p.body);
    p.obj.removeFromParent();
  }

  private clearFoods(): void {
    if (this.held) this.discardHeld();
    this.pools = [];
    // 箱やごはんにかけたソースも片づける（食材にかけた分は食材と一緒に消える）
    for (const a of this.history) {
      if (a.kind === 'deco') for (const pt of a.parts) pt.parent.remove(pt.mesh);
    }
    for (const p of this.placed) this.removePlaced(p);
    this.placed = [];
    this.history = [];
    this.redoStack = [];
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
      // ごはんの段階：つまみ・ごはん本体をつかむ。それ以外は視点
      if (this.phase === 'rice') {
        const grab = this.riceGrab(e);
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
      if (kind === 'deco') this.startStroke(e);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.mode !== 'play') return;
      if (this.drag && this.drag.id === e.pointerId) {
        if (this.drag.kind === 'rice') {
          this.moveRiceDrag(e);
        } else if (this.drag.kind === 'deco') {
          this.moveStroke(e);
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
      if (kind === 'rice') this.endRiceDrag();
      if (kind === 'deco') this.endStroke();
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
    for (const def of this.liveDecoDefs()) r.items.push({ def, state: 'in' });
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
    if (this.mode === 'title') this.camGoal.yaw += dt * 0.35;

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
      this.updatePour(dt);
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
        this.lidAnim?.obj.removeFromParent();
        this.lidAnim = null;
        const photo = this.capture(CONFIG.photoSize.w, CONFIG.photoSize.h);
        this.onShot?.(photo);
      }
    }
  }

  // ---------- ごはん（最初に詰める） ----------

  /** 置いた食材とごはんをまとめたもの（採点・フタの高さ用） */
  /** 今入っている食材（ごはんを含む）。コンボや色の表示用 */
  get liveDefs(): FoodDef[] {
    return [...this.allItems.map((p) => p.def), ...this.liveDecoDefs()];
  }

  /** 今も見えているソース・薬味（1 回分ずつ） */
  private liveDecoDefs(): FoodDef[] {
    const attached = (o: THREE.Object3D) => {
      let x: THREE.Object3D | null = o;
      while (x) {
        if (x === this.stage.scene) return true;
        x = x.parent;
      }
      return false;
    };
    return this.history
      .filter((a) => a.kind === 'deco' && a.parts.some((pt) => attached(pt.mesh)))
      .map((a) => (a as { def: FoodDef }).def);
  }

  private get allItems(): Placed[] {
    return this.riceItem ? [this.riceItem, ...this.placed] : this.placed;
  }

  setPhase(phase: 'rice' | 'okazu'): void {
    this.phase = phase;
    if (phase === 'rice') {
      this.select(null);
    }
    this.updateRiceGrips();
    this.onPhase?.(phase);
  }

  /** ごはんを無しにする */
  clearRice(): void {
    this.rice = null;
    this.rebuildRice(true);
  }

  /** ごはんの長方形を決める（はみ出しや小さすぎは直す） */
  setRice(r: RiceRect, commit = true): void {
    const b = this.bento.bounds;
    const MIN = 2;
    const maxH = Math.floor((this.bento.rimY - this.bento.floorTop) * 2) / 2;
    const x0 = THREE.MathUtils.clamp(Math.min(r.x0, r.x1 - MIN), b.minX, b.maxX - MIN);
    const z0 = THREE.MathUtils.clamp(Math.min(r.z0, r.z1 - MIN), b.minZ, b.maxZ - MIN);
    this.rice = {
      x0,
      z0,
      x1: THREE.MathUtils.clamp(r.x1, x0 + MIN, b.maxX),
      z1: THREE.MathUtils.clamp(r.z1, z0 + MIN, b.maxZ),
      h: THREE.MathUtils.clamp(r.h, 1, maxH),
    };
    this.rebuildRice(commit);
  }

  /** ごはんの見た目（と、commit なら当たり判定）を作り直す */
  private rebuildRice(commit: boolean): void {
    const r = this.rice;
    // ごはん本体だけ作り直す（上にかけたソースなどは残す。ごはん無しなら全部片づける）
    for (const c of [...this.riceObj.children]) {
      if (r && !c.userData.slab) continue;
      this.riceObj.remove(c);
      if (c instanceof THREE.Mesh && c.userData.slab) c.geometry.dispose();
    }
    const poly = r ? riceFootprint(this.bento, r) : null;
    let local: P2[] = [];
    let cx = 0;
    let cz = 0;
    if (r && poly) {
      [cx, cz] = polyCentroid(poly);
      local = poly.map(([x, z]) => [x - cx, z - cz] as P2);
      const m = new THREE.Mesh(riceSlabGeometry(local, r.h), riceSlabMat());
      m.castShadow = m.receiveShadow = true;
      m.userData.slab = true;
      this.riceObj.add(m);
      this.riceObj.position.set(cx, this.bento.floorTop + r.h / 2, cz);
    }
    if (commit) {
      if (this.riceItem) {
        this.world.removeBody(this.riceItem.body);
        this.riceItem = null;
      }
      if (r && poly) {
        const def = FOOD_BY_ID.get('rice')!;
        // 量（体積）に応じて栄養・色の重みを決める（標準 6 × 2.5 × 4.4cm = 66cm³）
        const k = (Math.abs(polyArea(local)) * r.h) / 66;
        const d: FoodDef = { ...def, nutri: { staple: 1.5 * k }, amount: 1.6 * k };
        const body = riceSlabBody(local, r.h, this.riceObj.position, this.foodMat);
        this.world.addBody(body);
        this.riceItem = {
          def: d,
          obj: this.riceObj,
          body,
          lastSound: -1,
          lastRoll: 0,
          still: 0,
        };
      }
      // 上に乗っている食材があれば、置き直しに合わせて動けるように
      this.wakeAll();
      this.calmUntil = this.time + 1.2;
    }
    this.updateRiceGrips();
    this.onRiceChange?.();
  }

  /** つまみの位置（角：手前右、上：ごはんの真ん中の上） */
  private updateRiceGrips(): void {
    const r = this.rice;
    const show =
      this.phase === 'rice' && this.mode === 'play' && !!r && this.riceObj.children.length > 0;
    this.riceCorner.visible = this.riceTop.visible = this.riceMove.visible = show;
    if (!show || !r) return;
    const poly = riceFootprint(this.bento, r)!;
    const top = this.bento.floorTop + r.h + 0.6;
    const c = this.riceObj.position;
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
    const [rx, rz] = cornerNear(r.x1, r.z1); // 手前右：大きさ
    const [hx, hz] = cornerNear(r.x0, r.z1); // 手前左：高さ
    this.riceCorner.position.set(rx, top, rz);
    this.riceTop.position.set(hx, top, hz);
    this.riceMove.position.set(c.x, top, c.z);
  }

  /** つまみかごはん本体を触ったか */
  private riceGrab(e: PointerEvent): boolean {
    if (!this.rice) return false;
    const rect = this.canvas.getBoundingClientRect();
    const near = (o: THREE.Object3D) => {
      const v = o.getWorldPosition(new THREE.Vector3()).project(this.stage.camera);
      const sx = rect.left + ((v.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - v.y) / 2) * rect.height;
      return Math.hypot(sx - e.clientX, sy - e.clientY);
    };
    let kind: 'corner' | 'height' | 'move' | null = null;
    const dc = near(this.riceCorner);
    const dh = near(this.riceTop);
    const dm = near(this.riceMove);
    const dmin = Math.min(dc, dh, dm);
    if (dmin < 36) kind = dmin === dc ? 'corner' : dmin === dh ? 'height' : 'move';
    else {
      this.raycaster.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        this.stage.camera,
      );
      if (this.raycaster.intersectObject(this.riceObj, true).length) kind = 'move';
    }
    if (!kind) return false;
    const hit = this.pointerOnPlane(e, this.bento.floorTop + this.rice.h);
    this.riceDrag = {
      kind,
      start: { ...this.rice },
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
    return this.pointerRay(e).intersectPlane(plane, new THREE.Vector3());
  }

  private moveRiceDrag(e: PointerEvent): void {
    const d = this.riceDrag;
    if (!d) return;
    const s0 = d.start;
    if (d.kind === 'height') {
      // 上にドラッグで高く、下で低く（0.5cm 刻み）
      const h = Math.round((s0.h + (d.y - e.clientY) * 0.04) * 2) / 2;
      this.setRice({ ...s0, h }, false);
      return;
    }
    const p = this.pointerOnPlane(e, this.bento.floorTop + s0.h);
    if (!p) return;
    if (d.kind === 'corner') {
      // 反対側の角は動かさずに、手前右の角を指に合わせる
      this.setRice({ ...s0, x1: p.x, z1: p.z }, false);
    } else {
      const b = this.bento.bounds;
      const w = s0.x1 - s0.x0;
      const dd = s0.z1 - s0.z0;
      const x0 = THREE.MathUtils.clamp(s0.x0 + p.x - d.px, b.minX, b.maxX - w);
      const z0 = THREE.MathUtils.clamp(s0.z0 + p.z - d.pz, b.minZ, b.maxZ - dd);
      this.setRice({ ...s0, x0, x1: x0 + w, z0, z1: z0 + dd }, false);
    }
  }

  private endRiceDrag(): void {
    if (!this.riceDrag || !this.rice) return;
    this.riceDrag = null;
    this.setRice(this.rice, true);
    sfx.squish();
    const t = this.riceObj.position;
    this.fx.pop(t.x, this.bento.floorTop + this.rice.h, t.z, 0.5);
  }

  /** ごはんの大きさ（横・奥行き・高さ cm） */
  get riceSize(): { x: number; z: number; h: number } | null {
    const r = this.rice;
    if (!r) return null;
    return { x: r.x1 - r.x0, z: r.z1 - r.z0, h: r.h };
  }

  // ---------- ソース（なぞってかける）・薬味（散らす） ----------

  private stroke: {
    def: FoodDef;
    last: THREE.Vector3 | null;
    travel: number;
    /** 薬味の粒 */
    pieces: DecoPart[];
    soundT: number;
    /** ソースの帯：くっつく物が変わるごとに 1 本（点と法線はくっつく物の座標） */
    runs: SauceRun[];
    seed: number;
  } | null = null;
  /** 注いだあと、まだ広がっている水たまり（カレー） */
  private pools: SauceRun[] = [];
  private downRay = new CANNON.RaycastResult();

  /** 当たった物の見た目（ソースはこの子にして、一緒に動くようにする） */
  private decoParent(body: CANNON.Body | null): THREE.Object3D {
    if (!body) return this.stage.scene;
    const p = this.placed.find((q) => q.body === body);
    if (p) return p.obj;
    if (this.riceItem && this.riceItem.body === body) return this.riceObj;
    if (this.bento.bodies.includes(body)) return this.bento.group;
    return this.stage.scene;
  }

  /** (x, z) の真下にある表面（上から順に最初に当たる所） */
  private surfaceAt(x: number, z: number, fromY: number) {
    const hit = this.world.raycastClosest(
      new CANNON.Vec3(x, fromY, z),
      new CANNON.Vec3(x, -2, z),
      { skipBackfaces: true },
      this.downRay,
    );
    if (!hit) return null;
    const h = this.downRay.hitPointWorld;
    const n = this.downRay.hitNormalWorld;
    return {
      pos: new THREE.Vector3(h.x, h.y, h.z),
      normal: new THREE.Vector3(n.x, n.y, n.z),
      body: this.downRay.body,
    };
  }

  /** しずく・粒を 1 つ、表面に沿わせて置く */
  private addPiece(
    def: FoodDef,
    hit: { pos: THREE.Vector3; normal: THREE.Vector3; body: CANNON.Body | null },
    variant: number,
    yaw: number,
    lift: number,
  ): void {
    const st = this.stroke;
    if (!st) return;
    const parent = this.decoParent(hit.body);
    const mesh = new THREE.Mesh(toppingPiece(def.id, variant), toppingMaterial(def.id));
    mesh.castShadow = true;
    const q = new THREE.Quaternion()
      .setFromUnitVectors(new THREE.Vector3(0, 1, 0), hit.normal.normalize())
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    const world = new THREE.Matrix4().compose(
      hit.pos.clone().addScaledVector(hit.normal, lift),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    parent.updateMatrixWorld(true);
    const local = parent.matrixWorld.clone().invert().multiply(world);
    local.decompose(mesh.position, mesh.quaternion, mesh.scale);
    parent.add(mesh);
    st.pieces.push({ mesh, parent });
  }

  private startStroke(e: PointerEvent): void {
    const def = this.selected;
    if (!def) return;
    this.stroke = {
      def,
      last: null,
      travel: 0,
      pieces: [],
      soundT: 0,
      runs: [],
      seed: Math.random() * 10,
    };
    this.moveStroke(e);
  }

  private moveStroke(e: PointerEvent): void {
    const st = this.stroke;
    if (!st) return;
    const at = this.pointerHit(e);
    if (!at) return;
    const P = new THREE.Vector3(at.x, at.y, at.z);
    const style = TOPPING_STYLE[st.def.id];
    const MAX = style.kind === 'sauce' ? 400 : 900;
    if (st.pieces.length >= MAX) return;
    if (style.pool) {
      // 注ぐ：指の下へ注ぎ口を動かす（注ぐ量は押している時間で増える）
      const hit = this.surfaceAt(P.x, P.z, P.y + 3);
      if (hit) this.addPourPoint(hit);
      st.last = P;
      return;
    }
    if (style.kind === 'sauce') {
      // 指のあとを一定の間隔でたどり、真下の表面にしずくを置く
      const from = st.last ?? P;
      const d = st.last ? from.distanceTo(P) : 0;
      const steps = st.last ? Math.floor(d / style.spacing) : 1;
      let dirty = false;
      for (let i = 1; i <= steps; i++) {
        const q = st.last ? from.clone().lerp(P, i / steps) : P;
        const hit = this.surfaceAt(q.x, q.z, q.y + 3);
        if (hit && this.addSaucePoint(hit)) dirty = true;
      }
      if (dirty) this.rebuildSauce();
      if (steps > 0 || !st.last) st.last = P;
      st.soundT += d;
      if (!st.last || st.soundT > 0.8) {
        st.soundT = 0;
        sfx.squeeze();
      }
    } else {
      // 指の下と、なぞった道に沿って、パラパラ散らす
      st.travel += st.last ? st.last.distanceTo(P) : Infinity;
      st.last = P;
      if (st.travel < style.spread * 0.7) return;
      st.travel = 0;
      for (let i = 0; i < style.count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * style.spread;
        const hit = this.surfaceAt(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r, P.y + 4);
        if (hit) this.addPiece(st.def, hit, i, Math.random() * Math.PI * 2, style.r * 0.25);
      }
      sfx.shake();
    }
  }

  /** なぞり終わり：細かいしずくを 1 つにまとめて軽くし、「戻す」の 1 回分にする */
  /** ソースの帯に点を 1 つ足す（くっつく物の座標に直して覚える） */
  private addSaucePoint(hit: {
    pos: THREE.Vector3;
    normal: THREE.Vector3;
    body: CANNON.Body | null;
  }): boolean {
    const st = this.stroke;
    if (!st) return false;
    const total = st.runs.reduce((a, r) => a + r.pts.length, 0);
    if (total >= 400) return false;
    const parent = this.decoParent(hit.body);
    parent.updateMatrixWorld(true);
    const inv = parent.matrixWorld.clone().invert();
    const local = hit.pos.clone().applyMatrix4(inv);
    const n = hit.normal.clone().transformDirection(inv);
    let run = st.runs[st.runs.length - 1];
    if (!run || run.parent !== parent) {
      run = this.newRun(parent);
      st.runs.push(run);
    }
    const lastPt = run.pts[run.pts.length - 1];
    if (lastPt && lastPt.distanceTo(local) < 0.03) return false;
    run.pts.push(local);
    run.ns.push(n);
    return true;
  }

  private newRun(parent: THREE.Object3D): SauceRun {
    const st = this.stroke!;
    return {
      def: st.def,
      seed: st.seed + st.runs.length,
      parent,
      pts: [],
      ns: [],
      mesh: null,
      amt: [],
      rad: [],
      cap: [],
      builtAt: -1,
    };
  }

  /** 伸びている帯（いちばん新しい 1 本）を作り直す */
  private rebuildSauce(run = this.stroke?.runs[this.stroke.runs.length - 1]): void {
    if (!run || !run.pts.length) return;
    const geo = TOPPING_STYLE[run.def.id].pool
      ? saucePool(run.def.id, run.pts, run.ns, run.seed, run.rad)
      : sauceRibbon(run.def.id, run.pts, run.ns, run.seed);
    run.builtAt = this.time;
    if (run.mesh) {
      run.mesh.geometry.dispose();
      run.mesh.geometry = geo;
    } else {
      run.mesh = new THREE.Mesh(geo, toppingMaterial(run.def.id));
      run.mesh.castShadow = true;
      run.parent.add(run.mesh);
    }
  }

  // ---------- 注ぐ（カレー） ----------

  /** 注ぎ口を指の下へ。前の点から離れたら新しい注ぎ口を作る */
  private addPourPoint(hit: {
    pos: THREE.Vector3;
    normal: THREE.Vector3;
    body: CANNON.Body | null;
  }): void {
    const st = this.stroke;
    if (!st) return;
    const style = TOPPING_STYLE[st.def.id];
    if (st.runs.reduce((a, r) => a + r.pts.length, 0) >= 160) return;
    const parent = this.decoParent(hit.body);
    parent.updateMatrixWorld(true);
    const inv = parent.matrixWorld.clone().invert();
    const local = hit.pos.clone().applyMatrix4(inv);
    let run = st.runs[st.runs.length - 1];
    if (!run || run.parent !== parent) {
      run = this.newRun(parent);
      st.runs.push(run);
      this.pools.push(run);
    }
    const last = run.pts[run.pts.length - 1];
    if (last && last.distanceTo(local) < style.r * 0.5) return;
    run.pts.push(local);
    run.ns.push(hit.normal.clone().transformDirection(inv));
    run.amt.push(0);
    run.rad.push(0.12);
    run.cap.push(this.pourCap(hit, parent));
    this.rebuildSauce(run);
  }

  /** 注いだ所から、同じ物の上で平らに続く広さ（段差や別の物にぶつかるまで） */
  private pourCap(hit: { pos: THREE.Vector3 }, parent: THREE.Object3D): number {
    const MAX = 2.4;
    const p = hit.pos;
    for (let r = 0.35; r <= MAX; r += 0.25) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const h = this.surfaceAt(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, p.y + 1.5);
        if (!h || this.decoParent(h.body) !== parent || Math.abs(h.pos.y - p.y) > 0.45) {
          return Math.max(0.35, r - 0.1);
        }
      }
    }
    return MAX;
  }

  /** 押している間は注ぎ口に注ぎ足し、注いだ分だけじわっと広げる */
  private updatePour(dt: number): void {
    const st = this.stroke;
    if (st && TOPPING_STYLE[st.def.id].pool) {
      const run = st.runs[st.runs.length - 1];
      if (run && run.amt.length) {
        run.amt[run.amt.length - 1] += dt;
        st.soundT += dt;
        if (st.soundT > 0.32) {
          st.soundT = 0;
          sfx.squeeze();
        }
      }
    }
    this.pools = this.pools.filter((run) => {
      let moving = false;
      for (let i = 0; i < run.rad.length; i++) {
        const target = Math.min(run.cap[i], 0.45 + 0.85 * Math.sqrt(run.amt[i]));
        const d = target - run.rad[i];
        if (d > 0.004) {
          // 液体らしく、はじめは速く、だんだんゆっくり広がる
          run.rad[i] += d * Math.min(1, dt * 3.2);
          moving = true;
        }
      }
      if (moving && this.time - run.builtAt > 1 / 30) this.rebuildSauce(run);
      const pouring = !!st && st.runs.includes(run);
      return moving || pouring;
    });
  }

  private endStroke(): void {
    const st = this.stroke;
    this.stroke = null;
    if (!st) return;
    if (st.runs.length) {
      // ソース：帯がそのまま 1 回分
      const parts = st.runs.filter((r) => r.mesh).map((r) => ({ mesh: r.mesh!, parent: r.parent }));
      if (parts.length) {
        this.history.push({ kind: 'deco', def: st.def, parts });
        this.redoStack = [];
        this.onChange?.();
      }
      return;
    }
    if (!st.pieces.length) return;
    const byParent = new Map<THREE.Object3D, THREE.Mesh[]>();
    for (const pt of st.pieces) {
      const list = byParent.get(pt.parent) ?? [];
      list.push(pt.mesh);
      byParent.set(pt.parent, list);
    }
    const parts: DecoPart[] = [];
    for (const [parent, meshes] of byParent) {
      const geos = meshes.map((m) => {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        return g.applyMatrix4(m.matrix);
      });
      for (const m of meshes) parent.remove(m);
      const merged = new THREE.Mesh(mergeGeometries(geos), toppingMaterial(st.def.id));
      merged.castShadow = true;
      parent.add(merged);
      parts.push({ mesh: merged, parent });
    }
    this.history.push({ kind: 'deco', def: st.def, parts });
    this.redoStack = [];
    this.onChange?.();
  }

  /** 開発用：カメラを即座に目標へ */
  snapCamera(): void {
    Object.assign(this.cam, this.camGoal);
  }
}

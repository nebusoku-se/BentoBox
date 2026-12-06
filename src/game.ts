import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG } from './config';
import { createStage, type Stage } from './scene';
import { BOXES, buildBento, disposeBento, type Bento } from './boxes';
import { makeBody, type FoodDef } from './foods';
import * as sfx from './audio';
import type { ItemState, ScoreInput } from './scoring';

export type Mode = 'title' | 'play' | 'shoot' | 'result';

interface Placed {
  def: FoodDef;
  obj: THREE.Object3D;
  body: CANNON.Body;
  lastSound: number;
  lastRoll: number;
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

  private ghost: THREE.Object3D | null = null;
  private ghostBaseY = 0;
  private ghostXZ: { x: number; z: number } | null = null;
  private yawStep = 0;
  private tilted = false;
  private marker: THREE.Mesh;
  private foodMat = new CANNON.Material('food');
  private boxMat = new CANNON.Material('box');
  private cam: Cam = { yaw: 0, pitch: TITLE_PITCH, dist: 60 };
  private camGoal: Cam = { yaw: 0, pitch: TITLE_PITCH, dist: 60 };
  private time = 0;
  private physicsOn = true;
  private shootT = -1;
  private drag: { id: number; x: number; y: number; kind: 'cam' | 'place' } | null = null;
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
    this.bento.group.rotation.y = 0;
    this.camGoal.yaw = 0;
    this.camGoal.pitch = CONFIG.cameraPitch;
    this.updateCamGoal();
  }

  toTitle(): void {
    this.select(null);
    this.clearFoods();
    this.mode = 'title';
    this.physicsOn = true;
    this.camGoal.yaw = 0;
    this.camGoal.pitch = TITLE_PITCH;
    this.updateCamGoal();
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
    this.camGoal.yaw = SHOT.yaw;
    this.camGoal.pitch = SHOT.pitch;
    this.updateCamGoal();
    this.camGoal.dist *= 0.95;
    return true;
  }

  // ---------- 食材の操作 ----------

  select(def: FoodDef | null): void {
    if (this.ghost) {
      this.ghost.removeFromParent();
      this.ghost = null;
    }
    this.selected = def;
    this.marker.visible = false;
    if (!def) return;
    this.ghost = def.build();
    this.ghost.visible = false;
    this.stage.scene.add(this.ghost);
    if (this.ghostXZ && this.lastPointerMouse) this.placeGhost(this.ghostXZ.x, this.ghostXZ.z);
  }

  rotate(): void {
    this.yawStep = (this.yawStep + 1) % 8;
    sfx.click();
    if (this.ghost?.visible && this.ghostXZ) this.placeGhost(this.ghostXZ.x, this.ghostXZ.z);
  }

  tilt(): void {
    this.tilted = !this.tilted;
    sfx.click();
    if (this.ghost?.visible && this.ghostXZ) this.placeGhost(this.ghostXZ.x, this.ghostXZ.z);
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
    this.placeGhost(x, z);
    const ok = this.drop();
    this.yawStep = prev.yaw;
    this.tilted = prev.tilt;
    this.select(prev.sel);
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
    g.position.set(0, 0, 0);
    g.quaternion.copy(this.ghostQuat());
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g);
    const hx = Math.max(-bb.min.x, bb.max.x) * 0.8;
    const hz = Math.max(-bb.min.z, bb.max.z) * 0.8;
    let top = 0;
    let center = 0;
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 0, 1]) {
        const y = this.surfaceY(x + sx * hx, z + sz * hz);
        top = Math.max(top, y);
        if (sx === 0 && sz === 0) center = y;
      }
    }
    this.ghostBaseY = top - bb.min.y + CONFIG.dropClearance;
    g.position.set(x, this.ghostBaseY, z);
    g.visible = true;
    this.ghostXZ = { x, z };
    this.marker.position.set(x, center + 0.08, z);
    this.marker.scale.setScalar(Math.max(Math.max(hx, hz) / 0.8, 0.9));
    this.marker.visible = true;
  }

  private drop(): boolean {
    const g = this.ghost;
    const def = this.selected;
    if (!g || !def || !g.visible || this.mode !== 'play') return false;
    if (this.full) return false;
    const body = makeBody(def, this.foodMat);
    body.position.set(g.position.x, this.ghostBaseY, g.position.z);
    const q = this.ghostQuat();
    body.quaternion.set(q.x, q.y, q.z, q.w);
    body.velocity.set(0, -6, 0);
    this.world.addBody(body);
    const p: Placed = { def, obj: g, body, lastSound: -1, lastRoll: 0 };
    body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v > 1.2 && this.time - p.lastSound > 0.09) {
        p.lastSound = this.time;
        sfx.pop(def.pitch, Math.min(1, v / 14));
      }
    });
    this.placed.push(p);
    // 次のゴースト
    this.ghost = def.build();
    this.ghost.visible = false;
    this.stage.scene.add(this.ghost);
    this.marker.visible = false;
    this.onChange?.();
    return true;
  }

  private removePlaced(p: Placed): void {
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

  private lastPointerMouse = false;

  private bindPointer(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'play' || this.drag) return;
      c.setPointerCapture(e.pointerId);
      this.lastPointerMouse = e.pointerType === 'mouse';
      if (e.button === 2) return;
      this.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        kind: this.selected ? 'place' : 'cam',
      };
      if (this.selected) this.pointerToGhost(e);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.mode !== 'play') return;
      this.lastPointerMouse = e.pointerType === 'mouse';
      if (this.drag && this.drag.id === e.pointerId) {
        if (this.drag.kind === 'cam') {
          const dx = e.clientX - this.drag.x;
          const dy = e.clientY - this.drag.y;
          this.camGoal.yaw = THREE.MathUtils.clamp(this.camGoal.yaw - dx * 0.006, -0.7, 0.7);
          this.camGoal.pitch = THREE.MathUtils.clamp(this.camGoal.pitch + dy * 0.005, 0.5, 1.4);
          this.drag.x = e.clientX;
          this.drag.y = e.clientY;
        } else {
          this.pointerToGhost(e);
        }
      } else if (!this.drag && e.pointerType === 'mouse' && this.selected) {
        this.pointerToGhost(e);
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.drag || this.drag.id !== e.pointerId) return;
      const kind = this.drag.kind;
      this.drag = null;
      if (kind === 'place' && e.type === 'pointerup') {
        if (this.drop()) {
          if (e.pointerType === 'mouse') this.pointerToGhost(e);
        }
      }
      if (e.pointerType !== 'mouse' && this.ghost) {
        this.ghost.visible = false;
        this.marker.visible = false;
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.drag && this.ghost) {
        this.ghost.visible = false;
        this.marker.visible = false;
      }
    });
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.mode === 'play' && this.selected) this.rotate();
    });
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

  private capture(): HTMLCanvasElement {
    const r = this.stage.renderer;
    const { w, h } = CONFIG.photoSize;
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
    if (this.mode === 'title') this.bento.group.rotation.y += dt * 0.45;

    if (this.physicsOn) {
      this.world.step(CONFIG.fixedStep, dt, CONFIG.maxSubSteps);
    }
    for (const p of this.placed) {
      const b = p.body;
      p.obj.position.set(b.position.x, b.position.y, b.position.z);
      p.obj.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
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

    if (this.ghost?.visible) {
      this.ghost.position.y = this.ghostBaseY + Math.sin(this.time * 5) * 0.15;
      const m = this.marker.material as THREE.MeshBasicMaterial;
      m.opacity = 0.6 + Math.sin(this.time * 6) * 0.25;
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
      if (this.shootT > 1.1) {
        this.mode = 'result';
        const photo = this.capture();
        this.onShot?.(photo);
      }
    }
  }

  /** 開発用：カメラを即座に目標へ */
  snapCamera(): void {
    Object.assign(this.cam, this.camGoal);
  }
}

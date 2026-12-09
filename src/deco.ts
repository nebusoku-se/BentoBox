// ソース（なぞってかける・注ぐ）と薬味（パラパラ散らす）の道具
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FoodDef } from './foods';
import { TOPPING_STYLE, toppingMaterial, toppingPiece } from './foods/toppings';
import { saucePool, sauceRibbon } from './foods/sauceShape';
import * as sfx from './audio';

/** ソース・薬味 1 回分の見た目（くっついた食材などの子になる） */
export type DecoPart = { mesh: THREE.Mesh; parent: THREE.Object3D };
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
/** 上から当てた表面（位置・外向き法線・当たった物） */
export type SurfaceHit = { pos: THREE.Vector3; normal: THREE.Vector3; body: CANNON.Body | null };

/** ソース・薬味の道具が Game から借りるもの */
export interface DecoHost {
  readonly world: CANNON.World;
  time(): number;
  /** 当たった物の見た目（ソースはこの子にして、一緒に動くようにする） */
  decoParent(body: CANNON.Body | null): THREE.Object3D;
  pointerHit(e: PointerEvent): { x: number; y: number; z: number } | null;
  /** なぞり 1 回分ができあがった（「戻す」の 1 回分として記録する） */
  commit(def: FoodDef, parts: DecoPart[]): void;
}

export class DecoTool {
  private host: DecoHost;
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

  constructor(host: DecoHost) {
    this.host = host;
  }

  /** 箱ごと片づけるとき（広がり途中の水たまりも止める） */
  clear(): void {
    this.stroke = null;
    this.pools = [];
  }

  /** (x, z) の真下にある表面（上から順に最初に当たる所） */
  private surfaceAt(x: number, z: number, fromY: number): SurfaceHit | null {
    const hit = this.host.world.raycastClosest(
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
    hit: SurfaceHit,
    variant: number,
    yaw: number,
    lift: number,
  ): void {
    const st = this.stroke;
    if (!st) return;
    const parent = this.host.decoParent(hit.body);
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

  /** なぞり始め（def はソースか薬味） */
  start(def: FoodDef, e: PointerEvent): void {
    this.stroke = {
      def,
      last: null,
      travel: 0,
      pieces: [],
      soundT: 0,
      runs: [],
      seed: Math.random() * 10,
    };
    this.move(e);
  }

  move(e: PointerEvent): void {
    const st = this.stroke;
    if (!st) return;
    const at = this.host.pointerHit(e);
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

  /** ソースの帯に点を 1 つ足す（くっつく物の座標に直して覚える） */
  private addSaucePoint(hit: SurfaceHit): boolean {
    const st = this.stroke;
    if (!st) return false;
    const total = st.runs.reduce((a, r) => a + r.pts.length, 0);
    if (total >= 400) return false;
    const parent = this.host.decoParent(hit.body);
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
    const style = TOPPING_STYLE[run.def.id];
    const geo = style.pool
      ? saucePool(style, run.pts, run.ns, run.seed, run.rad)
      : sauceRibbon(style, run.pts, run.ns, run.seed);
    run.builtAt = this.host.time();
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
  private addPourPoint(hit: SurfaceHit): void {
    const st = this.stroke;
    if (!st) return;
    const style = TOPPING_STYLE[st.def.id];
    if (st.runs.reduce((a, r) => a + r.pts.length, 0) >= 160) return;
    const parent = this.host.decoParent(hit.body);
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
        if (!h || this.host.decoParent(h.body) !== parent || Math.abs(h.pos.y - p.y) > 0.45) {
          return Math.max(0.35, r - 0.1);
        }
      }
    }
    return MAX;
  }

  /** 毎フレーム：押している間は注ぎ口に注ぎ足し、注いだ分だけじわっと広げる */
  update(dt: number): void {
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
      if (moving && this.host.time() - run.builtAt > 1 / 30) this.rebuildSauce(run);
      const pouring = !!st && st.runs.includes(run);
      return moving || pouring;
    });
  }

  /** なぞり終わり：ソースは帯がそのまま、薬味は粒を 1 つにまとめて軽くし、「戻す」の 1 回分にする */
  end(): void {
    const st = this.stroke;
    this.stroke = null;
    if (!st) return;
    if (st.runs.length) {
      // ソース：帯がそのまま 1 回分
      const parts = st.runs.filter((r) => r.mesh).map((r) => ({ mesh: r.mesh!, parent: r.parent }));
      if (parts.length) this.host.commit(st.def, parts);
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
    this.host.commit(st.def, parts);
  }
}

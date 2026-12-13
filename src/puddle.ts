// 注いで流れ広がるソース（カレー）。
// 注いだ所から、同じ物の平らな面をつたって低い方・近い方から順に埋めていく。
// 段差（仕切り・フチ）や別の食材の所には入らないので、空いたすき間を埋めるように広がる。
import * as THREE from 'three';
import type * as CANNON from 'cannon-es';
import type { ToppingStyle } from './foods/toppings';

/** 上から当てた表面 */
type Hit = { pos: THREE.Vector3; normal: THREE.Vector3; body: CANNON.Body | null };

export interface PuddleHost {
  /** (x, z) の真上から当てた、いちばん上の表面 */
  surface(x: number, z: number): Hit | null;
  /** 当たった物の見た目（くっつく物） */
  parentOf(body: CANNON.Body | null): THREE.Object3D;
}

/** 1 秒あたりに広がる面積（cm²）。弁当箱のすき間が 2〜3 秒で埋まるくらい */
const FLOW = 42;
/** となりのマスへ流れられる段差（cm） */
const STEP = 0.3;
/** 注いだ所の高さから、これ以上高い・低い所へは流れない（壁の丸みを這い上がらない） */
const RISE = 0.4;
/** 壁などの中へ液面をのばすマス数 */
const WET = 2;
const UNKNOWN = -1;
const BLOCKED = -2;

/** 小さな二分ヒープ（コストの小さい順に取り出す） */
class Heap {
  private cost: number[] = [];
  private idx: number[] = [];
  get size(): number {
    return this.idx.length;
  }
  push(i: number, c: number): void {
    this.cost.push(c);
    this.idx.push(i);
    let k = this.idx.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.cost[p] <= this.cost[k]) break;
      this.swap(k, p);
      k = p;
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.idx[0], this.cost[0]];
    const lc = this.cost.pop()!;
    const li = this.idx.pop()!;
    if (this.idx.length) {
      this.cost[0] = lc;
      this.idx[0] = li;
      let k = 0;
      for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < this.idx.length && this.cost[l] < this.cost[m]) m = l;
        if (r < this.idx.length && this.cost[r] < this.cost[m]) m = r;
        if (m === k) break;
        this.swap(k, m);
        k = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    [this.cost[a], this.cost[b]] = [this.cost[b], this.cost[a]];
    [this.idx[a], this.idx[b]] = [this.idx[b], this.idx[a]];
  }
}

export class Puddle {
  readonly parent: THREE.Object3D;
  mesh: THREE.Mesh | null = null;
  /** 注いだ量（マスの数で数える）と、いま見えている量 */
  private volume = 0;
  private shown = 0;
  private filledCount = 0;
  private x0: number;
  private z0: number;
  private cell: number;
  private nx: number;
  private nz: number;
  /** マスごとの表面の高さ（UNKNOWN：まだ調べていない、BLOCKED：入れない） */
  private h: Float32Array;
  /** マスの真上から当てた表面の高さ（入れない所も。当たらなければ NaN） */
  private top: Float32Array;
  private filled: Uint8Array;
  private best: Float64Array;
  private heap = new Heap();
  private lo = [Infinity, Infinity];
  private hi = [-Infinity, -Infinity];
  private host: PuddleHost;
  private style: ToppingStyle;
  private seed: number;
  private dirty = false;
  private material: THREE.Material;
  /** 注いだ所の表面の高さ */
  private h0: number;

  constructor(
    host: PuddleHost,
    style: ToppingStyle,
    material: THREE.Material,
    hit: Hit,
    seed: number,
  ) {
    this.host = host;
    this.style = style;
    this.material = material;
    this.h0 = hit.pos.y;
    this.seed = seed;
    this.parent = host.parentOf(hit.body);
    // 調べる範囲：くっつく物の広さ（大きすぎる時は注いだ所のまわりだけ）
    const box = new THREE.Box3().setFromObject(this.parent);
    const R = 12;
    let minX = Math.max(box.min.x, hit.pos.x - R);
    let maxX = Math.min(box.max.x, hit.pos.x + R);
    let minZ = Math.max(box.min.z, hit.pos.z - R);
    let maxZ = Math.min(box.max.z, hit.pos.z + R);
    if (!(maxX > minX && maxZ > minZ)) {
      minX = hit.pos.x - 3;
      maxX = hit.pos.x + 3;
      minZ = hit.pos.z - 3;
      maxZ = hit.pos.z + 3;
    }
    this.cell = Math.max(0.2, Math.max(maxX - minX, maxZ - minZ) / 80);
    this.x0 = minX;
    this.z0 = minZ;
    this.nx = Math.max(1, Math.ceil((maxX - minX) / this.cell));
    this.nz = Math.max(1, Math.ceil((maxZ - minZ) / this.cell));
    const n = this.nx * this.nz;
    this.h = new Float32Array(n).fill(UNKNOWN);
    this.top = new Float32Array(n).fill(NaN);
    this.filled = new Uint8Array(n);
    this.best = new Float64Array(n).fill(Infinity);
    this.addSource(hit.pos.x, hit.pos.z);
    // 注いだ瞬間に、注ぎ口のまわりだけ埋めておく（すぐ離しても 1 回分になるように）
    this.volume = this.shown = 3;
    this.update(0);
  }

  /** 注ぎ口を足す（指を動かしたとき） */
  addSource(x: number, z: number): void {
    const i = Math.floor((x - this.x0) / this.cell);
    const k = Math.floor((z - this.z0) / this.cell);
    if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) return;
    const c = k * this.nx + i;
    if (this.height(c) === BLOCKED) return;
    if (this.best[c] > 0) {
      this.best[c] = 0;
      this.heap.push(c, 0);
    }
  }

  /** 押している間に注ぎ足す */
  pour(dt: number): void {
    this.volume += (FLOW * dt) / (this.cell * this.cell);
  }

  /** 見えている量を注いだ量へ近づける。形が変わったら true */
  update(dt: number): boolean {
    this.shown += (this.volume - this.shown) * Math.min(1, dt * 9);
    while (this.filledCount < this.shown && this.heap.size) {
      const [c, cost] = this.heap.pop();
      if (this.filled[c] || cost > this.best[c]) continue;
      this.fill(c, cost);
    }
    const d = this.dirty;
    this.dirty = false;
    return d;
  }

  /** まだ広がっている途中か（注ぎ終わったあとも少し流れ続ける） */
  get flowing(): boolean {
    return this.filledCount < this.volume - 0.5 && this.heap.size > 0;
  }

  get empty(): boolean {
    return this.filledCount === 0;
  }

  /** 埋まっている面積（cm²） */
  get area(): number {
    return this.filledCount * this.cell * this.cell;
  }

  private height(c: number): number {
    if (this.h[c] !== UNKNOWN) return this.h[c];
    const i = c % this.nx;
    const k = (c - i) / this.nx;
    const hit = this.host.surface(this.x0 + (i + 0.5) * this.cell, this.z0 + (k + 0.5) * this.cell);
    if (hit) this.top[c] = hit.pos.y;
    const ok = hit && hit.normal.y > 0.7 && this.host.parentOf(hit.body) === this.parent;
    this.h[c] = ok ? hit.pos.y : BLOCKED;
    return this.h[c];
  }

  /** 1 マス埋めて、となりへ流れる候補を足す（流れる距離にむらを付けて、ふちを自然に） */
  private fill(c: number, cost: number): void {
    this.filled[c] = 1;
    this.filledCount++;
    this.dirty = true;
    const i = c % this.nx;
    const k = (c - i) / this.nx;
    this.lo[0] = Math.min(this.lo[0], i);
    this.lo[1] = Math.min(this.lo[1], k);
    this.hi[0] = Math.max(this.hi[0], i);
    this.hi[1] = Math.max(this.hi[1], k);
    const hc = this.h[c];
    for (let dk = -1; dk <= 1; dk++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dk) continue;
        const ii = i + di;
        const kk = k + dk;
        if (ii < 0 || kk < 0 || ii >= this.nx || kk >= this.nz) continue;
        const n = kk * this.nx + ii;
        if (this.filled[n]) continue;
        const hn = this.height(n);
        if (hn === BLOCKED || Math.abs(hn - hc) > STEP || Math.abs(hn - this.h0) > RISE) continue;
        const r = Math.sin(n * 12.9898 + this.seed * 78.233) * 43758.5453;
        const noise = r - Math.floor(r);
        const step = (di && dk ? 1.414 : 1) * (1 + 0.35 * noise);
        // 低い方へ流れやすく
        const nc = cost + step + (hn - hc) * 4;
        if (nc < this.best[n]) {
          this.best[n] = nc;
          this.heap.push(n, nc);
        }
      }
    }
  }

  /**
   * 液面が届くマス。埋まったマスに加えて、となりの壁・仕切り・食材など
   * 液面より高い物の所まで、液面をそのまま平らにのばす（物の中に隠れるので、
   * 見えるふちはマス目ではなく、物の形どおりになる）
   */
  private wet(): { occ: Uint8Array; lvl: Float32Array } {
    const { nx, nz } = this;
    const occ = this.filled.slice();
    const lvl = new Float32Array(this.h.length).fill(NaN);
    for (let c = 0; c < occ.length; c++) if (occ[c]) lvl[c] = this.h[c];
    const i0 = Math.max(0, this.lo[0] - WET);
    const k0 = Math.max(0, this.lo[1] - WET);
    const i1 = Math.min(nx - 1, this.hi[0] + WET);
    const k1 = Math.min(nz - 1, this.hi[1] + WET);
    for (let pass = 0; pass < WET; pass++) {
      const add: number[] = [];
      for (let k = k0; k <= k1; k++) {
        for (let i = i0; i <= i1; i++) {
          const c = k * nx + i;
          if (occ[c]) continue;
          let L = -Infinity;
          for (let dk = -1; dk <= 1; dk++) {
            for (let di = -1; di <= 1; di++) {
              const ii = i + di;
              const kk = k + dk;
              if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
              const n = kk * nx + ii;
              if (occ[n]) L = Math.max(L, lvl[n]);
            }
          }
          if (L === -Infinity) continue;
          this.height(c);
          if (this.top[c] > L + 0.1) add.push(c, L);
        }
      }
      for (let j = 0; j < add.length; j += 2) {
        occ[add[j]] = 1;
        lvl[add[j]] = add[j + 1];
      }
    }
    return { occ, lvl };
  }

  /** 埋まったマスから、ふちのなめらかな液面の形を作る（くっつく物の座標で） */
  rebuild(): void {
    if (!this.filledCount) return;
    const { nx, nz, cell } = this;
    const { occ, lvl } = this.wet();
    const i0 = Math.max(0, this.lo[0] - 2 - WET);
    const k0 = Math.max(0, this.lo[1] - 2 - WET);
    const i1 = Math.min(nx, this.hi[0] + 3 + WET);
    const k1 = Math.min(nz, this.hi[1] + 3 + WET);
    const W = i1 - i0 + 1;
    const D = k1 - k0 + 1;
    // 角（頂点）の値：まわり 4 マスの埋まり具合を、さらに 3×3 でならす
    const raw = new Float32Array(W * D);
    const base = new Float32Array(W * D);
    for (let k = 0; k < D; k++) {
      for (let i = 0; i < W; i++) {
        let f = 0;
        let hs = 0;
        let hn = 0;
        for (const [di, dk] of [
          [-1, -1],
          [0, -1],
          [-1, 0],
          [0, 0],
        ]) {
          const ci = i0 + i + di;
          const ck = k0 + k + dk;
          if (ci < 0 || ck < 0 || ci >= nx || ck >= nz) continue;
          const c = ck * nx + ci;
          if (occ[c]) {
            f += 0.25;
            hs += lvl[c];
            hn++;
          } else if (this.h[c] > BLOCKED + 0.5 && this.h[c] !== UNKNOWN) {
            hs += this.h[c];
            hn++;
          }
        }
        raw[k * W + i] = f;
        base[k * W + i] = hn ? hs / hn : NaN;
      }
    }
    const f = new Float32Array(W * D);
    for (let k = 0; k < D; k++) {
      for (let i = 0; i < W; i++) {
        let s = 0;
        let n = 0;
        for (let dk = -1; dk <= 1; dk++) {
          for (let di = -1; di <= 1; di++) {
            const ii = i + di;
            const kk = k + dk;
            if (ii < 0 || kk < 0 || ii >= W || kk >= D) continue;
            s += raw[kk * W + ii] * (di || dk ? 1 : 2);
            n += di || dk ? 1 : 2;
          }
        }
        f[k * W + i] = s / n;
      }
    }
    // 頂点
    const H = this.style.r * this.style.flat * 2;
    const pos = new Float32Array(W * D * 3);
    const live = new Uint8Array(W * D);
    for (let k = 0; k < D; k++) {
      for (let i = 0; i < W; i++) {
        const v = k * W + i;
        live[v] = f[v] > 0.5 ? 1 : 0;
      }
    }
    for (let k = 0; k < D; k++) {
      for (let i = 0; i < W; i++) {
        const v = k * W + i;
        let x = this.x0 + (i0 + i) * cell;
        let z = this.z0 + (k0 + k) * cell;
        let y: number;
        if (live[v]) {
          const t = Math.min(1, (f[v] - 0.5) * 2);
          y = base[v] + H * Math.pow(t, 0.35) + H * 0.05;
        } else {
          // ふちの外の点は、となりの液面との境目まで引き寄せて表面の少し下へ
          let bv = -1;
          for (const [di, dk] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const ii = i + di;
            const kk = k + dk;
            if (ii < 0 || kk < 0 || ii >= W || kk >= D) continue;
            const n = kk * W + ii;
            if (live[n] && (bv < 0 || f[n] > f[bv])) bv = n;
          }
          const bh = Number.isNaN(base[v]) ? (bv >= 0 ? base[bv] : 0) : base[v];
          y = bh - 0.015;
          if (bv >= 0) {
            const t = (0.5 - f[v]) / Math.max(1e-4, f[bv] - f[v]);
            const bi = bv % W;
            const bk = (bv - bi) / W;
            x += (this.x0 + (i0 + bi) * cell - x) * t;
            z += (this.z0 + (k0 + bk) * cell - z) * t;
            y = (Number.isNaN(base[bv]) ? bh : base[bv]) - 0.015;
          }
        }
        pos.set([x, y, z], v * 3);
      }
    }
    const idx: number[] = [];
    for (let k = 0; k < D - 1; k++) {
      for (let i = 0; i < W - 1; i++) {
        const a = k * W + i;
        const b = a + 1;
        const c = a + W;
        const d = c + 1;
        if (!(live[a] || live[b] || live[c] || live[d])) continue;
        // 対角線は、ふちの向きに沿う方で切る（いつも同じ向きだと、斜めのふちが階段になる）
        const ad = live[a] === live[d] && live[b] !== live[c];
        const bc = live[b] === live[c] && live[a] !== live[d];
        const useAD = ad || (!bc && f[a] + f[d] > f[b] + f[c]);
        if (useAD) idx.push(a, c, d, a, d, b);
        else idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    // 世界の座標 → くっつく物の座標
    this.parent.updateMatrixWorld(true);
    g.applyMatrix4(this.parent.matrixWorld.clone().invert());
    g.computeVertexNormals();
    if (this.mesh) {
      this.mesh.geometry.dispose();
      this.mesh.geometry = g;
    } else {
      this.mesh = new THREE.Mesh(g, this.material);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.parent.add(this.mesh);
    }
  }
}

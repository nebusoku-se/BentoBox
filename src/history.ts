// 戻す・進む：置いた順の記録と、それを巻き戻す・やり直す処理
import type * as THREE from 'three';
import type * as CANNON from 'cannon-es';
import type { FoodDef } from './foods';
import type { DecoPart } from './deco';
import type { Placed } from './placed';

/** 置いた食材ひとつの位置と向き */
export type Pose = { p: Placed; pos: CANNON.Vec3; quat: CANNON.Quaternion };
/** others：置く・置き直す直前の、ほかの食材の位置（戻すとき、はじかれた食材も元へ戻す） */
export type Move = {
  kind: 'move';
  p: Placed;
  pos: CANNON.Vec3;
  quat: CANNON.Quaternion;
  others: Pose[];
};
/** トレイへ捨てた食材。pos・quat・others は捨てる前（やり直し用の記録では others が捨てた後） */
type Remove = Omit<Move, 'kind'> & { kind: 'remove' };
/** 全消し：消す前の食材とソース・履歴をまるごと持っておき、「戻す」で元に戻す */
type Wipe = { kind: 'reset'; placed: Placed[]; poses: Pose[]; history: Action[] };
export type Action =
  | { kind: 'food'; p: Placed; others: Pose[] }
  | { kind: 'deco'; def: FoodDef; parts: DecoPart[] }
  | Move
  | Remove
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
  | Remove
  | { kind: 'reset' };

/** 履歴が Game から借りるもの */
export interface HistoryHost {
  /** 箱に入っている食材 */
  placed(): Placed[];
  /** 全消し・その取り消しで、箱の中身を入れ替える */
  setPlaced(v: Placed[]): void;
  /** もう入らない */
  full(): boolean;
  /** 進む：外した食材を、新しい体で指定の位置に置き直す */
  revive(def: FoodDef, obj: THREE.Object3D, pos: CANNON.Vec3, quat: CANNON.Quaternion): Placed;
  /** 体を世界から、見た目を画面から外す */
  detach(p: Placed): void;
  /** detach した食材を、同じ体のまま世界と画面へ戻す */
  attach(p: Placed): void;
  /** 食材が外れた・動いたあと（みんなを起こし、押しつぶしたソースも置き直す） */
  wakeAll(): void;
  /** 広がり途中のソースなどを止める */
  stopDeco(): void;
}

export class History {
  /** 置いた順の記録（食材とソース・薬味） */
  actions: Action[] = [];
  /** 「戻す」で取り消したもの */
  private undone: RedoItem[] = [];
  private host: HistoryHost;

  constructor(host: HistoryHost) {
    this.host = host;
  }

  get canUndo(): boolean {
    return this.actions.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  /** いまの記録に残っているソース・薬味の部品 */
  decoParts(): DecoPart[] {
    const parts: DecoPart[] = [];
    for (const a of this.actions) if (a.kind === 'deco') parts.push(...a.parts);
    return parts;
  }

  /** 新しく何かをしたら、記録して「進む」はできなくする */
  record(a: Action): void {
    this.actions.push(a);
    this.undone = [];
  }

  /** p 以外の置いた食材の、いまの位置と向き */
  posesExcept(p: Placed | null): Pose[] {
    return this.host
      .placed()
      .filter((q) => q !== p)
      .map((q) => ({ p: q, pos: q.body.position.clone(), quat: q.body.quaternion.clone() }));
  }

  /** 箱ごと片づけたとき：ソースの見た目も外して、記録を空にする */
  clear(): void {
    for (const pt of this.decoParts()) pt.parent.remove(pt.mesh);
    this.actions = [];
    this.undone = [];
  }

  /** ひとつ戻す。戻せたら true */
  undo(): boolean {
    const a = this.actions.pop();
    if (!a) return false;
    const h = this.host;
    if (a.kind === 'reset') {
      this.restoreWipe(a);
      this.undone.push({ kind: 'reset' });
    } else if (a.kind === 'move') {
      const after = this.posesExcept(a.p);
      this.applyPoses(a.others);
      const back = this.swapMove(a);
      this.undone.push({ ...back, others: after });
    } else if (a.kind === 'remove') {
      const after = this.posesExcept(a.p);
      h.placed().push(a.p);
      h.attach(a.p);
      this.applyPoses([...a.others, a]);
      h.wakeAll();
      this.undone.push({ ...a, others: after });
    } else if (a.kind === 'food') {
      const i = h.placed().indexOf(a.p);
      if (i >= 0) h.placed().splice(i, 1);
      this.undone.push({
        kind: 'food',
        p: a.p,
        def: a.p.def,
        obj: a.p.obj,
        pos: a.p.body.position.clone(),
        quat: a.p.body.quaternion.clone(),
        others: this.posesExcept(a.p),
      });
      h.detach(a.p);
      this.applyPoses(a.others);
      h.wakeAll();
    } else {
      for (const pt of a.parts) pt.parent.remove(pt.mesh);
      this.undone.push(a);
    }
    return true;
  }

  /** 戻したものを、戻す前の位置・向きに置き直す（食材にかかったソースも一緒に戻る）。できたら true */
  redo(): boolean {
    const r = this.undone.pop();
    if (!r) return false;
    const h = this.host;
    if (r.kind === 'reset') {
      this.wipe();
    } else if (r.kind === 'move') {
      if (!h.placed().includes(r.p)) return false;
      const before = this.posesExcept(r.p);
      this.applyPoses(r.others);
      const back = this.swapMove(r);
      this.actions.push({ ...back, others: before });
    } else if (r.kind === 'remove') {
      const i = h.placed().indexOf(r.p);
      if (i < 0) return false;
      const before = this.posesExcept(r.p);
      const { position, quaternion } = r.p.body;
      this.actions.push({
        ...r,
        pos: position.clone(),
        quat: quaternion.clone(),
        others: before,
      });
      h.placed().splice(i, 1);
      h.detach(r.p);
      this.applyPoses(r.others);
      h.wakeAll();
    } else if (r.kind === 'food') {
      if (h.full()) {
        this.undone.push(r);
        return false;
      }
      const before = this.posesExcept(null);
      this.applyPoses(r.others);
      const np = h.revive(r.def, r.obj, r.pos, r.quat);
      this.actions.push({ kind: 'food', p: np, others: before });
      // 置き直し・取り除きの「進む」は、新しく作り直した方に効かせる
      for (const m of this.undone) {
        if ((m.kind === 'move' || m.kind === 'remove') && m.p === r.p) m.p = np;
        if (m.kind === 'move' || m.kind === 'remove' || m.kind === 'food')
          for (const o of m.others) if (o.p === r.p) o.p = np;
      }
      h.wakeAll();
    } else {
      for (const pt of r.parts) pt.parent.add(pt.mesh);
      this.actions.push(r);
    }
    return true;
  }

  /** 全消しできるものがあるか */
  get canWipe(): boolean {
    return this.host.placed().length > 0 || this.actions.some((a) => a.kind === 'deco');
  }

  /** 全消し：食材とソースを箱から外し、あとで戻せるように記録へまとめて積む */
  wipe(): void {
    const h = this.host;
    h.stopDeco();
    const wipe: Wipe = {
      kind: 'reset',
      placed: h.placed(),
      poses: this.posesExcept(null),
      history: this.actions,
    };
    for (const pt of this.decoParts()) pt.parent.remove(pt.mesh);
    for (const p of h.placed()) h.detach(p);
    h.setPlaced([]);
    this.actions = [wipe];
  }

  /** 全消しの「進む」を消して、新しい全消しとして記録する */
  wipeAsNew(): void {
    this.wipe();
    this.undone = [];
  }

  private restoreWipe(w: Wipe): void {
    const h = this.host;
    h.setPlaced([...w.placed]);
    for (const p of w.placed) h.attach(p);
    this.applyPoses(w.poses);
    this.actions = w.history;
    for (const pt of this.decoParts()) pt.parent.add(pt.mesh);
    h.wakeAll();
  }

  /** 記録した位置へ戻す（もう箱にない食材は飛ばす） */
  applyPoses(poses: Pose[]): void {
    for (const { p, pos, quat } of poses) {
      if (!this.host.placed().includes(p)) continue;
      const b = p.body;
      b.position.copy(pos);
      b.quaternion.copy(quat);
      b.velocity.setZero();
      b.angularVelocity.setZero();
      p.obj.position.set(pos.x, pos.y, pos.z);
      p.obj.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    }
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
    m.p.obj.position.set(m.pos.x, m.pos.y, m.pos.z);
    m.p.obj.quaternion.set(m.quat.x, m.quat.y, m.quat.z, m.quat.w);
    this.host.wakeAll();
    return back;
  }
}

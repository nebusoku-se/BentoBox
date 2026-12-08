// 3D空間の軽いパーティクル演出（ぽこっ・むぎゅ・コンボ）
import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  gravity: number;
  active: boolean;
}

const POOL_SIZE = 48;
const COMBO_COLORS = ['#e0663d', '#f5c51b', '#5fb236', '#fffaf3', '#e8915a'];

export class Fx {
  readonly group = new THREE.Group();
  private pool: Particle[] = [];
  private cursor = 0;

  constructor() {
    const geo = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      this.pool.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.4,
        size: 0.25,
        gravity: -18,
        active: false,
      });
    }
  }

  private spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: string,
    size: number,
    life: number,
    gravity = -18,
  ): void {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % POOL_SIZE;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.gravity = gravity;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.mat.color.set(color);
    p.mat.opacity = 0.92;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(size);
    p.mesh.visible = true;
  }

  /** 食材が着地したときの「ぽこっ」 */
  pop(x: number, y: number, z: number, strength = 1): void {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = (2.2 + Math.random() * 2.2) * (0.7 + strength * 0.4);
      this.spawn(
        x + Math.cos(a) * 0.4,
        y + 0.3,
        z + Math.sin(a) * 0.4,
        Math.cos(a) * sp,
        3.2 + Math.random() * 2.8,
        Math.sin(a) * sp,
        i % 2 === 0 ? '#fffaf3' : '#f7d6b5',
        0.18 + Math.random() * 0.12,
        0.34 + Math.random() * 0.12,
        -16,
      );
    }
  }

  /** ぎゅっと押し込んだときの「むにっ」 */
  squish(x: number, y: number, z: number): void {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.random() * 0.8;
      const sp = 2.5 + Math.random() * 1.8;
      this.spawn(
        x + Math.cos(a) * 0.6,
        y + 0.4,
        z + Math.sin(a) * 0.6,
        Math.cos(a) * sp,
        2.0 + Math.random() * 1.5,
        Math.sin(a) * sp,
        '#ff9a62',
        0.16 + Math.random() * 0.08,
        0.28 + Math.random() * 0.1,
        -12,
      );
    }
  }

  /** コンボ成立時のきらきら */
  combo(y: number): void {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const sp = 3.5 + Math.random() * 4.5;
      this.spawn(
        Math.cos(a) * 1.5,
        y + 1.5,
        Math.sin(a) * 1.5,
        Math.cos(a) * sp,
        6.5 + Math.random() * 4.5,
        Math.sin(a) * sp,
        COMBO_COLORS[i % COMBO_COLORS.length],
        0.24 + Math.random() * 0.14,
        0.65 + Math.random() * 0.25,
        -14,
      );
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const k = 1 - p.age / p.life;
      p.mesh.scale.setScalar(p.size * (0.35 + k * 0.65));
      p.mat.opacity = k * 0.9;
    }
  }
}

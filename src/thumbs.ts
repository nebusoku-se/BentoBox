import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { FoodDef } from './foods';

/** 食材の 3D モデルを 1 つずつ描いて、描けたものを渡す */
function renderEach(
  defs: FoodDef[],
  size: number,
  onEach: (def: FoodDef, canvas: HTMLCanvasElement, i: number) => void,
): void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  scene.add(new THREE.HemisphereLight('#fff7ec', '#d6bf9f', 1.3));
  const sun = new THREE.DirectionalLight('#fff3e2', 2.0);
  sun.position.set(-3, 6, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  defs.forEach((def, i) => {
    const obj = def.build();
    // うさぎりんごは耳の V 字が見えやすい角度に少し向ける
    if (def.id === 'usagi') {
      obj.rotation.y = Math.PI * 0.82;
      obj.rotation.x = 0.25;
    }
    scene.add(obj);
    const sphere = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere());
    const d = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(15))) * 0.98;
    const dir = new THREE.Vector3(0.35, 0.75, 1).normalize();
    cam.position.copy(sphere.center).addScaledVector(dir, d);
    cam.lookAt(sphere.center);
    renderer.render(scene, cam);
    onEach(def, renderer.domElement, i);
    scene.remove(obj);
  });
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
}

/** トレイ用のアイコンをその場で描く（スプライトに無い食材だけ） */
export function makeThumbs(defs: FoodDef[], size = 160): Map<string, string> {
  const out = new Map<string, string>();
  renderEach(defs, size, (def, c) => out.set(def.id, c.toDataURL('image/png')));
  return out;
}

export const ATLAS_COLS = 8;

/** 全食材のアイコンを 1 枚にまとめる（開発用：public/thumbs.webp を作る） */
export function makeAtlas(defs: FoodDef[], size = 160): { url: string; ids: string[] } {
  const rows = Math.ceil(defs.length / ATLAS_COLS);
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_COLS * size;
  atlas.height = rows * size;
  const ctx = atlas.getContext('2d')!;
  renderEach(defs, size, (_, c, i) => {
    ctx.drawImage(c, (i % ATLAS_COLS) * size, Math.floor(i / ATLAS_COLS) * size);
  });
  return { url: atlas.toDataURL('image/webp', 0.9), ids: defs.map((d) => d.id) };
}

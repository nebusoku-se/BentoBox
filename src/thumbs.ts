import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { FoodDef } from './foods';

/** トレイ用のアイコンを 3D モデルから描き出す */
export function makeThumbs(defs: FoodDef[], size = 160): Map<string, string> {
  const out = new Map<string, string>();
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

  for (const def of defs) {
    const obj = def.build();
    scene.add(obj);
    const sphere = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere());
    const d = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(15))) * 0.98;
    const dir = new THREE.Vector3(0.35, 0.75, 1).normalize();
    cam.position.copy(sphere.center).addScaledVector(dir, d);
    cam.lookAt(sphere.center);
    renderer.render(scene, cam);
    out.set(def.id, renderer.domElement.toDataURL('image/png'));
    scene.remove(obj);
  }
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { furoshikiTexture, woodTexture } from './textures';

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f1e4d4');
  scene.fog = new THREE.Fog('#f1e4d4', 70, 150);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);

  scene.add(new THREE.HemisphereLight('#fff4e6', '#c9a882', 0.75));
  const sun = new THREE.DirectionalLight('#fff1dc', 3.0);
  sun.position.set(-12, 30, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -18;
  sc.right = sc.top = 18;
  sc.near = 5;
  sc.far = 80;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun);

  // テーブル
  const wood = woodTexture();
  wood.repeat.set(10, 10);
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 220),
    new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.14;
  table.receiveShadow = true;
  scene.add(table);

  // ランチョンマット
  const w = 36;
  const d = 30;
  const r = 1.6;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -d / 2);
  s.lineTo(w / 2 - r, -d / 2);
  s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  s.lineTo(w / 2, d / 2 - r);
  s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  s.lineTo(-w / 2 + r, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  s.lineTo(-w / 2, -d / 2 + r);
  s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const matGeo = new THREE.ExtrudeGeometry(s, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.1,
    bevelSegments: 2,
  });
  matGeo.rotateX(-Math.PI / 2);
  const check = furoshikiTexture();
  check.repeat.set(1 / 4.4, 1 / 4.4);
  const mat = new THREE.Mesh(
    matGeo,
    new THREE.MeshStandardMaterial({ map: check, roughness: 0.92, metalness: 0 }),
  );
  mat.position.y = -0.11;
  mat.rotation.y = 0.12;
  mat.receiveShadow = true;
  scene.add(mat);

  return { renderer, scene, camera, sun };
}

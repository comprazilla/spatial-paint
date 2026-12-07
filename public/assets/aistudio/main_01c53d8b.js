import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mulberry32, clamp } from './utils.js';
import { createHumanMaterials } from './materials.js';
import { createBody } from './human/body.js';
import { createHeadFace } from './human/head-face.js';
import { createClothes } from './human/clothes.js';
import { createWalkController } from './human/walk.js';
import { createShowcase } from './showcase.js';

// Contract (Three.js Y-up, 1u=1m, ground y=0, character faces +Z, deterministic seed)
const SEED = 1337;
const rng = mulberry32(SEED);

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0d12);
scene.fog = new THREE.FogExp2(0x0b0d12, 0.03);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(2.2, 1.6, 3.2);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.target.set(0, 1.0, 0);

// Materials (butterfly-inspired textures integrated inside module)
const materials = createHumanMaterials(THREE, { seed: SEED });

// Character assembly
const character = new THREE.Group();
character.name = 'RealisticHuman';
scene.add(character);

const body = createBody(THREE, materials, rng);
character.add(body.group);

const headFace = createHeadFace(THREE, materials, rng);
if (body.joints?.headMount) body.joints.headMount.add(headFace.group);
else character.add(headFace.group);

const clothes = createClothes(THREE, materials, rng, { body, headFace });
if (clothes?.group && !clothes.group.parent) character.add(clothes.group);

// Rig for animation
const rig = {
  group: character,
  joints: { ...body.joints },
  parts: { body, headFace, clothes }
};

const walk = createWalkController(rig, { enabled: true, speed: 1.0 });

const showcase = createShowcase({ THREE, canvas, scene, camera, renderer, characterRoot: character, materials, utils: { mulberry32, clamp }, OrbitControls, controls, rig });

// Camera vantage shortcuts
function setView(id) {
  if (id === 1) { camera.position.set(0, 1.45, 3.4); controls.target.set(0, 1.0, 0); }
  if (id === 2) { camera.position.set(3.2, 1.4, 0.2); controls.target.set(0, 1.0, 0); }
  if (id === 3) { camera.position.set(0.7, 1.55, 1.2); controls.target.set(0, 1.45, 0.1); }
}
window.addEventListener('keydown', (e) => {
  if (e.key === '1') setView(1);
  if (e.key === '2') setView(2);
  if (e.key === '3') setView(3);
});

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  showcase?.resize?.(w, h);
}
window.addEventListener('resize', onResize);

const clock = new THREE.Clock();
let tAccum = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  tAccum += dt;
  const time = tAccum;

  materials.update?.(time);
  walk.update?.(time, dt);
  showcase.update?.(time, dt);
  controls.update();

  if (showcase?.composer) showcase.composer.render();
  else renderer.render(scene, camera);
}

animate();

// Expose for debugging/capture
window.__app = { THREE, scene, camera, renderer, controls, character, rig, materials, walk, showcase, setView };
window.__ready = true;

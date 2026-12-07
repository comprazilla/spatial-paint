import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Cinematic showcase: studio stage, key/fill/rim lighting, soft shadows and post FX.
// Contract:
// createShowcase({ THREE, canvas, scene, camera, renderer, characterRoot, materials, utils, OrbitControls, controls, rig })
//   -> { update(time, dt), resize(w,h), dispose, composer? }
export function createShowcase(ctx) {
  const { THREE, scene, camera, renderer, characterRoot, controls } = ctx || {};
  if (!THREE || !scene || !camera || !renderer) {
    return { update() {}, resize() {}, dispose() {} };
  }

  const root = new THREE.Group();
  root.name = 'CinematicShowcase';
  scene.add(root);

  const disposables = [];
  const trackGeoMat = (obj) => {
    if (!obj) return;
    obj.traverse?.((o) => {
      if (o.isMesh || o.isPoints || o.isLine) {
        if (o.geometry) disposables.push(o.geometry);
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => disposables.push(m));
          else disposables.push(o.material);
        }
      }
    });
  };

  // Ensure character casts/receives shadows for presentation
  characterRoot?.traverse?.((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  // --- Stage / studio ---
  // Main presentation platform (top at y=0)
  const platformH = 0.14;
  const platformR = 2.4;
  const platformMat = new THREE.MeshStandardMaterial({
    color: 0x141821,
    roughness: 0.38,
    metalness: 0.18,
    envMapIntensity: 0.6,
  });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(platformR, platformR * 1.02, platformH, 96), platformMat);
  platform.position.y = -platformH / 2;
  platform.receiveShadow = true;
  platform.castShadow = false;
  root.add(platform);

  // Subtle beveled accent ring on platform edge
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x2a3242,
    roughness: 0.25,
    metalness: 0.55,
    emissive: 0x0b1220,
    emissiveIntensity: 0.15,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(platformR - 0.06, 0.018, 16, 128), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.002;
  ring.receiveShadow = true;
  root.add(ring);

  // Large ground to catch soft shadows beyond platform
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0c0f16,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(18, 96), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -platformH - 0.001;
  ground.receiveShadow = true;
  root.add(ground);

  // Curved cyclorama backdrop behind character (character faces +Z, backdrop at -Z)
  const backdropMat = new THREE.MeshStandardMaterial({
    color: 0x0e121a,
    roughness: 0.98,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  // Cylinder segment open toward +Z (camera/character side)
  const backdrop = new THREE.Mesh(
    new THREE.CylinderGeometry(7.5, 7.5, 6.5, 96, 1, true, Math.PI * 0.18, Math.PI * 0.64),
    backdropMat
  );
  // Default cylinder centered at origin along Y; rotate so the open/front faces +Z
  backdrop.rotation.y = Math.PI;
  backdrop.position.set(0, 2.6, -1.2);
  backdrop.receiveShadow = true;
  root.add(backdrop);

  // Soft top cove to frame silhouette
  const coveMat = new THREE.MeshStandardMaterial({
    color: 0x101522,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const cove = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), coveMat);
  cove.position.set(0, 4.2, -3.8);
  cove.receiveShadow = false;
  root.add(cove);

  trackGeoMat(root);

  // --- Cinematic lighting (key / fill / rim) ---
  const lights = [];

  // Ambient base for realistic shadow readability (kept low)
  const ambient = new THREE.AmbientLight(0xbfd3ff, 0.18);
  scene.add(ambient);
  lights.push(ambient);

  // Hemisphere fill: cool sky, dark ground bounce
  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x1a1f2b, 0.45);
  hemi.position.set(0, 4, 0);
  scene.add(hemi);
  lights.push(hemi);

  // Key light: warm, main shaper with soft shadows
  const key = new THREE.DirectionalLight(0xfff1df, 3.2);
  key.position.set(2.8, 4.8, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1.0;
  key.shadow.camera.far = 12.0;
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 3.2;
  key.shadow.camera.bottom = -1.2;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 1.5;
  scene.add(key);
  scene.add(key.target);
  key.target.position.set(0, 1.0, 0);
  lights.push(key);

  // Fill light: cooler, softer, no shadow (lifts skin/cloth detail)
  const fill = new THREE.DirectionalLight(0xb9d4ff, 1.15);
  fill.position.set(-3.2, 2.6, 2.2);
  fill.castShadow = false;
  scene.add(fill);
  scene.add(fill.target);
  fill.target.position.set(0, 1.0, 0.1);
  lights.push(fill);

  // Rim/kicker: from behind to separate silhouette and reveal specular/iridescence
  const rim = new THREE.DirectionalLight(0xe6f0ff, 2.4);
  rim.position.set(-1.8, 3.8, -3.6);
  rim.castShadow = false;
  scene.add(rim);
  scene.add(rim.target);
  rim.target.position.set(0, 1.2, 0);
  lights.push(rim);

  // Subtle front bounce to keep face readable
  const bounce = new THREE.PointLight(0xffe6c7, 0.35, 8, 2);
  bounce.position.set(0.6, 0.8, 2.4);
  bounce.castShadow = false;
  scene.add(bounce);
  lights.push(bounce);

  // --- Post-processing (bloom + output) ---
  let composer = null;
  let bloomPass = null;
  try {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    const pixelRatio = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;

    composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(size.x, size.y);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.22, 0.45, 0.86);
    composer.addPass(bloomPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);
  } catch (e) {
    // Fallback gracefully if postprocessing addons are unavailable
    composer = null;
    bloomPass = null;
  }

  // --- Subtle showcase camera motion (respects OrbitControls interaction) ---
  let userInteracting = false;
  let idleTime = 0;
  let autoBlend = 0; // 0..1 intensity of auto motion
  const baseAutoRotateSpeed = 0.35;
  if (controls) {
    controls.autoRotate = true;
    controls.autoRotateSpeed = baseAutoRotateSpeed;
    const onStart = () => { userInteracting = true; idleTime = 0; };
    const onEnd = () => { userInteracting = false; idleTime = 0; };
    controls.addEventListener?.('start', onStart);
    controls.addEventListener?.('end', onEnd);
    // store for dispose
    controls.__showcaseOnStart = onStart;
    controls.__showcaseOnEnd = onEnd;
  }

  function resize(w, h) {
    if (!w || !h) return;
    try {
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio ? renderer.getPixelRatio() : 1);
        composer.setSize(w, h);
      }
      if (bloomPass && bloomPass.setSize) bloomPass.setSize(w, h);
    } catch (_) { /* noop */ }
  }

  function update(time = 0, dt = 0) {
    // Keep key light focused on character presentation area
    key.target.position.set(0, 1.0, 0);
    key.target.updateMatrixWorld?.();
    fill.target.position.set(0, 1.0, 0.1);
    fill.target.updateMatrixWorld?.();
    rim.target.position.set(0, 1.2, 0);
    rim.target.updateMatrixWorld?.();

    // Gentle cinematic breathing on exposure/bloom for life (deterministic)
    if (renderer) {
      const baseExp = 1.0;
      renderer.toneMappingExposure = baseExp + Math.sin(time * 0.35) * 0.015;
    }
    if (bloomPass) {
      bloomPass.strength = 0.22 + Math.sin(time * 0.22 + 1.3) * 0.03;
    }

    // Auto-rotate only when idle so OrbitControls remain fully usable
    if (controls) {
      if (userInteracting) {
        idleTime = 0;
        autoBlend = Math.max(0, autoBlend - dt * 3.5);
      } else {
        idleTime += dt;
        const want = idleTime > 1.2 ? 1 : 0;
        const k = 1 - Math.exp(-2.5 * dt);
        autoBlend += (want - autoBlend) * k;
      }
      controls.autoRotate = autoBlend > 0.01;
      controls.autoRotateSpeed = baseAutoRotateSpeed * autoBlend;
      // Subtle target drift to vary framing without fighting user control
      if (autoBlend > 0.001) {
        const ty = 1.0 + Math.sin(time * 0.27) * 0.015 * autoBlend;
        const tx = Math.sin(time * 0.17) * 0.01 * autoBlend;
        controls.target.y += (ty - controls.target.y) * (1 - Math.exp(-1.5 * dt));
        controls.target.x += (tx - controls.target.x) * (1 - Math.exp(-1.5 * dt));
      }
    }
  }

  function dispose() {
    try {
      if (controls) {
        if (controls.__showcaseOnStart) controls.removeEventListener?.('start', controls.__showcaseOnStart);
        if (controls.__showcaseOnEnd) controls.removeEventListener?.('end', controls.__showcaseOnEnd);
        controls.autoRotate = false;
        delete controls.__showcaseOnStart;
        delete controls.__showcaseOnEnd;
      }
    } catch (_) { /* noop */ }

    try {
      if (composer) {
        composer.passes?.forEach((p) => {
          if (p.dispose) p.dispose();
          if (p.fsQuad?.material) p.fsQuad.material.dispose?.();
          if (p.fsQuad?._mesh?.geometry) p.fsQuad._mesh.geometry.dispose?.();
        });
        if (composer.renderTarget1) composer.renderTarget1.dispose();
        if (composer.renderTarget2) composer.renderTarget2.dispose();
        if (composer.dispose) composer.dispose();
      }
    } catch (_) { /* noop */ }

    try {
      if (root.parent) root.parent.remove(root);
      // dispose tracked geometries/materials
      const seen = new Set();
      disposables.forEach((d) => {
        if (d && !seen.has(d) && typeof d.dispose === 'function') {
          seen.add(d);
          d.dispose();
        }
      });
    } catch (_) { /* noop */ }

    try {
      lights.forEach((l) => {
        if (l && l.parent) l.parent.remove(l);
        if (l && l.shadow && l.shadow.map) l.shadow.map.dispose?.();
      });
    } catch (_) { /* noop */ }
  }

  return { update, resize, dispose, composer: composer || undefined };
}

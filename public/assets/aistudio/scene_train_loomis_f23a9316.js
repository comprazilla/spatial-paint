import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  mulberry32,
  paintBackHair,
  paintSeatedBody,
  paintLoomisHead,
  paintHandsAndBook,
} from './loomis_painter.js';

function computeBlink(t) {
  const start = 1.24;
  const peak = 1.35;
  const end = 1.48;
  if (t <= start || t >= end) return 0.0;
  if (t < peak) {
    const u = (t - start) / (peak - start);
    return u * u * (3.0 - 2.0 * u);
  }
  const u = 1.0 - (t - peak) / (end - peak);
  return u * u * (3.0 - 2.0 * u);
}

function makeLayerPlane(w, h, canvasW, canvasH, renderOrder) {
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const uniforms = {
    uMap: { value: tex },
    uSweep: { value: 0.0 },
    uSweepCenter: { value: 0.5 },
  };

  // Custom shader modulates the painted CanvasTexture with synchronized passing pole shadows & sunset rim
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uSweep;
      uniform float uSweepCenter;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.015) discard;

        // Subtle synchronized pole shadow sweep & warm sunset rim kiss from window behind-left
        float sceneX = 0.34 + vUv.x * 0.30;
        float dPole = abs((sceneX - vUv.y * 0.12) - uSweepCenter);
        float poleShadow = exp(-dPole * dPole * 110.0) * 0.24 + uSweep * 0.06;

        float sunKiss = smoothstep(0.25, 0.88, (1.0 - vUv.x) * 0.55 + vUv.y * 0.45);
        vec3 col = tex.rgb * mix(vec3(1.0), vec3(1.07, 0.98, 0.92), sunKiss * 0.38);
        col *= (1.0 - poleShadow);
        col = mix(col, col * vec3(0.76, 0.63, 0.78) * 1.10, poleShadow * 0.72);

        gl_FragColor = vec4(col, tex.a);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.renderOrder = renderOrder;
  return { canvas, ctx, tex, uniforms, mesh };
}

export async function createLoomisTrainScene(width = 1280, height = 720) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x281322);

  const camera = new THREE.PerspectiveCamera(35, width / height, 0.05, 60);

  // Soft 4-step painted anime cel-shading gradient for the 3D train cabin
  const gradColors = new Uint8Array([
    118, 86, 114, 255,
    176, 146, 166, 255,
    232, 220, 222, 255,
    255, 248, 238, 255,
  ]);
  const toonGrad = new THREE.DataTexture(gradColors, 4, 1, THREE.RGBAFormat);
  toonGrad.minFilter = THREE.LinearFilter;
  toonGrad.magFilter = THREE.LinearFilter;
  toonGrad.needsUpdate = true;

  // Load clean 3D train cabin built in Blender
  const loader = new GLTFLoader();
  const trainGLTF = await new Promise((resolve, reject) =>
    loader.load('../shot_trem_blender/out/train_cabin.glb', resolve, undefined, reject)
  );
  const trainRoot = trainGLTF.scene;

  // Unify 3D train cabin materials + add subtle hand-inked architectural edge lines
  const inkLineMat = new THREE.LineBasicMaterial({
    color: 0x3a1b2b,
    transparent: true,
    opacity: 0.25,
  });

  const edgeTargets = [];
  trainRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = !obj.name.includes('WinGlass') && !obj.name.includes('Ceiling');
    obj.receiveShadow = true;

    const oldMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const newMats = oldMats.map((m) => {
      if (!m) return m;
      const mn = m.name || '';
      if (mn.includes('Glass')) {
        return new THREE.MeshPhysicalMaterial({
          name: mn,
          color: 0xffd2cc,
          transparent: true,
          opacity: 0.11,
          roughness: 0.08,
          depthWrite: false,
        });
      }
      if (mn.includes('Lamp')) {
        return new THREE.MeshBasicMaterial({ name: mn, color: 0xffe6cc });
      }
      return new THREE.MeshToonMaterial({
        name: mn,
        color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
        gradientMap: toonGrad,
      });
    });
    obj.material = Array.isArray(obj.material) ? newMats : newMats[0];

    if (/Win|Rack|Strap|SeatBack|SeatCushion|ArmDivider/.test(obj.name)) {
      edgeTargets.push(obj);
    }
  });

  for (const obj of edgeTargets) {
    const edges = new THREE.EdgesGeometry(obj.geometry, 32);
    const lines = new THREE.LineSegments(edges, inkLineMat);
    obj.add(lines);
  }

  const trainDynamicGroup = new THREE.Group();
  trainDynamicGroup.add(trainRoot);
  scene.add(trainDynamicGroup);

  trainRoot.updateMatrixWorld(true);
  const trainBox = new THREE.Box3().setFromObject(trainRoot);
  const backZ = trainBox.min.z; // Window exterior sits behind -Z

  const trainMixer = new THREE.AnimationMixer(trainRoot);
  const trainActions = (trainGLTF.animations || []).map((clip) => {
    const a = trainMixer.clipAction(clip);
    a.play();
    return a;
  });

  // ---------------------------------------------------------------------------
  // LIGHTING
  // ---------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xffe0d4, 0x4c263e, 1.45);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffcb9e, 2.35);
  sunLight.position.set(-2.2, 2.55, backZ - 3.6);
  sunLight.target.position.set(0.15, 0.55, 0.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 14;
  sunLight.shadow.camera.left = -2.8;
  sunLight.shadow.camera.right = 2.8;
  sunLight.shadow.camera.top = 2.5;
  sunLight.shadow.camera.bottom = -1.2;
  sunLight.shadow.bias = -0.0006;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const aisleFill = new THREE.DirectionalLight(0xffd2de, 0.72);
  aisleFill.position.set(1.4, 1.4, 2.8);
  scene.add(aisleFill);

  // ---------------------------------------------------------------------------
  // PROCEDURAL SHINKAI EXTERIOR PARALLAX BEHIND 3D WINDOWS
  // ---------------------------------------------------------------------------
  const skyUniforms = { uTime: { value: 0.0 } };
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(18.0, 9.0),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.02 + vec2(11.3, 6.7); a *= 0.5; }
          return v;
        }
        void main() {
          vec2 uv = vUv;
          float h = clamp((uv.y - 0.32) / 0.56, 0.0, 1.0);
          vec3 col = mix(vec3(1.00, 0.80, 0.60), vec3(0.86, 0.42, 0.48), smoothstep(0.0, 0.45, h));
          col = mix(col, vec3(0.27, 0.14, 0.34), smoothstep(0.42, 1.0, h));

          vec2 sunPos = vec2(0.42 + uTime * 0.003, 0.52);
          float d = length((uv - sunPos) * vec2(1.8, 1.0));
          col += vec3(1.0, 0.78, 0.52) * exp(-d * 4.8) * 0.62;
          col += vec3(1.0, 0.94, 0.84) * smoothstep(0.075, 0.015, d) * 0.85;

          float c = fbm(vec2(uv.x * 4.2 + uTime * 0.04, uv.y * 6.0));
          float cMask = smoothstep(0.47, 0.78, c) * smoothstep(0.36, 0.54, uv.y) * smoothstep(0.92, 0.62, uv.y);
          vec3 cloudCol = mix(vec3(0.94, 0.58, 0.62), vec3(1.0, 0.90, 0.78), smoothstep(0.45, 0.62, uv.y));
          col = mix(col, cloudCol, cMask * 0.58);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 1.5, backZ - 4.8);
  scene.add(skyPlane);

  const rng = mulberry32(20261126);

  const mtnCanvas = document.createElement('canvas');
  mtnCanvas.width = 2048;
  mtnCanvas.height = 512;
  const mctx = mtnCanvas.getContext('2d');
  mctx.beginPath();
  mctx.moveTo(0, 512);
  for (let x = 0; x <= 2048; x += 32) {
    const a = (x / 2048) * Math.PI * 2;
    mctx.lineTo(x, 210 + Math.sin(a * 2 + 0.4) * 58 + Math.sin(a * 5 + 1.1) * 28);
  }
  mctx.lineTo(2048, 512);
  mctx.closePath();
  const mg = mctx.createLinearGradient(0, 140, 0, 512);
  mg.addColorStop(0, 'rgba(130, 72, 102, 0.78)');
  mg.addColorStop(1, 'rgba(78, 36, 62, 0.95)');
  mctx.fillStyle = mg;
  mctx.fill();
  const mtnTex = new THREE.CanvasTexture(mtnCanvas);
  mtnTex.colorSpace = THREE.SRGBColorSpace;
  mtnTex.wrapS = THREE.RepeatWrapping;
  mtnTex.repeat.set(1.8, 1);
  const mtnPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(14.0, 2.4),
    new THREE.MeshBasicMaterial({ map: mtnTex, transparent: true, depthWrite: false })
  );
  mtnPlane.position.set(0, 0.95, backZ - 3.2);
  scene.add(mtnPlane);

  const townCanvas = document.createElement('canvas');
  townCanvas.width = 2048;
  townCanvas.height = 512;
  const tctx = townCanvas.getContext('2d');
  let bx = 0;
  while (bx < 2048) {
    const bw = 42 + Math.floor(rng() * 72);
    const bh = 95 + Math.floor(rng() * 200);
    tctx.fillStyle = bh > 205 ? 'rgba(56, 26, 48, 0.92)' : 'rgba(74, 34, 58, 0.95)';
    tctx.fillRect(bx, 512 - bh, bw - 4, bh);
    tctx.fillStyle = 'rgba(255, 178, 130, 0.32)';
    tctx.fillRect(bx, 512 - bh, 3, bh * 0.45);
    tctx.fillStyle = 'rgba(255, 214, 152, 0.78)';
    for (let wy = 512 - bh + 18; wy < 465; wy += 24) {
      for (let wx = bx + 9; wx < bx + bw - 14; wx += 16) {
        if (rng() > 0.65) tctx.fillRect(wx, wy, 7, 10);
      }
    }
    bx += bw;
  }
  const townTex = new THREE.CanvasTexture(townCanvas);
  townTex.colorSpace = THREE.SRGBColorSpace;
  townTex.wrapS = THREE.RepeatWrapping;
  townTex.repeat.set(2.0, 1);
  const townPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(12.0, 2.2),
    new THREE.MeshBasicMaterial({ map: townTex, transparent: true, depthWrite: false })
  );
  townPlane.position.set(0, 0.85, backZ - 2.1);
  scene.add(townPlane);

  const poleCanvas = document.createElement('canvas');
  poleCanvas.width = 1024;
  poleCanvas.height = 512;
  const pctx = poleCanvas.getContext('2d');
  const pg = pctx.createLinearGradient(492, 0, 532, 0);
  pg.addColorStop(0.0, 'rgba(38, 18, 32, 0.0)');
  pg.addColorStop(0.45, 'rgba(36, 16, 30, 0.85)');
  pg.addColorStop(0.55, 'rgba(36, 16, 30, 0.85)');
  pg.addColorStop(1.0, 'rgba(38, 18, 32, 0.0)');
  pctx.fillStyle = pg;
  pctx.fillRect(492, 0, 40, 512);
  pctx.fillStyle = 'rgba(36, 16, 30, 0.78)';
  pctx.fillRect(452, 130, 120, 12);
  pctx.fillRect(466, 172, 92, 9);
  pctx.strokeStyle = 'rgba(54, 24, 44, 0.55)';
  pctx.lineWidth = 2.5;
  for (const wy of [134, 174, 214]) {
    pctx.beginPath();
    for (let wx = 0; wx <= 1024; wx += 32) {
      const sag = Math.sin((wx / 1024) * Math.PI) * 26;
      const py = wy + 24 - sag;
      if (wx === 0) pctx.moveTo(wx, py);
      else pctx.lineTo(wx, py);
    }
    pctx.stroke();
  }
  const poleTex = new THREE.CanvasTexture(poleCanvas);
  poleTex.colorSpace = THREE.SRGBColorSpace;
  poleTex.wrapS = THREE.RepeatWrapping;
  poleTex.repeat.set(2.4, 1);
  const polePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(10.0, 3.6),
    new THREE.MeshBasicMaterial({ map: poleTex, transparent: true, depthWrite: false })
  );
  polePlane.position.set(0, 1.35, backZ - 1.05);
  scene.add(polePlane);

  // ---------------------------------------------------------------------------
  // 2.5D LOOMIS CHARACTER GROUP SEATED ON 3D TRAIN BENCH (Z ≈ -0.46, Y_seat=0.44m)
  // ---------------------------------------------------------------------------
  const charRig = new THREE.Group();
  charRig.position.set(0.02, 0.0, -0.46);
  // Subtle natural 3/4 seating angle facing front-right toward aisle & book
  charRig.rotation.y = 0.14;
  trainDynamicGroup.add(charRig);

  // Soft painted contact shadows on 3D cushion & 3D floor
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const shCtx = shCanvas.getContext('2d');
  const sg = shCtx.createRadialGradient(128, 128, 10, 128, 128, 122);
  sg.addColorStop(0.0, 'rgba(36, 10, 24, 0.58)');
  sg.addColorStop(0.55, 'rgba(36, 10, 24, 0.25)');
  sg.addColorStop(1.0, 'rgba(36, 10, 24, 0.0)');
  shCtx.fillStyle = sg;
  shCtx.fillRect(0, 0, 256, 256);
  const shTex = new THREE.CanvasTexture(shCanvas);

  const seatShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.34),
    new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.90 })
  );
  seatShadow.rotation.x = -Math.PI / 2;
  seatShadow.position.set(-0.02, 0.446, -0.02);
  seatShadow.renderOrder = 5;
  charRig.add(seatShadow);

  const shoeShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.24),
    new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.78 })
  );
  shoeShadow.rotation.x = -Math.PI / 2;
  shoeShadow.position.set(0.11, 0.008, 0.10);
  shoeShadow.renderOrder = 5;
  charRig.add(shoeShadow);

  // Four depth-separated 2.5D painter planes
  const backHairLayer = makeLayerPlane(0.84, 1.05, 512, 640, 10);
  backHairLayer.mesh.position.set(-0.07, 0.85, -0.075);
  charRig.add(backHairLayer.mesh);

  const bodyLayer = makeLayerPlane(0.96, 1.28, 768, 1024, 11);
  // Bottom of plane rests cleanly on floor Y=0.0m -> cushion Y=0.44m aligns at canvas y=672px!
  bodyLayer.mesh.position.set(0.0, 0.64, 0.0);
  charRig.add(bodyLayer.mesh);

  const headLayer = makeLayerPlane(0.60, 0.60, 640, 640, 12);
  headLayer.mesh.position.set(-0.012, 0.985, 0.055);
  charRig.add(headLayer.mesh);

  const handsBookLayer = makeLayerPlane(0.68, 0.54, 640, 512, 13);
  handsBookLayer.mesh.position.set(0.035, 0.72, 0.125);
  charRig.add(handsBookLayer.mesh);

  const characterLayers = [backHairLayer, bodyLayer, headLayer, handsBookLayer];

  // Sunlit volumetric dust motes inside the train car
  const moteCount = 46;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3 + 0] = (rng() - 0.5) * 2.2;
    motePos[i * 3 + 1] = 0.55 + rng() * 0.95;
    motePos[i * 3 + 2] = -0.65 + rng() * 0.95;
    moteSeed[i * 3 + 0] = rng() * Math.PI * 2;
    moteSeed[i * 3 + 1] = 0.35 + rng() * 0.7;
    moteSeed[i * 3 + 2] = 0.45 + rng() * 0.8;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 3));
  const moteUniforms = { uTime: { value: 0.0 } };
  const motes = new THREE.Points(
    moteGeo,
    new THREE.ShaderMaterial({
      uniforms: moteUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.8 * aSeed.y + aSeed.x) * 0.05;
          p.y += uTime * 0.025 * aSeed.y;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (4.8 * aSeed.z) * (2.4 / max(0.5, -mv.z));
          vAlpha = 0.28 + 0.45 * (0.5 + 0.5 * sin(uTime * 2.2 + aSeed.x));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float g = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(1.0, 0.82, 0.68, g * vAlpha * 0.44);
        }
      `,
    })
  );
  scene.add(motes);

  // ---------------------------------------------------------------------------
  // DETERMINISTIC FRAME UPDATE
  // ---------------------------------------------------------------------------
  function updateAtTime(t) {
    const clampedT = ((t % 3.0) + 3.0) % 3.0;
    for (const a of trainActions) {
      a.getMixer().setTime(clampedT);
    }

    // 1. Exterior parallax + synchronized pole sweep
    skyUniforms.uTime.value = t;
    mtnTex.offset.x = t * 0.025;
    townTex.offset.x = t * 0.145;
    const period = 0.72;
    const phase = ((t + 0.34) % period) / period;
    poleTex.offset.x = (t / period) * 0.455;
    const poleSweep = Math.exp(-Math.pow((phase - 0.5) * 9.0, 2.0));
    const sweepCenter = 1.15 - phase * 1.35;

    sunLight.intensity = 2.35 * (1.0 - 0.34 * poleSweep);
    sunLight.position.x = -2.2 + phase * 1.1;
    moteUniforms.uTime.value = t;

    // 2. Camera smooth 3/4 arc + gentle push-in across 0..3.0s
    const u = Math.min(1.0, Math.max(0.0, t / 3.0));
    const ease = u * u * (3.0 - 2.0 * u);
    const camPos = new THREE.Vector3(
      THREE.MathUtils.lerp(-1.02, -0.34, ease),
      THREE.MathUtils.lerp(0.95, 0.91, ease),
      THREE.MathUtils.lerp(1.56, 1.16, ease)
    );
    const lookTarget = new THREE.Vector3(
      THREE.MathUtils.lerp(0.02, 0.01, ease),
      THREE.MathUtils.lerp(0.61, 0.65, ease),
      THREE.MathUtils.lerp(-0.44, -0.44, ease)
    );
    camera.position.copy(camPos);
    camera.lookAt(lookTarget);

    // 3. Subtle train rail-joint jolt
    const tc = (t * 1.48) % 1.0;
    const c1 = Math.exp(-Math.pow((tc - 0.14) * 18.0, 2.0));
    const c2 = Math.exp(-Math.pow((tc - 0.29) * 18.0, 2.0));
    const railJolt = (c1 + c2 * 0.72) * -0.004;
    trainDynamicGroup.position.set(
      Math.sin(t * 1.25) * 0.003,
      Math.sin(t * 2.15) * 0.0025 + railJolt,
      0.0
    );
    trainDynamicGroup.rotation.z = Math.sin(t * 1.6) * 0.0018;

    // 4. Compute camera-relative Loomis Head Yaw & Pitch!
    // Girl torso faces charRig.rotation.y (+0.14 rad toward +Z/+X).
    // From 0..1.35s she gazes slightly right/down at her pink book;
    // After 1.55s she subtly turns her head gently toward the camera/window angle!
    const camAzimuth = Math.atan2(camPos.x - charRig.position.x, camPos.z - charRig.position.z);
    const turnBeat = THREE.MathUtils.smoothstep(t, 1.55, 2.75);
    const headWorldYaw = THREE.MathUtils.lerp(0.32, 0.04, turnBeat) + Math.sin(t * 1.8) * 0.025;
    const headWorldPitch = THREE.MathUtils.lerp(-0.24, -0.10, turnBeat) + Math.sin(t * 2.2) * 0.02;

    const relYaw = headWorldYaw - camAzimuth;
    const relPitch = headWorldPitch;
    const breath = Math.sin(t * ((Math.PI * 2) / 2.8) - 0.4) * 0.5 + 0.5;
    const blink = computeBlink(t);

    // Gentle head subtle float synced with breathing
    headLayer.mesh.position.y = 0.985 + breath * 0.005;
    handsBookLayer.mesh.position.y = 0.72 + breath * 0.004;

    const state = {
      time: t,
      breath,
      blink,
      poleSweep,
      relYaw,
      relPitch,
    };

    // 5. Repaint all 4 depth-separated 2.5D painted layers & sync uniforms
    paintBackHair(backHairLayer.ctx, backHairLayer.canvas.width, backHairLayer.canvas.height, state);
    paintSeatedBody(bodyLayer.ctx, bodyLayer.canvas.width, bodyLayer.canvas.height, state);
    paintLoomisHead(headLayer.ctx, headLayer.canvas.width, headLayer.canvas.height, state);
    paintHandsAndBook(handsBookLayer.ctx, handsBookLayer.canvas.width, handsBookLayer.canvas.height, state);

    for (const layer of characterLayers) {
      layer.tex.needsUpdate = true;
      layer.uniforms.uSweep.value = poleSweep;
      layer.uniforms.uSweepCenter.value = sweepCenter;
    }
  }

  updateAtTime(0.0);
  return { scene, camera, updateAtTime };
}

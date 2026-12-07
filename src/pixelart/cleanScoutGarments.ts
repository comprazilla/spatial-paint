import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../engine/deform';
import type { MeshShell } from '../engine/types';

export interface CleanMeshGeometryData {
  geo: THREE.BufferGeometry;
  restPos: Float32Array;
  restNorm: Float32Array;
  posAttr: THREE.BufferAttribute;
  normAttr: THREE.BufferAttribute;
  xs: Float32Array;
  ys: Float32Array;
  zs: Float32Array;
}

/**
 * Samples the real anatomical torso surface radius from `shell` at `(y, theta)` where
 * `theta = 0` is front (+Z), `+PI/2` is +X side, `±PI` is back (-Z).
 * Used so our clean continuous edge-loop jacket, belt, harness, and waist sash hug
 * the exact reconstructed male/female torso with ZERO jagged triangle cutouts!
 */
function buildTorsoRadialSampler(shell: MeshShell) {
  const nY = 28;
  const nA = 36;
  const minY = -150;
  const maxY = 92;
  const gridR = new Float32Array(nY * nA);
  const gridCnt = new Float32Array(nY * nA);

  const rig = shell.rig;
  const V = shell.verts.length;
  for (let i = 0; i < V; i++) {
    if (rig.armSide[i] !== 0) continue;
    const x = shell.restX[i];
    const y = shell.restY[i];
    const z = shell.restZ[i];
    if (y < minY || y > maxY) continue;
    const iy = clamp(Math.floor(((y - minY) / (maxY - minY)) * nY), 0, nY - 1);
    let ang = Math.atan2(x, z); // -PI..PI, 0 = front (+Z)
    if (ang < 0) ang += Math.PI * 2;
    const ia = clamp(Math.floor((ang / (Math.PI * 2)) * nA), 0, nA - 1);
    const r = Math.hypot(x, z);
    const idx = iy * nA + ia;
    if (r > gridR[idx]) gridR[idx] = r;
    gridCnt[idx] = 1;
  }

  // Fill any empty angle/height cell from neighbors smoothly
  for (let pass = 0; pass < 4; pass++) {
    for (let iy = 0; iy < nY; iy++) {
      for (let ia = 0; ia < nA; ia++) {
        const idx = iy * nA + ia;
        if (gridCnt[idx] > 0) continue;
        let sum = 0;
        let cnt = 0;
        const iaL = (ia + nA - 1) % nA;
        const iaR = (ia + 1) % nA;
        if (gridCnt[iy * nA + iaL]) { sum += gridR[iy * nA + iaL]; cnt++; }
        if (gridCnt[iy * nA + iaR]) { sum += gridR[iy * nA + iaR]; cnt++; }
        if (iy > 0 && gridCnt[(iy - 1) * nA + ia]) { sum += gridR[(iy - 1) * nA + ia]; cnt++; }
        if (iy < nY - 1 && gridCnt[(iy + 1) * nA + ia]) { sum += gridR[(iy + 1) * nA + ia]; cnt++; }
        if (cnt > 0) {
          gridR[idx] = sum / cnt;
          gridCnt[idx] = 1;
        }
      }
    }
  }

  // 2 smooth averaging passes preserving local convex peaks (bust/pecs) so fitted tops never clip
  const tmp = new Float32Array(gridR.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let iy = 0; iy < nY; iy++) {
      for (let ia = 0; ia < nA; ia++) {
        const iaL = (ia + nA - 1) % nA;
        const iaR = (ia + 1) % nA;
        const iyD = Math.max(0, iy - 1);
        const iyU = Math.min(nY - 1, iy + 1);
        const avg =
          gridR[iy * nA + ia] * 0.44 +
          gridR[iy * nA + iaL] * 0.16 +
          gridR[iy * nA + iaR] * 0.16 +
          gridR[iyD * nA + ia] * 0.12 +
          gridR[iyU * nA + ia] * 0.12;
        tmp[iy * nA + ia] = Math.max(avg, gridR[iy * nA + ia]);
      }
    }
    gridR.set(tmp);
  }

  return (y: number, theta: number): number => {
    const fy = clamp(((y - minY) / (maxY - minY)) * (nY - 1), 0, nY - 1);
    let ang = theta % (Math.PI * 2);
    if (ang < 0) ang += Math.PI * 2;
    const fa = (ang / (Math.PI * 2)) * nA;
    const y0 = Math.floor(fy);
    const y1 = Math.min(nY - 1, y0 + 1);
    const a0 = Math.floor(fa) % nA;
    const a1 = (a0 + 1) % nA;
    const ty = fy - y0;
    const ta = fa - Math.floor(fa);
    const r00 = gridR[y0 * nA + a0];
    const r01 = gridR[y0 * nA + a1];
    const r10 = gridR[y1 * nA + a0];
    const r11 = gridR[y1 * nA + a1];
    return lerp(lerp(r00, r01, ta), lerp(r10, r11, ta), ty);
  };
}

function finalizeCleanMesh(pos: number[], uv: number[], idx: number[]): CleanMeshGeometryData {
  const geo = new THREE.BufferGeometry();
  const restPos = new Float32Array(pos);
  const livePos = new Float32Array(pos);
  const posAttr = new THREE.BufferAttribute(livePos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const computedNorm = geo.attributes.normal.array as Float32Array;
  const restNorm = new Float32Array(computedNorm);
  const liveNorm = new Float32Array(computedNorm);
  const normAttr = new THREE.BufferAttribute(liveNorm, 3);
  normAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('normal', normAttr);

  const N = restPos.length / 3;
  const xs = new Float32Array(N);
  const ys = new Float32Array(N);
  const zs = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    xs[i] = restPos[i * 3];
    ys[i] = restPos[i * 3 + 1];
    zs[i] = restPos[i * 3 + 2];
  }

  return { geo, restPos, restNorm, posAttr, normAttr, xs, ys, zs };
}

/**
 * Builds a clean, continuous edge-loop Survey Corps Cropped Jacket (torso + crisp open V-lapel +
 * raised jacket collar + fitted anatomical sleeves with clean wrist cuffs).
 * ZERO jagged sawtooth triangle cutouts & ZERO primitive geometries!
 */
export function buildCleanCroppedJacket(shell: MeshShell): CleanMeshGeometryData {
  const sampleR = buildTorsoRadialSampler(shell);
  const rig = shell.rig;
  const shoulderY = rig.posX.shoulder[1];
  const hipY = rig.legPosX.hip[1];
  const waistY = lerp(hipY, shoulderY, 0.42);
  const topY = shoulderY + 22;
  const botY = waistY + 14;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // 1. Torso Jacket Shell (wraps cleanly from front-left lapel -> back -> front-right lapel!)
  const nU = 34;
  const nV = 14;
  const baseTorsoV = 0;

  for (let iv = 0; iv <= nV; iv++) {
    const vf = iv / nV; // 0 = top collar/shoulder, 1 = crisp cropped waist hem
    const y = lerp(topY, botY, vf);
    // Clean V-shaped front jacket opening framing Levi's white pleated cravat
    const openAngle = lerp(0.30, 0.46, Math.pow(vf, 0.85));

    for (let iu = 0; iu <= nU; iu++) {
      const uf = iu / nU;
      const theta = lerp(openAngle, Math.PI * 2 - openAngle, uf);
      const nearLapel = smoothstep(0.12, 0.0, Math.min(uf, 1 - uf));
      const nearCollar = smoothstep(0.22, 0.0, vf);
      const r = sampleR(y, theta) + 3.2 + nearLapel * 1.4 + nearCollar * 2.2;
      const x = Math.sin(theta) * r;
      const z = Math.cos(theta) * r;
      pos.push(x, y + nearCollar * 2.5, z);
      uv.push(uf, vf);
    }
  }

  const rowT = nU + 1;
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = baseTorsoV + iv * rowT + iu;
      const b = a + 1;
      const c = a + rowT;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  // 2. Fitted Anatomical Sleeves with Crisp Folded Wrist Cuffs (both +X and -X arms!)
  for (const side of [1, -1] as const) {
    const sideRig = side > 0 ? rig.posX : rig.negX;
    const sh = new THREE.Vector3(...sideRig.shoulder);
    const el = new THREE.Vector3(...sideRig.elbow);
    const wr = new THREE.Vector3(...sideRig.wrist);

    // Measure actual arm cross-section radius along shoulder -> elbow -> wrist from real shell!
    const nLen = 14;
    const nRad = 14;
    const baseSleeveV = pos.length / 3;

    // Sample actual arm radii at 3 anatomical stations
    const armStations: THREE.Vector3[] = [];
    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = new THREE.Vector3();
      if (t < 0.5) {
        p.lerpVectors(sh, el, t * 2);
      } else {
        p.lerpVectors(el, wr, (t - 0.5) * 2);
      }
      // Pull sleeve start slightly onto outer deltoid so shoulder transition is sealed
      if (il === 0) p.x -= side * 5.0;
      armStations.push(p);
    }

    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = armStations[il];
      const pPrev = armStations[Math.max(0, il - 1)];
      const pNext = armStations[Math.min(nLen, il + 1)];
      const tan = new THREE.Vector3().subVectors(pNext, pPrev).normalize();

      // Stable orthonormal basis around arm axis
      const upRef = new THREE.Vector3(0, 1, 0);
      const b1 = new THREE.Vector3().crossVectors(tan, upRef);
      if (b1.lengthSq() < 0.01) b1.set(0, 0, 1);
      b1.normalize();
      const b2 = new THREE.Vector3().crossVectors(b1, tan).normalize();

      // Natural tailored anatomical sleeve radius (deltoid cap -> bicep -> elbow -> crisp cuff)
      const baseR =
        t < 0.25
          ? lerp(19.5, 16.5, t / 0.25)
          : t < 0.65
            ? lerp(16.5, 13.8, (t - 0.25) / 0.4)
            : lerp(13.8, 12.2, (t - 0.65) / 0.35);
      // Slight cuff flare right at wrist edge
      const cuffFlare = smoothstep(0.88, 1.0, t) * 1.6;
      const rad = baseR + cuffFlare;

      for (let ir = 0; ir <= nRad; ir++) {
        const phi = (ir / nRad) * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        // Subtle oval anatomical sleeve cross-section (slightly deeper vertically at shoulder)
        const ovalY = 1.0 + (1 - t) * 0.16;
        const vx = p.x + (b1.x * c + b2.x * s * ovalY) * rad;
        const vy = p.y + (b1.y * c + b2.y * s * ovalY) * rad;
        const vz = p.z + (b1.z * c + b2.z * s * ovalY) * rad;
        pos.push(vx, vy, vz);
        uv.push(ir / nRad, t);
      }
    }

    const rowS = nRad + 1;
    for (let il = 0; il < nLen; il++) {
      for (let ir = 0; ir < nRad; ir++) {
        const a = baseSleeveV + il * rowS + ir;
        const b = a + 1;
        const c = a + rowS;
        const d = c + 1;
        if (side > 0) {
          idx.push(a, c, b, b, c, d);
        } else {
          idx.push(a, b, c, b, d, c);
        }
      }
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds a crisp, smooth-hemmed Survey Corps Waist Sash / Skirt Flap wrapping the pelvis
 * with the classic open front split (ZERO jagged cutouts!).
 */
export function buildCleanWaistSash(shell: MeshShell): CleanMeshGeometryData {
  const sampleR = buildTorsoRadialSampler(shell);
  const rig = shell.rig;
  const shoulderY = rig.posX.shoulder[1];
  const hipY = rig.legPosX.hip[1];
  const waistY = lerp(hipY, shoulderY, 0.42);
  const topY = waistY + 6;
  const botY = hipY - 56;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const nU = 34;
  const nV = 10;

  for (let iv = 0; iv <= nV; iv++) {
    const vf = iv / nV;
    const y = lerp(topY, botY, vf);
    // Crisp Scout waist flap front opening widens gently downward
    const openAngle = lerp(0.10, 0.44, smoothstep(0.15, 1.0, vf));

    for (let iu = 0; iu <= nU; iu++) {
      const uf = iu / nU;
      const theta = lerp(openAngle, Math.PI * 2 - openAngle, uf);
      const fold = Math.sin(uf * Math.PI * 8.0) * (0.4 + vf * 1.4);
      const r = sampleR(y, theta) + 3.0 + vf * 3.8 + fold;
      pos.push(Math.sin(theta) * r, y, Math.cos(theta) * r);
      uv.push(uf, vf);
    }
  }

  const row = nU + 1;
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds clean, continuous leather ODM Harness Straps (waist belt + crossed chest/back straps +
 * twin thigh harness bands) with crisp straight edges (ZERO jagged edges, ZERO BoxGeometry!).
 */
export function buildCleanHarnessStraps(shell: MeshShell): CleanMeshGeometryData {
  const sampleR = buildTorsoRadialSampler(shell);
  const rig = shell.rig;
  const shoulderY = rig.posX.shoulder[1];
  const hipY = rig.legPosX.hip[1];
  const waistY = lerp(hipY, shoulderY, 0.42);

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const addHorizontalBand = (centerY: number, halfH: number, radialOff: number) => {
    const nU = 36;
    const baseV = pos.length / 3;
    for (let iv = 0; iv <= 1; iv++) {
      const y = centerY + (iv === 0 ? halfH : -halfH);
      for (let iu = 0; iu <= nU; iu++) {
        const uf = iu / nU;
        const theta = uf * Math.PI * 2;
        const r = sampleR(y, theta) + radialOff;
        pos.push(Math.sin(theta) * r, y, Math.cos(theta) * r);
        uv.push(uf, iv);
      }
    }
    const row = nU + 1;
    for (let iu = 0; iu < nU; iu++) {
      const a = baseV + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  };

  // 1. Main leather waist belt + lower hip equipment belt
  addHorizontalBand(waistY + 5, 4.6, 5.2);
  addHorizontalBand(hipY + 8, 3.8, 5.4);

  // 2. Twin vertical shoulder-to-waist harness straps (front + back clean continuous ribbons)
  for (const side of [1, -1] as const) {
    for (const faceDir of [1, -1] as const) {
      const nV = 12;
      const baseV = pos.length / 3;
      const halfW = 0.085; // angular width in radians (~3.8u clean strap width)
      for (let iv = 0; iv <= nV; iv++) {
        const vf = iv / nV;
        const y = lerp(shoulderY + 12, waistY + 4, vf);
        const centerTheta =
          faceDir > 0
            ? side * lerp(0.58, 0.42, vf)
            : Math.PI - side * lerp(0.58, 0.42, vf);
        for (let iu = 0; iu <= 1; iu++) {
          const theta = centerTheta + (iu === 0 ? -halfW : halfW);
          const r = sampleR(y, theta) + 5.1;
          pos.push(Math.sin(theta) * r, y, Math.cos(theta) * r);
          uv.push(iu, vf);
        }
      }
      for (let iv = 0; iv < nV; iv++) {
        const a = baseV + iv * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
    }
  }

  // 3. Twin upper thigh leather ODM straps (wrapped cleanly around each leg axis!)
  for (const side of [1, -1] as const) {
    const leg = side > 0 ? rig.legPosX : rig.legNegX;
    const strapY = lerp(leg.hip[1], leg.knee[1], 0.44);
    const legCx = lerp(leg.hip[0], leg.knee[0], 0.44);
    const legCz = lerp(leg.hip[2], leg.knee[2], 0.44);
    const nU = 18;
    const baseV = pos.length / 3;
    const radX = 21.5;
    const radZ = 22.0;
    for (let iv = 0; iv <= 1; iv++) {
      const y = strapY + (iv === 0 ? 4.2 : -4.2);
      for (let iu = 0; iu <= nU; iu++) {
        const phi = (iu / nU) * Math.PI * 2;
        pos.push(legCx + Math.sin(phi) * radX, y, legCz + Math.cos(phi) * radZ);
        uv.push(iu / nU, iv);
      }
    }
    const row = nU + 1;
    for (let iu = 0; iu < nU; iu++) {
      const a = baseV + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds a custom beveled polygonal Ultrahard-Steel ODM Blade + Angled Handguard + Trigger Grip
 * (ZERO BoxGeometry or CylinderGeometry — pure custom faceted blade BufferGeometry!).
 * `reverseGrip = true` builds Levi's signature reverse-grip right blade!
 */
export function buildCleanODMBladeGeometry(reverseGrip: boolean): THREE.BufferGeometry {
  const dir = reverseGrip ? -1 : 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const pushTri = (a: number[], b: number[], c: number[]) => {
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uv.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
    idx.push(base, base + 1, base + 2);
  };

  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  // Blade spans along local +Z (forward grip) or -Z (reverse grip), razor edge facing +Y/-Y
  const zGripBack = -dir * 22;
  const zGuard = dir * 12;
  const zTipStart = dir * 158;
  const zTip = dir * 182;

  // 1. Tapered Diamond-Beveled Ultrahard Steel Blade (sharp dorsal spine + keen beveled edge!)
  const wBase = 2.6;
  const wTip = 1.4;
  const hSpine = 7.2;
  const hEdge = -5.4;

  const gSpine = [0, hSpine, zGuard];
  const gEdge = [0, hEdge, zGuard];
  const gSideL = [wBase, 1.0, zGuard];
  const gSideR = [-wBase, 1.0, zGuard];

  const tSpine = [0, hSpine * 0.86, zTipStart];
  const tEdge = [0, hEdge * 0.72, zTipStart];
  const tSideL = [wTip, 0.8, zTipStart];
  const tSideR = [-wTip, 0.8, zTipStart];

  const tipPt = [0, hSpine * 0.88, zTip]; // iconic diagonal box-cutter AoT sword tip!

  // Left & Right upper/lower bevel planes
  pushQuad(gSpine, gSideL, tSideL, tSpine);
  pushQuad(gSideL, gEdge, tEdge, tSideL);
  pushQuad(gSpine, tSpine, tSideR, gSideR);
  pushQuad(gSideR, tSideR, tEdge, gEdge);

  // Diagonal beveled tip faces
  pushTri(tSpine, tSideL, tipPt);
  pushTri(tSideL, tEdge, tipPt);
  pushTri(tSpine, tipPt, tSideR);
  pushTri(tSideR, tipPt, tEdge);

  // 2. Angled Handguard Collar (octagonal faceted steel collar — zero primitives!)
  const guardW = 5.4;
  const guardH = 12.5;
  const zG0 = zGuard - dir * 5.5;
  const zG1 = zGuard + dir * 2.5;
  const pts0 = [
    [0, guardH, zG0],
    [guardW, 2, zG0],
    [0, -guardH * 0.72, zG0],
    [-guardW, 2, zG0],
  ];
  const pts1 = [
    [0, guardH * 0.85, zG1],
    [guardW * 0.85, 2, zG1],
    [0, -guardH * 0.62, zG1],
    [-guardW * 0.85, 2, zG1],
  ];
  for (let k = 0; k < 4; k++) {
    const kn = (k + 1) % 4;
    pushQuad(pts0[k], pts0[kn], pts1[kn], pts1[k]);
  }

  // 3. Sculpted Trigger Handle Grip (faceted ergonomic hilt)
  const gW = 3.6;
  const gH = 6.2;
  const h0 = [
    [0, gH, zGripBack],
    [gW, 0, zGripBack],
    [0, -gH, zGripBack],
    [-gW, 0, zGripBack],
  ];
  const h1 = [
    [0, gH * 0.9, zG0],
    [gW * 0.9, 0, zG0],
    [0, -gH * 0.9, zG0],
    [-gW * 0.9, 0, zG0],
  ];
  for (let k = 0; k < 4; k++) {
    const kn = (k + 1) % 4;
    pushQuad(h0[k], h0[kn], h1[kn], h1[k]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export interface ActionVFXBundle {
  group: THREE.Group;
  slashCycloneMesh: THREE.Mesh;
  slashCycloneMat: THREE.ShaderMaterial;
  xSlashMesh: THREE.Mesh;
  xSlashMat: THREE.ShaderMaterial;
  sparksMesh: THREE.Mesh;
  sparksMat: THREE.ShaderMaterial;
  speedLinesMesh: THREE.Mesh;
  speedLinesMat: THREE.ShaderMaterial;
  dustMesh: THREE.Mesh;
  dustMat: THREE.ShaderMaterial;
  dispose: () => void;
}

/**
 * Creates 100% custom polygonal 2.5D Anime Action VFX meshes (curved 3D blade slash smear arcs,
 * X-slash impact cross, diamond steel sparks, kinetic speed streaks, and landing dust ribbons)
 * rendered through the exact same PixelArtHDCompositor so every VFX stroke has crisp pixel art!
 * ZERO spheres, ZERO cylinders, ZERO boxes!
 */
export function buildActionVFXBundle(): ActionVFXBundle {
  const group = new THREE.Group();

  const makeVfxShader = (colorA: string, colorB: string) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uAlpha: { value: 0.0 },
        uColorA: { value: new THREE.Color(colorA) },
        uColorB: { value: new THREE.Color(colorB) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uAlpha;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        void main() {
          // Sharp anime smear taper along U & bright core along V
          float tailFade = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
          float edgeSoft = 1.0 - abs(vUv.y * 2.0 - 1.0);
          float mask = step(0.18, tailFade * edgeSoft * uAlpha);
          if (mask < 0.5) discard;
          vec3 col = mix(uColorA, uColorB, smoothstep(0.35, 0.85, edgeSoft * vUv.x));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
    });

  // 1. Curved Twin 3D Blade Cyclone Smear Ribbons (Levi's spinning attack!)
  const buildArcRibbonGeo = (arcs: { rIn: number; rOut: number; yOff: number; tilt: number; a0: number; a1: number }[]) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const segs = 28;
    for (const arc of arcs) {
      const baseV = pos.length / 3;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = lerp(arc.a0, arc.a1, u);
        const taper = Math.sin(u * Math.PI);
        const rMid = (arc.rIn + arc.rOut) * 0.5;
        const halfW = (arc.rOut - arc.rIn) * 0.5 * (0.25 + taper * 0.85);
        const r0 = rMid - halfW;
        const r1 = rMid + halfW;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const yTilt = sa * arc.tilt;
        pos.push(ca * r0, arc.yOff + yTilt, sa * r0);
        uv.push(u, 0);
        pos.push(ca * r1, arc.yOff + yTilt * 1.15, sa * r1);
        uv.push(u, 1);
      }
      for (let i = 0; i < segs; i++) {
        const a = baseV + i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    return g;
  };

  const cycloneGeo = buildArcRibbonGeo([
    { rIn: 115, rOut: 215, yOff: 18, tilt: 44, a0: 0.0, a1: Math.PI * 1.45 },
    { rIn: 105, rOut: 195, yOff: -12, tilt: -38, a0: Math.PI, a1: Math.PI * 2.42 },
  ]);
  const slashCycloneMat = makeVfxShader('#7ee8ff', '#ffffff');
  const slashCycloneMesh = new THREE.Mesh(cycloneGeo, slashCycloneMat);
  slashCycloneMesh.frustumCulled = false;
  slashCycloneMesh.visible = false;
  group.add(slashCycloneMesh);

  // 2. Climax Twin-Blade X-Slash Smear Arcs
  const xSlashGeo = buildArcRibbonGeo([
    { rIn: 100, rOut: 220, yOff: 8, tilt: 92, a0: -0.95, a1: 0.95 },
    { rIn: 100, rOut: 220, yOff: 8, tilt: -92, a0: -0.95, a1: 0.95 },
  ]);
  const xSlashMat = makeVfxShader('#ffbe58', '#ffffff');
  const xSlashMesh = new THREE.Mesh(xSlashGeo, xSlashMat);
  xSlashMesh.frustumCulled = false;
  xSlashMesh.visible = false;
  group.add(xSlashMesh);

  // 3. Sharp Diamond Steel Sparks (custom elongated 4-point spark shards — zero spheres!)
  const sparkPos: number[] = [];
  const sparkUv: number[] = [];
  const sparkIdx: number[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const elev = ((i * 7) % 11) / 11 * 1.2 - 0.6;
    const dist = 125 + ((i * 37) % 85);
    const len = 34 + ((i * 19) % 28);
    const wid = 4.5 + (i % 3) * 1.6;
    const dx = Math.cos(a) * Math.cos(elev);
    const dy = Math.sin(elev);
    const dz = Math.sin(a) * Math.cos(elev);
    const sx = -Math.sin(a);
    const sz = Math.cos(a);
    const cx = dx * dist;
    const cy = dy * dist;
    const cz = dz * dist;
    const b = sparkPos.length / 3;
    sparkPos.push(
      cx - dx * len * 0.5, cy - dy * len * 0.5, cz - dz * len * 0.5,
      cx + sx * wid, cy + wid * 0.5, cz + sz * wid,
      cx + dx * len * 0.5, cy + dy * len * 0.5, cz + dz * len * 0.5,
      cx - sx * wid, cy - wid * 0.5, cz - sz * wid
    );
    sparkUv.push(0.2, 0.5, 0.5, 0.9, 0.9, 0.5, 0.5, 0.1);
    sparkIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const sparksGeo = new THREE.BufferGeometry();
  sparksGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparkPos), 3));
  sparksGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(sparkUv), 2));
  sparksGeo.setIndex(sparkIdx);
  const sparksMat = makeVfxShader('#ffae42', '#fff7d6');
  const sparksMesh = new THREE.Mesh(sparksGeo, sparksMat);
  sparksMesh.frustumCulled = false;
  sparksMesh.visible = false;
  group.add(sparksMesh);

  // 4. Diagonal Kinetic Anime Speed Lines (elongated tapered ribbon streaks around action!)
  const slPos: number[] = [];
  const slUv: number[] = [];
  const slIdx: number[] = [];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const r = 165 + (i % 3) * 48;
    const bx = Math.cos(ang) * r;
    const bz = Math.sin(ang) * r;
    const by = -90 + ((i * 53) % 240);
    const len = 135 + (i % 4) * 30;
    const w = 3.2;
    const b = slPos.length / 3;
    slPos.push(
      bx - w, by - len * 0.5, bz,
      bx + w, by - len * 0.5, bz,
      bx + 26 + w, by + len * 0.5, bz - 18,
      bx + 26 - w, by + len * 0.5, bz - 18
    );
    slUv.push(0.05, 0.2, 0.05, 0.8, 0.95, 0.8, 0.95, 0.2);
    slIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const speedLinesGeo = new THREE.BufferGeometry();
  speedLinesGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(slPos), 3));
  speedLinesGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(slUv), 2));
  speedLinesGeo.setIndex(slIdx);
  const speedLinesMat = makeVfxShader('#ffe2b0', '#ffffff');
  const speedLinesMesh = new THREE.Mesh(speedLinesGeo, speedLinesMat);
  speedLinesMesh.frustumCulled = false;
  speedLinesMesh.visible = false;
  group.add(speedLinesMesh);

  // 5. Tactical Landing Dust Plume Ribbons (curved ground shockwave crescents — zero spheres!)
  const dustGeo = buildArcRibbonGeo([
    { rIn: 48, rOut: 122, yOff: -378, tilt: 16, a0: 0.0, a1: Math.PI * 0.82 },
    { rIn: 52, rOut: 128, yOff: -372, tilt: -14, a0: Math.PI * 0.95, a1: Math.PI * 1.85 },
    { rIn: 32, rOut: 95, yOff: -356, tilt: 22, a0: Math.PI * 0.35, a1: Math.PI * 1.35 },
  ]);
  const dustMat = makeVfxShader('#c9a68a', '#f2e0ce');
  const dustMesh = new THREE.Mesh(dustGeo, dustMat);
  dustMesh.frustumCulled = false;
  dustMesh.visible = false;
  group.add(dustMesh);

  return {
    group,
    slashCycloneMesh,
    slashCycloneMat,
    xSlashMesh,
    xSlashMat,
    sparksMesh,
    sparksMat,
    speedLinesMesh,
    speedLinesMat,
    dustMesh,
    dustMat,
    dispose: () => {
      cycloneGeo.dispose();
      slashCycloneMat.dispose();
      xSlashGeo.dispose();
      xSlashMat.dispose();
      sparksGeo.dispose();
      sparksMat.dispose();
      speedLinesGeo.dispose();
      speedLinesMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
    },
  };
}

/**
 * Builds a clean, repeating-quad Anime Short-Sleeve White Blouse (torso + collarbone neckline + fitted short sleeves).
 * Samples the real anatomical arm envelope at shoulder/bicep so sleeves hug cleanly without floating wings.
 * ZERO primitive geometries!
 */
export function buildQuadBlusaMesh(shell: MeshShell): CleanMeshGeometryData {
  const sampleR = buildTorsoRadialSampler(shell);
  const rig = shell.rig;
  const V = shell.verts.length;
  const shoulderY = rig.posX.shoulder[1];
  const hipY = rig.legPosX.hip[1];
  const waistY = lerp(hipY, shoulderY, 0.40);
  const topY = shoulderY + 4.5;
  const botY = waistY - 5.0;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // 1. Torso Blouse Tube with natural clavicle neckline
  const nU = 32;
  const nV = 14;
  const baseTorsoV = 0;

  for (let iv = 0; iv <= nV; iv++) {
    const vf = iv / nV; // 0 = collar, 1 = bottom hem
    const y = lerp(topY, botY, vf);

    for (let iu = 0; iu <= nU; iu++) {
      const uf = iu / nU;
      const theta = uf * Math.PI * 2;
      const isFront = Math.cos(theta); // 1 = front (+Z), -1 = back (-Z)
      const frontScoop = Math.max(0, isFront);
      const backScoop = Math.max(0, -isFront);
      const scoopDrop = (1 - vf) * (frontScoop * 6.5 + backScoop * 2.2);
      const r = sampleR(y, theta) + 2.4 + (1 - vf) * 0.6 + vf * 1.4;
      const x = Math.sin(theta) * r;
      const z = Math.cos(theta) * r;
      pos.push(x, y - scoopDrop, z);
      uv.push(uf, vf);
    }
  }

  const rowT = nU + 1;
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = baseTorsoV + iv * rowT + iu;
      const b = a + 1;
      const c = a + rowT;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  // 2. Fitted Short Blouse Sleeves (+X and -X arms) sampled from actual shell arm radii
  for (const side of [1, -1] as const) {
    const sideRig = side > 0 ? rig.posX : rig.negX;
    const sh = new THREE.Vector3(...sideRig.shoulder);
    const el = new THREE.Vector3(...sideRig.elbow);
    const armAxis = new THREE.Vector3().subVectors(el, sh);
    const armLen = Math.max(1, armAxis.length());
    const armDir = armAxis.clone().divideScalar(armLen);

    const nLen = 7;
    const nRad = 12;
    const baseSleeveV = pos.length / 3;

    const armStations: THREE.Vector3[] = [];
    const armRadii: number[] = [];
    for (let il = 0; il <= nLen; il++) {
      const t = (il / nLen) * 0.44; // shoulder down to mid-upper arm
      const p = new THREE.Vector3().lerpVectors(sh, el, t);
      if (il === 0) {
        p.x -= side * 5.2;
        p.y -= 1.2;
      }

      // Measure actual anatomical arm radius around this station from shell vertices
      const projCenter = armDir.dot(new THREE.Vector3().subVectors(p, sh));
      let maxArmR = 0;
      for (let vi = 0; vi < V; vi++) {
        if (rig.armSide[vi] !== side) continue;
        const dx = shell.restX[vi] - sh.x;
        const dy = shell.restY[vi] - sh.y;
        const dz = shell.restZ[vi] - sh.z;
        const proj = dx * armDir.x + dy * armDir.y + dz * armDir.z;
        if (Math.abs(proj - projCenter) > 18) continue;
        const px = shell.restX[vi] - p.x;
        const py = shell.restY[vi] - p.y;
        const pz = shell.restZ[vi] - p.z;
        const axial = px * armDir.x + py * armDir.y + pz * armDir.z;
        const radSq = px * px + py * py + pz * pz - axial * axial;
        if (radSq > 0) {
          const r = Math.sqrt(radSq);
          if (r > maxArmR && r < 24) maxArmR = r;
        }
      }
      const baseR = maxArmR > 5 ? maxArmR : lerp(11.8, 9.2, t / 0.44);
      const sleeveOffset = lerp(2.2, 3.0, il / nLen);
      armStations.push(p);
      armRadii.push(clamp(baseR + sleeveOffset, 9.5, 16.5));
    }

    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = armStations[il];
      const pPrev = armStations[Math.max(0, il - 1)];
      const pNext = armStations[Math.min(nLen, il + 1)];
      const tan = new THREE.Vector3().subVectors(pNext, pPrev).normalize();

      const upRef = new THREE.Vector3(0, 1, 0);
      let b1 = new THREE.Vector3().crossVectors(tan, upRef);
      if (b1.lengthSq() < 0.01) b1.set(0, 0, 1);
      b1.normalize();
      const b2 = new THREE.Vector3().crossVectors(b1, tan).normalize();

      const rad = armRadii[il];

      for (let ir = 0; ir <= nRad; ir++) {
        const phi = (ir / nRad) * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const vx = p.x + (b1.x * c + b2.x * s) * rad;
        let vy = p.y + (b1.y * c + b2.y * s) * rad;
        const vz = p.z + (b1.z * c + b2.z * s) * rad;
        // Keep shoulder sleeve top smoothly tucked to shoulder height (no winged puff!)
        if (il <= 2 && vy > shoulderY + 4.5) {
          vy = lerp(vy, shoulderY + 4.2, 1 - il * 0.35);
        }
        pos.push(vx, vy, vz);
        uv.push(ir / nRad, t);
      }
    }

    const rowS = nRad + 1;
    for (let il = 0; il < nLen; il++) {
      for (let ir = 0; ir < nRad; ir++) {
        const a = baseSleeveV + il * rowS + ir;
        const b = a + 1;
        const c = a + rowS;
        const d = c + 1;
        if (side > 0) {
          idx.push(a, c, b, b, c, d);
        } else {
          idx.push(a, b, c, b, d, c);
        }
      }
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds clean, repeating-quad Dark Sweatpants / Calça Moletom (waistband + relaxed leg drapes + elastic ankle cuffs).
 * Samples the real anatomical cross-sectional leg envelope at every height so thighs & morphed hips never clip!
 * ZERO primitive geometries!
 */
export function buildQuadMoletomMesh(shell: MeshShell): CleanMeshGeometryData {
  const sampleR = buildTorsoRadialSampler(shell);
  const rig = shell.rig;
  const V = shell.verts.length;
  const shoulderY = rig.posX.shoulder[1];
  const hipY = rig.legPosX.hip[1];
  const waistY = lerp(hipY, shoulderY, 0.40);

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // 1. Pelvis Waistband & Upper Seat Tube (from waistY + 4 down to hipY - 22)
  const nU = 32;
  const nV = 6;
  const topY = waistY + 4;
  const botY = hipY - 22;

  for (let iv = 0; iv <= nV; iv++) {
    const vf = iv / nV;
    const y = lerp(topY, botY, vf);
    for (let iu = 0; iu <= nU; iu++) {
      const uf = iu / nU;
      const theta = uf * Math.PI * 2;
      const r = sampleR(y, theta) + 3.0 + vf * 1.6;
      pos.push(Math.sin(theta) * r, y, Math.cos(theta) * r);
      uv.push(uf, vf * 0.25);
    }
  }

  const rowW = nU + 1;
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = iv * rowW + iu;
      const b = a + 1;
      const c = a + rowW;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  // 2. Relaxed Sweatpants Legs (+X and -X legs) sampled from real leg cross-sections down to gathered ankle cuff
  for (const side of [1, -1] as const) {
    const legRig = side > 0 ? rig.legPosX : rig.legNegX;
    const hip = new THREE.Vector3(...legRig.hip);
    const knee = new THREE.Vector3(...legRig.knee);
    const ankle = new THREE.Vector3(...legRig.ankle);

    const nLen = 14;
    const nRad = 12;
    const baseLegV = pos.length / 3;

    // Collect actual vertices belonging to this leg (plus lower hip skirt near thigh root)
    const legVertIndices: number[] = [];
    for (let vi = 0; vi < V; vi++) {
      if (rig.armSide[vi] !== 0) continue;
      const vy = shell.restY[vi];
      const vx = shell.restX[vi];
      if (vy > hip.y + 18 || vy < ankle.y - 10) continue;
      if (rig.legSide[vi] === side || (vy > hip.y - 24 && vx * side > 2.5)) {
        legVertIndices.push(vi);
      }
    }

    const legStations: THREE.Vector3[] = [];
    const legAngRadii: Float32Array[] = [];

    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = new THREE.Vector3();
      if (t < 0.5) {
        p.lerpVectors(hip, knee, t * 2);
      } else {
        p.lerpVectors(knee, ankle, (t - 0.5) * 2);
      }

      // Refine station X/Z center to actual leg centroid at this Y height
      let sumX = 0;
      let sumZ = 0;
      let cnt = 0;
      const bandH = il === 0 ? 22 : 18;
      for (const vi of legVertIndices) {
        if (Math.abs(shell.restY[vi] - p.y) <= bandH) {
          sumX += shell.restX[vi];
          sumZ += shell.restZ[vi];
          cnt++;
        }
      }
      if (cnt >= 4) {
        p.x = lerp(p.x, sumX / cnt, 0.72);
        p.z = lerp(p.z, sumZ / cnt, 0.72);
      }
      legStations.push(p);
    }

    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = legStations[il];
      const pPrev = legStations[Math.max(0, il - 1)];
      const pNext = legStations[Math.min(nLen, il + 1)];
      const tan = new THREE.Vector3().subVectors(pNext, pPrev).normalize();

      const fwdRef = new THREE.Vector3(0, 0, 1);
      let b1 = new THREE.Vector3().crossVectors(tan, fwdRef);
      if (b1.lengthSq() < 0.01) b1.set(1, 0, 0);
      b1.normalize();
      const b2 = new THREE.Vector3().crossVectors(b1, tan).normalize();

      const rBins = new Float32Array(nRad);
      const bandH = il === 0 ? 22 : 20;
      for (const vi of legVertIndices) {
        if (Math.abs(shell.restY[vi] - p.y) > bandH) continue;
        const dx = shell.restX[vi] - p.x;
        const dz = shell.restZ[vi] - p.z;
        const u = dx * b1.x + dz * b1.z;
        const v = dx * b2.x + dz * b2.z;
        const r = Math.hypot(u, v);
        if (r > 36) continue;
        let ang = Math.atan2(v, u);
        if (ang < 0) ang += Math.PI * 2;
        const bin = clamp(Math.floor((ang / (Math.PI * 2)) * nRad), 0, nRad - 1);
        if (r > rBins[bin]) rBins[bin] = r;
      }

      // Fill and smooth radial envelope around this station
      const fallbackR =
        t < 0.45
          ? lerp(19.0, 14.5, t / 0.45)
          : t < 0.85
          ? lerp(14.5, 13.0, (t - 0.45) / 0.4)
          : lerp(13.0, 9.6, (t - 0.85) / 0.15);

      for (let ir = 0; ir < nRad; ir++) {
        if (rBins[ir] < 3.0) {
          const l = rBins[(ir + nRad - 1) % nRad];
          const rN = rBins[(ir + 1) % nRad];
          rBins[ir] = l > 3 && rN > 3 ? (l + rN) * 0.5 : Math.max(l, rN, fallbackR);
        }
      }
      const smoothed = new Float32Array(nRad);
      const clothDrape = t < 0.85 ? 3.8 + Math.sin(t * Math.PI * 6.0) * 0.7 : lerp(3.4, 2.2, (t - 0.85) / 0.15);
      for (let ir = 0; ir < nRad; ir++) {
        const l = rBins[(ir + nRad - 1) % nRad];
        const c = rBins[ir];
        const rN = rBins[(ir + 1) % nRad];
        const avg = c * 0.52 + l * 0.24 + rN * 0.24;
        smoothed[ir] = Math.max(avg, fallbackR * 0.92) + clothDrape;
      }
      legAngRadii.push(smoothed);

      for (let ir = 0; ir <= nRad; ir++) {
        const bin = ir % nRad;
        const rad = legAngRadii[il][bin];
        const phi = (ir / nRad) * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const vx = p.x + (b1.x * c + b2.x * s) * rad;
        const vy = p.y + (b1.y * c + b2.y * s) * rad;
        const vz = p.z + (b1.z * c + b2.z * s) * rad;
        pos.push(vx, vy, vz);
        uv.push(ir / nRad, 0.25 + t * 0.75);
      }
    }

    const rowL = nRad + 1;
    for (let il = 0; il < nLen; il++) {
      for (let ir = 0; ir < nRad; ir++) {
        const a = baseLegV + il * rowL + ir;
        const b = a + 1;
        const c = a + rowL;
        const d = c + 1;
        if (side > 0) {
          idx.push(a, c, b, b, c, d);
        } else {
          idx.push(a, b, c, b, d, c);
        }
      }
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds clean, repeating-quad Anime Casual Sneakers / Tênis (toe cap, tongue/laces plane, and rubber sole edge).
 * ZERO primitive geometries!
 */
export function buildQuadSneakersMesh(shell: MeshShell): CleanMeshGeometryData {
  const rig = shell.rig;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (const side of [1, -1] as const) {
    const legRig = side > 0 ? rig.legPosX : rig.legNegX;
    const ank = legRig.ankle;
    const baseSneakerV = pos.length / 3;

    // Station rings from upper sneaker collar (y = ank[1] + 6) down to sole (y = -414)
    const nRings = 5;
    const nRad = 12;

    const yLevels = [
      ank[1] + 6,
      ank[1] - 8,
      -396,
      -406,
      -414, // sole floor
    ];

    const rZLevels = [12.0, 16.5, 24.0, 27.5, 28.0];
    const rXLevels = [11.0, 12.0, 13.5, 14.5, 15.0];
    const zCenterShift = [0.0, 4.0, 12.0, 16.0, 17.0]; // foot projects forward!

    for (let ir = 0; ir < nRings; ir++) {
      const y = yLevels[ir];
      const rz = rZLevels[ir];
      const rx = rXLevels[ir];
      const cz = ank[2] + zCenterShift[ir];
      const cx = ank[0];

      for (let ia = 0; ia <= nRad; ia++) {
        const phi = (ia / nRad) * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const vx = cx + c * rx;
        const vy = y;
        const vz = cz + s * rz;
        pos.push(vx, vy, vz);
        uv.push(ia / nRad, ir / (nRings - 1));
      }
    }

    const row = nRad + 1;
    for (let ir = 0; ir < nRings - 1; ir++) {
      for (let ia = 0; ia < nRad; ia++) {
        const a = baseSneakerV + ir * row + ia;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (side > 0) {
          idx.push(a, c, b, b, c, d);
        } else {
          idx.push(a, b, c, b, d, c);
        }
      }
    }

    // Close bottom sole with clean quad cap
    const soleBase = baseSneakerV + (nRings - 1) * row;
    for (let k = 0; k < nRad / 2 - 1; k++) {
      const a = soleBase + k;
      const b = a + 1;
      const d = soleBase + (nRad - k);
      const c = d - 1;
      if (side > 0) {
        idx.push(a, c, b, a, d, c);
      } else {
        idx.push(a, b, c, a, c, d);
      }
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

export interface PrincessGownPatternOpts {
  baseRedHex: string;
  goldEmbroidery: boolean;
  corsetLacing: boolean;
  leatherBelt: boolean;
  laceCuffs: boolean;
  customPaintCanvas?: HTMLCanvasElement | null;
}

/**
 * Draws the 100% procedural 128x128 2D Pixel Art pattern sheet for Princess Eliana's Red Velvet Gown!
 * - `u = 0.5` (x = 64) is Center Front (+Z)
 * - `u = 0.0 / 1.0` (x = 0 / 127) is Center Back (-Z)
 * - `v = 0.00 .. 0.27` (y = 0 .. 34) is Fitted Bodice & High Collar
 * - `v = 0.27 .. 0.32` (y = 35 .. 41) is Brown Leather Belt & Gold Buckle
 * - `v = 0.32 .. 0.80` (y = 42 .. 102) is Pleated A-Line Skirt & Lower Gold Filigree Hem
 * - `v = 0.82 .. 0.98` (y = 105 .. 125) is Puff Shoulder + Bell Sleeves + Cream/Gold Lace Cuffs
 */
export function drawProceduralPrincessGownPattern(
  canvas: HTMLCanvasElement,
  opts: PrincessGownPatternOpts
): void {
  const S = 128;
  if (canvas.width !== S) canvas.width = S;
  if (canvas.height !== S) canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;

  const baseCol = new THREE.Color(opts.baseRedHex || '#a81c22');
  const darkCol = baseCol.clone().multiplyScalar(0.68);
  const deepCol = baseCol.clone().multiplyScalar(0.48);
  const litCol = baseCol.clone().lerp(new THREE.Color('#ff7a6e'), 0.22);

  const toHex = (c: THREE.Color) => '#' + c.getHexString();
  const baseHex = toHex(baseCol);
  const darkHex = toHex(darkCol);
  const deepHex = toHex(deepCol);
  const litHex = toHex(litCol);

  const goldBright = '#f6d265';
  const goldMid = '#d89e36';
  const goldDark = '#8c5a19';
  const creamLace = '#f4ead8';
  const beltBrown = '#4b2a1b';
  const beltDark = '#2d170e';

  // 1. Base Red Velvet fill
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);

  // 2. Vertical Velvet Pleat Shading on Skirt (y = 38 .. 103)
  for (let x = 0; x < S; x++) {
    const u = x / S;
    const pleatWave = Math.cos(u * Math.PI * 16.0); // 8 pleats around 360°
    if (pleatWave < -0.35) {
      ctx.fillStyle = pleatWave < -0.75 ? deepHex : darkHex;
      ctx.fillRect(x, 38, 1, 66);
    } else if (pleatWave > 0.55) {
      ctx.fillStyle = litHex;
      ctx.fillRect(x, 42, 1, 58);
    }
  }

  // Subtle bodice side contour shading
  for (let x = 0; x < S; x++) {
    const distSide = Math.min(Math.abs(x - 32), Math.abs(x - 96));
    if (distSide < 8) {
      ctx.fillStyle = darkHex;
      ctx.fillRect(x, 4, 1, 32);
    }
  }

  // 3. High Collar Gold Trim & Twin Gold-Ruby Cape Brooches (y = 0 .. 7)
  if (opts.goldEmbroidery) {
    ctx.fillStyle = deepHex;
    ctx.fillRect(0, 0, S, 3);
    ctx.fillStyle = goldMid;
    ctx.fillRect(0, 3, S, 2);
    ctx.fillStyle = goldBright;
    for (let x = 0; x < S; x += 2) {
      ctx.fillRect(x, 3, 1, 1);
    }

    // Front Bodice Vertical Gold Princess Seams & Center Bust Ornament (around x = 64)
    ctx.fillStyle = goldMid;
    ctx.fillRect(55, 6, 2, 29);
    ctx.fillRect(71, 6, 2, 29);
    ctx.fillStyle = goldBright;
    ctx.fillRect(56, 6, 1, 29);
    ctx.fillRect(71, 6, 1, 29);

    // Delicate gold neckline scroll on front chest (x = 57..71, y = 7..13)
    for (let dx = -6; dx <= 6; dx++) {
      const dy = Math.round((dx * dx) / 9);
      ctx.fillStyle = Math.abs(dx) % 2 === 0 ? goldBright : goldMid;
      ctx.fillRect(64 + dx, 8 + dy, 1, 2);
    }

    // Twin Round Gold & Ruby Cape Brooches at front collarbone (x = 53 and x = 75, y = 7)
    for (const bx of [52, 75]) {
      ctx.fillStyle = goldDark;
      ctx.fillRect(bx - 3, 5, 7, 7);
      ctx.fillStyle = goldBright;
      ctx.fillRect(bx - 2, 6, 5, 5);
      ctx.fillStyle = '#d9232e'; // Ruby gem center
      ctx.fillRect(bx - 1, 7, 3, 3);
      ctx.fillStyle = '#ff9e9e';
      ctx.fillRect(bx - 1, 7, 1, 1);
    }
  }

  // 4. Back Gold Criss-Cross Corset Lacing (`u` near 0 and 1 -> `x = 0..14` and `x = 114..127`)
  if (opts.corsetLacing) {
    // Dark velvet corset panel gap at center back seam (x = 0..3 and 125..127)
    ctx.fillStyle = deepHex;
    ctx.fillRect(0, 7, 5, 27);
    ctx.fillRect(S - 5, 7, 5, 27);

    // Gold vertical grommet rails at x = 8 and x = 119
    ctx.fillStyle = goldDark;
    ctx.fillRect(8, 7, 2, 27);
    ctx.fillRect(S - 10, 7, 2, 27);

    // Criss-cross X gold laces wrapping across the back seam!
    for (let cy = 9; cy <= 29; cy += 5) {
      for (let step = 0; step < 9; step++) {
        const lx1 = (step + S) % S;
        const lx2 = (S - 1 - step + S) % S;
        const ly = cy + Math.round((step / 8) * 4);
        const lyInv = cy + 4 - Math.round((step / 8) * 4);
        ctx.fillStyle = step % 2 === 0 ? goldBright : goldMid;
        ctx.fillRect(lx1, ly, 2, 1);
        ctx.fillRect(lx2, ly, 2, 1);
        ctx.fillRect(lx1, lyInv, 2, 1);
        ctx.fillRect(lx2, lyInv, 2, 1);
      }
    }
  }

  // 5. Brown Leather Waist Belt & Center Gold Buckle + Pointed Peplum Trim (y = 34 .. 41)
  if (opts.leatherBelt) {
    // Pointed V-peplum gold trim right below belt (y = 39..43)
    if (opts.goldEmbroidery) {
      for (let x = 0; x < S; x++) {
        const vDrop = Math.round(Math.max(0, 1 - Math.abs(x - 64) / 14) * 3);
        ctx.fillStyle = goldMid;
        ctx.fillRect(x, 39 + vDrop, 1, 2);
      }
    }

    // Leather belt strap
    ctx.fillStyle = beltDark;
    ctx.fillRect(0, 34, S, 5);
    ctx.fillStyle = beltBrown;
    ctx.fillRect(0, 35, S, 3);

    // Center Front Rectangular Gold Belt Buckle (x = 59 .. 69, y = 33 .. 39)
    ctx.fillStyle = goldDark;
    ctx.fillRect(59, 33, 11, 7);
    ctx.fillStyle = goldBright;
    ctx.fillRect(60, 34, 9, 5);
    ctx.fillStyle = beltBrown;
    ctx.fillRect(62, 35, 5, 3);
    ctx.fillStyle = goldBright;
    ctx.fillRect(64, 35, 2, 3); // buckle prong
  }

  // 6. Ornate Pixel-Art Gold Filigree / Arabesque Embroidery along Lower Skirt Hem (y = 85 .. 102)
  if (opts.goldEmbroidery) {
    // Double horizontal gold border bars near bottom hem (y = 97 and y = 100)
    ctx.fillStyle = goldDark;
    ctx.fillRect(0, 96, S, 6);
    ctx.fillStyle = deepHex;
    ctx.fillRect(0, 98, S, 2);
    ctx.fillStyle = goldBright;
    ctx.fillRect(0, 96, S, 2);
    ctx.fillStyle = goldMid;
    ctx.fillRect(0, 100, S, 2);

    // Repeating 16px Royal Filigree / Fleur-de-Lis Arabesque motifs (8 motifs around skirt!)
    for (let m = 0; m < 8; m++) {
      const cx = m * 16 + 8;
      // Central diamond spire
      ctx.fillStyle = goldBright;
      ctx.fillRect(cx, 85, 1, 9);
      ctx.fillRect(cx - 1, 87, 3, 5);
      ctx.fillRect(cx - 2, 89, 5, 2);

      // Left & right curling filigree scrolls
      ctx.fillStyle = goldMid;
      ctx.fillRect(cx - 4, 90, 2, 4);
      ctx.fillRect(cx + 3, 90, 2, 4);
      ctx.fillRect(cx - 6, 91, 2, 2);
      ctx.fillRect(cx + 5, 91, 2, 2);
      ctx.fillRect(cx - 5, 93, 3, 2);
      ctx.fillRect(cx + 3, 93, 3, 2);

      // Small connecting arch dots between motifs
      ctx.fillStyle = goldBright;
      ctx.fillRect((cx + 8) % S, 92, 1, 2);
      ctx.fillRect((cx + 7) % S, 93, 3, 1);
    }
  }

  // 7. Sleeve Band (y = 105 .. 127): Gold Puff-Shoulder Trim + Bell-Cuff Cream/Gold Lace
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 104, S, 24);
  if (opts.goldEmbroidery) {
    // Puff shoulder gather gold ribbon (y = 109..111)
    ctx.fillStyle = goldDark;
    ctx.fillRect(0, 109, S, 3);
    ctx.fillStyle = goldBright;
    ctx.fillRect(0, 110, S, 1);
  }
  if (opts.laceCuffs) {
    // Bell-sleeve cuff gold border + scalloped cream lace (y = 121..127)
    ctx.fillStyle = goldMid;
    ctx.fillRect(0, 121, S, 2);
    ctx.fillStyle = creamLace;
    ctx.fillRect(0, 123, S, 3);
    for (let x = 0; x < S; x += 4) {
      ctx.fillRect(x, 126, 2, 2);
      ctx.fillStyle = goldBright;
      ctx.fillRect(x + 1, 121, 2, 1);
      ctx.fillStyle = creamLace;
    }
  }

  // 8. Composite User's Live 2D->3D Custom Pixel Art Layer on top!
  if (opts.customPaintCanvas) {
    ctx.drawImage(opts.customPaintCanvas, 0, 0, S, S);
  }
}

/**
 * Builds Princess Eliana's 100% Procedural 2D->3D Red Velvet Gown:
 * - Fitted high-collar velvet bodice hugging the exact 3D female quad torso
 * - Full-length 8-pleat A-line skirt (`waistY` down to `Y = -355`) with continuous 360° quad loops
 * - Puffed shoulder caps + fitted sleeves + flared bell-sleeve cuffs (`Boca de Sino`)
 * ZERO primitive spheres/cylinders/cones/boxes!
 */
export function buildPrincessGownMesh(shell: MeshShell): CleanMeshGeometryData {
  const sampleR = buildTorsoRadialSampler(shell);
  const rig = shell.rig;
  const shoulderY = rig.posX.shoulder[1];
  const hipY = rig.legPosX.hip[1];
  const waistY = lerp(hipY, shoulderY, 0.42);
  const topY = shoulderY + 14;
  const skirtHemY = -354;

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // 1. Continuous 360° Bodice + Waist Belt + Pleated A-Line Skirt (nU = 36, nV = 26)
  // u = 0.5 is Front (+Z, theta = 0); u = 0.0 / 1.0 is Back (-Z, theta = ±PI)
  const nU = 36;
  const nV = 26;
  const baseBodyV = 0;

  for (let iv = 0; iv <= nV; iv++) {
    const vf = iv / nV;
    let y: number;
    let vTex: number;

    if (vf <= 0.35) {
      // Bodice & Waist Belt (topY -> waistY - 8) => vTex in [0.00 .. 0.32]
      const tBod = vf / 0.35;
      y = lerp(topY, waistY - 8, tBod);
      vTex = lerp(0.01, 0.32, tBod);
    } else {
      // Full-Length A-Line Pleated Skirt (waistY - 8 -> skirtHemY) => vTex in [0.32 .. 0.80]
      const tSkirt = (vf - 0.35) / 0.65;
      y = lerp(waistY - 8, skirtHemY, tSkirt);
      vTex = lerp(0.32, 0.80, tSkirt);
    }

    for (let iu = 0; iu <= nU; iu++) {
      const uf = iu / nU;
      const theta = (uf - 0.5) * Math.PI * 2; // -PI .. +PI (0 at uf = 0.5 Front!)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let x: number;
      let z: number;

      if (vf <= 0.35) {
        const tBod = vf / 0.35;
        const collarFlare = smoothstep(0.12, 0.0, tBod) * 1.4;
        const beltAccent = Math.exp(-Math.pow((tBod - 0.90) / 0.08, 2)) * 1.3;
        const r = sampleR(y, theta) + 2.8 + collarFlare + beltAccent;
        x = sinT * r;
        z = cosT * r;
      } else {
        const tSkirt = (vf - 0.35) / 0.65;
        const waistR = sampleR(waistY - 8, theta) + 3.2;
        const waistX = sinT * waistR;
        const waistZ = cosT * waistR;

        // Royal A-line skirt dome envelope with 8 sculpted vertical velvet pleats
        const flarePow = Math.pow(tSkirt, 0.88);
        const pleat = Math.cos(theta * 8.0) * (0.8 + tSkirt * 3.8);
        const targetRx = lerp(31.0, 56.0, flarePow) + pleat;
        const targetRz = lerp(25.0, 48.0, flarePow) + pleat;
        const skirtZShift = lerp(0.0, -3.5, tSkirt); // subtle backward royal train balance

        const aLineX = sinT * targetRx;
        const aLineZ = cosT * targetRz + skirtZShift;

        const blend = smoothstep(0.0, 0.22, tSkirt);
        x = lerp(waistX, aLineX, blend);
        z = lerp(waistZ, aLineZ, blend);

        //Ensure upper hip/thigh region never clips the underlying female quad body
        if (y > -165) {
          const bodyR = sampleR(y, theta) + 3.4;
          const curR = Math.hypot(x, z);
          if (curR < bodyR) {
            const scale = bodyR / Math.max(1e-3, curR);
            x *= scale;
            z *= scale;
          }
        }
      }

      pos.push(x, y, z);
      uv.push(uf, vTex);
    }
  }

  const rowT = nU + 1;
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = baseBodyV + iv * rowT + iu;
      const b = a + 1;
      const c = a + rowT;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  // 2. Puffed Shoulder Caps + Fitted Velvet Sleeves + Flared Bell Cuffs (`Boca de Sino`)
  for (const side of [1, -1] as const) {
    const sideRig = side > 0 ? rig.posX : rig.negX;
    const sh = new THREE.Vector3(...sideRig.shoulder);
    const el = new THREE.Vector3(...sideRig.elbow);
    const wr = new THREE.Vector3(...sideRig.wrist);

    const nLen = 14;
    const nRad = 12;
    const baseSleeveV = pos.length / 3;

    const armStations: THREE.Vector3[] = [];
    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = new THREE.Vector3();
      if (t < 0.5) {
        p.lerpVectors(sh, el, t * 2);
      } else {
        p.lerpVectors(el, wr, (t - 0.5) * 2);
      }
      if (il === 0) p.x -= side * 5.5;
      armStations.push(p);
    }

    for (let il = 0; il <= nLen; il++) {
      const t = il / nLen;
      const p = armStations[il];
      const pPrev = armStations[Math.max(0, il - 1)];
      const pNext = armStations[Math.min(nLen, il + 1)];
      const tan = new THREE.Vector3().subVectors(pNext, pPrev).normalize();

      const upRef = new THREE.Vector3(0, 1, 0);
      const b1 = new THREE.Vector3().crossVectors(tan, upRef);
      if (b1.lengthSq() < 0.01) b1.set(0, 0, 1);
      b1.normalize();
      const b2 = new THREE.Vector3().crossVectors(b1, tan).normalize();

      // Base fitted arm radius
      const baseR =
        t < 0.26
          ? lerp(15.5, 12.8, t / 0.26)
          : t < 0.68
            ? lerp(12.8, 10.6, (t - 0.26) / 0.42)
            : lerp(10.6, 10.0, (t - 0.68) / 0.32);

      // Royal Puff Shoulder Cap (t in 0..0.28)
      const puffBulge = t < 0.28 ? Math.sin((t / 0.28) * Math.PI) * 5.0 : 0;

      // Flared Bell-Sleeve Cuff (`Boca de Sino`, t in 0.70..1.0)
      const bellT = clamp((t - 0.70) / 0.30, 0, 1);
      const bellFlare = Math.pow(bellT, 1.35) * 8.5;

      const vTex = lerp(0.82, 0.99, t);

      for (let ir = 0; ir <= nRad; ir++) {
        const uf = ir / nRad;
        const phi = uf * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const bellRuffle = bellT > 0.1 ? Math.cos(phi * 6.0) * bellT * 1.4 : 0;
        const rad = baseR + puffBulge + bellFlare + bellRuffle;
        // Lift puff shoulder slightly upward (+Y)
        const puffLift = puffBulge * 0.45 * Math.max(0, s);

        const vx = p.x + (b1.x * c + b2.x * s) * rad;
        const vy = p.y + (b1.y * c + b2.y * s) * rad + puffLift;
        const vz = p.z + (b1.z * c + b2.z * s) * rad;
        pos.push(vx, vy, vz);
        uv.push(uf, vTex);
      }
    }

    const rowS = nRad + 1;
    for (let il = 0; il < nLen; il++) {
      for (let ir = 0; ir < nRad; ir++) {
        const a = baseSleeveV + il * rowS + ir;
        const b = a + 1;
        const c = a + rowS;
        const d = c + 1;
        if (side > 0) {
          idx.push(a, c, b, b, c, d);
        } else {
          idx.push(a, b, c, b, d, c);
        }
      }
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds Princess Eliana's 100% Procedural Low-Heel Red Velvet/Leather Boots (visible beneath the gown hem).
 * ZERO primitive geometries!
 */
export function buildPrincessBootsMesh(shell: MeshShell): CleanMeshGeometryData {
  const rig = shell.rig;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  for (const side of [1, -1] as const) {
    const legRig = side > 0 ? rig.legPosX : rig.legNegX;
    const ank = legRig.ankle;
    const baseBootV = pos.length / 3;

    const nRings = 6;
    const nRad = 12;

    const yLevels = [
      ank[1] + 24, // folded boot cuff under dress hem
      ank[1] + 12, // upper ankle shaft
      ank[1] - 4,  // ankle strap
      -396,
      -406,
      -414,        // sole floor
    ];

    const rZLevels = [13.2, 12.0, 15.5, 23.0, 26.5, 27.0];
    const rXLevels = [12.4, 11.2, 11.8, 13.0, 13.8, 14.2];
    const zCenterShift = [0.0, 0.0, 3.0, 11.5, 15.5, 16.0];

    for (let ir = 0; ir < nRings; ir++) {
      const y = yLevels[ir];
      const rz = rZLevels[ir];
      const rx = rXLevels[ir];
      const cz = ank[2] + zCenterShift[ir];
      const cx = ank[0];

      for (let ia = 0; ia <= nRad; ia++) {
        const phi = (ia / nRad) * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        pos.push(cx + c * rx, y, cz + s * rz);
        uv.push(ia / nRad, ir / (nRings - 1));
      }
    }

    const row = nRad + 1;
    for (let ir = 0; ir < nRings - 1; ir++) {
      for (let ia = 0; ia < nRad; ia++) {
        const a = baseBootV + ir * row + ia;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (side > 0) {
          idx.push(a, c, b, b, c, d);
        } else {
          idx.push(a, b, c, b, d, c);
        }
      }
    }

    const soleBase = baseBootV + (nRings - 1) * row;
    for (let k = 0; k < nRad / 2 - 1; k++) {
      const a = soleBase + k;
      const b = a + 1;
      const d = soleBase + (nRad - k);
      const c = d - 1;
      if (side > 0) {
        idx.push(a, c, b, a, d, c);
      } else {
        idx.push(a, b, c, a, c, d);
      }
    }
  }

  return finalizeCleanMesh(pos, uv, idx);
}

/**
 * Builds Princess Eliana's 100% Procedural 3D Quad-Ring Golden Crown with 5 Royal Points
 * and 3 Ruby Diamond Gems (Center Forehead + 2 Side Gems), plus its 64x32 procedural pixel texture!
 * ZERO primitive spheres/cylinders/cones!
 */
export function buildPrincessCrownGeometry(
  crownBaseY: number,
  headRx: number,
  headRz: number,
  headCz: number
): {
  geo: THREE.BufferGeometry;
  tex: THREE.CanvasTexture;
} {
  const nU = 20; // 20 segments = 5 crown points (4 segments per point!)
  const nV = 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const rX = headRx * 0.68;
  const rZ = headRz * 0.68;
  const baseH = 7.5;
  const spikeH = 9.5;

  for (let iv = 0; iv <= nV; iv++) {
    const vf = iv / nV; // 0 = bottom rim on head, 0.55 = upper circlet band, 1.0 = 5 crown tips
    for (let iu = 0; iu <= nU; iu++) {
      const uf = iu / nU;
      const theta = (uf - 0.5) * Math.PI * 2; // theta = 0 at uf = 0.5 (Front +Z!)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // 5 royal points around the circlet, with the tallest point dead-center in front (theta = 0)!
      const pointWave = Math.max(0, Math.cos(theta * 5.0));
      const frontBoost = 1.0 + 0.32 * Math.max(0, cosT);
      const tipHeight = baseH + pointWave * spikeH * frontBoost;

      const y =
        vf <= 0.5
          ? crownBaseY + (vf / 0.5) * baseH
          : crownBaseY + lerp(baseH, tipHeight, (vf - 0.5) / 0.5);

      // Slight outward royal flare toward the points + raised gem facet at center & side points
      const flare = 1.0 + vf * 0.08 + (vf > 0.25 && vf < 0.75 ? pointWave * 0.05 : 0);
      const x = sinT * rX * flare;
      const z = headCz + 1.5 + cosT * rZ * flare;

      pos.push(x, y, z);
      uv.push(uf, 1.0 - vf);
    }
  }

  const row = nU + 1;
  for (let iv = 0; iv < nV; iv++) {
    for (let iu = 0; iu < nU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // Procedural 64x32 Pixel-Art Gold & Ruby Gem Texture for the Crown
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#e5b546';
    ctx.fillRect(0, 0, 64, 32);

    // Lower & upper gold rim bands
    ctx.fillStyle = '#9c681c';
    ctx.fillRect(0, 27, 64, 5);
    ctx.fillRect(0, 0, 64, 4);
    ctx.fillStyle = '#ffe484';
    ctx.fillRect(0, 25, 64, 2);
    ctx.fillRect(0, 4, 64, 2);

    // 3 Red Ruby Diamond Gems on the front & sides (uf = 0.5 -> x = 32; uf = 0.3 -> x = 19; uf = 0.7 -> x = 45)
    for (const gx of [19, 32, 45]) {
      ctx.fillStyle = '#7a1118';
      ctx.fillRect(gx - 3, 11, 7, 11);
      ctx.fillStyle = '#d9232e';
      ctx.fillRect(gx - 2, 12, 5, 9);
      ctx.fillStyle = '#ff9c9c';
      ctx.fillRect(gx - 1, 13, 2, 3);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  return { geo, tex };
}



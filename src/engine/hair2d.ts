import { computeJumpKinematics, computeJumpingJackLegKinematics } from './deform';
import { HAIR_PALETTES } from './hairLayer';
import { evalHairlineMaxPolar } from './scalpLayer';
import type {
  ActionType,
  HairColorId,
  HairLayerState,
  HairStyleId,
  MeshShell,
  PaletteKey,
  SkinStyleId,
} from './types';

interface Pt3 {
  x: number;
  y: number;
  z: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function rgbaStr(c: [number, number, number], a = 1): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})`;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface HeadFrame {
  cx: number;
  cy: number;
  cz: number;
  rX: number;
  rY: number;
  rZ: number;
  uX: number;
  uY: number;
  uZ: number;
  fX: number;
  fY: number;
  fZ: number;
  scale: number;
}

interface Cam2D {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  rxX: number;
  rxY: number;
  rxZ: number;
  uyX: number;
  uyY: number;
  uyZ: number;
  fzX: number;
  fzY: number;
  fzZ: number;
  cx: number;
  cy: number;
  fl: number;
}

interface AfroCurlNode {
  // Head-local position relative to rest skull anchor center
  lx: number;
  ly: number;
  lz: number;
  // Outward unit normal in head-local space
  nx: number;
  ny: number;
  nz: number;
  // Local world-space curl radius (scales with perspective!)
  radius: number;
  // 0 = crown, 1 = hairline edge
  phi: number;
  // Angle around head (0 = front forehead, PI = back nape)
  absT: number;
  // True if behind/around ear pocket (keeps ear cleanly uncovered!)
  behindEarPocket: boolean;
  // True if near outer hairline/root edge
  isRootRing: boolean;
  // Visual seed & rotation
  roll: number;
  variant: 0 | 1;
  swayW: number;
  phase: number;
  shadeJitter: number;
}

interface HairlineAnchor {
  lx: number;
  ly: number;
  lz: number;
  nx: number;
  ny: number;
  nz: number;
  tx: number;
  ty: number;
  tz: number;
  absT: number;
  isSideburn: boolean;
  isNape: boolean;
  seed: number;
}

interface AfroStampSet {
  key: string;
  baseCloud: HTMLCanvasElement;
  sprayCloud: HTMLCanvasElement;
  shadowCoil: HTMLCanvasElement;
  midCoilA: HTMLCanvasElement;
  midCoilB: HTMLCanvasElement;
  litCoil: HTMLCanvasElement;
  pencilLoop: HTMLCanvasElement;
  rimCyan: HTMLCanvasElement;
}

interface ProjectedCurl {
  node: AfroCurlNode;
  sx: number;
  sy: number;
  cz: number;
  pxRad: number;
  relDepth: number;
  ndl: number;
  ndv: number;
  isBack: boolean;
}

export interface Hair2DRenderParams {
  shell: MeshShell;
  hairState: HairLayerState;
  action: ActionType;
  animTime: number;
  headYawDeg: number;
  paletteKey: PaletteKey;
  skinStyle: SkinStyleId;
  lightAngleDeg: number;
  showInk: boolean;
  showRim: boolean;
  vx: number;
  vy: number;
  vw: number;
  vh: number;
  yawDeg: number;
  pitchDeg: number;
  dist: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  ox: number;
  oy: number;
}

/**
 * Anatomical skull surface matching the newly sculpted reference head (crown y=180,
 * clean arched forehead y=156, sleek temples, subtle sideburns in front of ears,
 * clean ear arch leaving ears visible, and tapered nape y=114).
 */
function evalRefSkullPoint(theta: number, phi: number): Pt3 {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);
  const backMask = smoothstep(1.68, 2.75, absT);

  const maxPolar = evalHairlineMaxPolar(absT);
  const polar = phi * maxPolar;

  const sinP = Math.sin(polar);
  const cosP = Math.cos(polar);

  const rx = 28.4 + Math.sin(phi * Math.PI) * 0.8;
  const ry = 37.2;
  const rzFront = 34.4;
  const rzBack = 37.2;

  const lowerTaper = smoothstep(0.68, 1.0, phi);
  const sideNeckPinch = 1.0 - lowerTaper * (0.06 + 0.16 * backMask);

  return {
    x: sinT * sinP * rx * sideNeckPinch,
    y: 143.6 + cosP * ry,
    z: -5.8 + cosT * sinP * (cosT >= 0 ? rzFront : rzBack * (1.0 - lowerTaper * 0.13 * backMask)),
  };
}

function makeCam2D(
  yawDeg: number,
  pitchDeg: number,
  dist: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  vw: number,
  vh: number,
  ox: number,
  oy: number
): Cam2D {
  const yr = (yawDeg * Math.PI) / 180;
  const pr = (pitchDeg * Math.PI) / 180;
  const cp = Math.cos(pr);
  const sp = Math.sin(pr);
  const cy = Math.cos(yr);
  const sy = Math.sin(yr);

  const fzX = sy * cp;
  const fzY = sp;
  const fzZ = cy * cp;
  const rxX = cy;
  const rxY = 0;
  const rxZ = -sy;
  const uyX = -sy * sp;
  const uyY = cp;
  const uyZ = -cy * sp;

  const aspect = vw / Math.max(1, vh);
  const effDist = dist * (aspect < 0.72 ? 0.72 / aspect : 1.0);
  const fovRad = (31.0 * Math.PI) / 180;
  const fl = (vh * 0.5) / Math.tan(fovRad * 0.5);

  return {
    eyeX: targetX + fzX * effDist,
    eyeY: targetY + fzY * effDist,
    eyeZ: targetZ + fzZ * effDist,
    rxX,
    rxY,
    rxZ,
    uyX,
    uyY,
    uyZ,
    fzX,
    fzY,
    fzZ,
    cx: vw * 0.5 + ox,
    cy: vh * 0.5 + oy,
    fl,
  };
}

function project3D(cam: Cam2D, x: number, y: number, z: number): [number, number, number, number] {
  const dx = x - cam.eyeX;
  const dy = y - cam.eyeY;
  const dz = z - cam.eyeZ;
  const px = dx * cam.rxX + dy * cam.rxY + dz * cam.rxZ;
  const py = dx * cam.uyX + dy * cam.uyY + dz * cam.uyZ;
  const cz = -(dx * cam.fzX + dy * cam.fzY + dz * cam.fzZ);
  const sc = cam.fl / Math.max(12, cz);
  return [cam.cx + px * sc, cam.cy - py * sc, cz, sc];
}

/**
 * Pure 2D Canvas Procedural Painted Hair Engine (ZERO 3D Hair Mesh!).
 * Anchors directly to live 3D sculpted head vertices, splits cleanly into Back Layer
 * (behind Three.js head/ears/neck) and Front Layer (root melt + baby hairs + front
 * layered curls / single-brushstroke Bézier locks on top of the forehead & crown).
 */
export class StudioHair2D {
  private parentShell: MeshShell | null = null;
  private anchorIdx: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  private anchorCenterRest: [number, number, number] = [0, 158, -6];
  private restBasisR: [number, number, number] = [1, 0, 0];
  private restBasisU: [number, number, number] = [0, 1, 0];
  private restBasisF: [number, number, number] = [0, 0, 1];
  private anchorSpanRest = 50;

  private cachedAfroVol = -1;
  private afroNodes: AfroCurlNode[] = [];
  private hairlineAnchors: HairlineAnchor[] = [];

  private stampCache = new Map<string, AfroStampSet>();
  private prevHeadYaw = 0;
  private lagYaw = 0;
  private lagVel = 0;

  /**
   * Builds a strictly right-handed orthonormal cranium basis (c, R, U, F) from 5 rigid skull vertices
   * (crown, left temple, right temple, high forehead, occiput) with ZERO dependence on world +Y.
   * Sign of U is locked directly to the physical crown vertex (vTop - c), so the hair NEVER flips
   * or detaches when lying flat on the floor, tilting sideways, or rotating to any 3D angle!
   */
  private buildCraniumBasis(
    tx: number,
    ty: number,
    tz: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    fx: number,
    fy: number,
    fz: number,
    bx: number,
    by: number,
    bz: number
  ): {
    cx: number;
    cy: number;
    cz: number;
    rX: number;
    rY: number;
    rZ: number;
    uX: number;
    uY: number;
    uZ: number;
    fX: number;
    fY: number;
    fZ: number;
    span: number;
  } {
    const cx = (tx + lx + rx + fx + bx) / 5;
    const cy = (ty + ly + ry + fy + by) / 5;
    const cz = (tz + lz + rz + fz + bz) / 5;

    let rX = lx - rx;
    let rY = ly - ry;
    let rZ = lz - rz;
    const span = Math.hypot(rX, rY, rZ) || 50;
    rX /= span;
    rY /= span;
    rZ /= span;

    let fX = fx - bx;
    let fY = fy - by;
    let fZ = fz - bz;
    const fDotR = fX * rX + fY * rY + fZ * rZ;
    fX -= rX * fDotR;
    fY -= rY * fDotR;
    fZ -= rZ * fDotR;
    const fLen = Math.hypot(fX, fY, fZ) || 1;
    fX /= fLen;
    fY /= fLen;
    fZ /= fLen;

    // Right-handed Up = F × R, verified strictly against physical crown vector (top - center)
    let uX = fY * rZ - fZ * rY;
    let uY = fZ * rX - fX * rZ;
    let uZ = fX * rY - fY * rX;
    const uLen = Math.hypot(uX, uY, uZ) || 1;
    uX /= uLen;
    uY /= uLen;
    uZ /= uLen;

    const crownDotU = (tx - cx) * uX + (ty - cy) * uY + (tz - cz) * uZ;
    if (crownDotU < 0) {
      uX = -uX;
      uY = -uY;
      uZ = -uZ;
    }

    // Re-orthogonalize F = R × U so (R, U, F) is guaranteed orthonormal to machine precision
    fX = rY * uZ - rZ * uY;
    fY = rZ * uX - rX * uZ;
    fZ = rX * uY - rY * uX;
    const fLen2 = Math.hypot(fX, fY, fZ) || 1;
    fX /= fLen2;
    fY /= fLen2;
    fZ /= fLen2;

    return { cx, cy, cz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ, span };
  }

  private ensureSkullAnchors(shell: MeshShell) {
    if (this.parentShell === shell) return;
    this.parentShell = shell;

    const findNearest = (tx: number, ty: number, tz: number) => {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < shell.verts.length; i++) {
        const dx = shell.restX[i] - tx;
        const dy = shell.restY[i] - ty;
        const dz = shell.restZ[i] - tz;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return best;
    };

    // 5 rigid cranial vertices far from jaw/lips/eyelids/brows (magnetic skull lock!)
    const topIdx = findNearest(0, 180, -6);
    const leftIdx = findNearest(26, 156, -6);
    const rightIdx = findNearest(-26, 156, -6);
    const frontIdx = findNearest(0, 163, 25);
    const backIdx = findNearest(0, 154, -40);
    this.anchorIdx = [topIdx, leftIdx, rightIdx, frontIdx, backIdx];

    const b0 = this.buildCraniumBasis(
      shell.restX[topIdx],
      shell.restY[topIdx],
      shell.restZ[topIdx],
      shell.restX[leftIdx],
      shell.restY[leftIdx],
      shell.restZ[leftIdx],
      shell.restX[rightIdx],
      shell.restY[rightIdx],
      shell.restZ[rightIdx],
      shell.restX[frontIdx],
      shell.restY[frontIdx],
      shell.restZ[frontIdx],
      shell.restX[backIdx],
      shell.restY[backIdx],
      shell.restZ[backIdx]
    );
    this.anchorCenterRest = [b0.cx, b0.cy, b0.cz];
    this.restBasisR = [b0.rX, b0.rY, b0.rZ];
    this.restBasisU = [b0.uX, b0.uY, b0.uZ];
    this.restBasisF = [b0.fX, b0.fY, b0.fZ];
    this.anchorSpanRest = Math.max(18, b0.span);
  }

  private computeHeadFrame(shell: MeshShell): HeadFrame {
    this.ensureSkullAnchors(shell);
    const [topIdx, leftIdx, rightIdx, frontIdx, backIdx] = this.anchorIdx;
    const vTop = shell.verts[topIdx];
    const vLeft = shell.verts[leftIdx];
    const vRight = shell.verts[rightIdx];
    const vFront = shell.verts[frontIdx];
    const vBack = shell.verts[backIdx];

    const live = this.buildCraniumBasis(
      vTop.x,
      vTop.y,
      vTop.z,
      vLeft.x,
      vLeft.y,
      vLeft.z,
      vRight.x,
      vRight.y,
      vRight.z,
      vFront.x,
      vFront.y,
      vFront.z,
      vBack.x,
      vBack.y,
      vBack.z
    );

    return {
      cx: live.cx,
      cy: live.cy,
      cz: live.cz,
      rX: live.rX,
      rY: live.rY,
      rZ: live.rZ,
      uX: live.uX,
      uY: live.uY,
      uZ: live.uZ,
      fX: live.fX,
      fY: live.fY,
      fZ: live.fZ,
      scale: clamp(live.span / this.anchorSpanRest, 0.72, 1.38),
    };
  }

  private localToWorld(frame: HeadFrame, lx: number, ly: number, lz: number): [number, number, number] {
    const rx0 = lx - this.anchorCenterRest[0];
    const ry0 = ly - this.anchorCenterRest[1];
    const rz0 = lz - this.anchorCenterRest[2];
    // Express rest-space offset in exact rest cranium basis (R0, U0, F0), then reconstruct in live basis!
    const aR = (rx0 * this.restBasisR[0] + ry0 * this.restBasisR[1] + rz0 * this.restBasisR[2]) * frame.scale;
    const aU = (rx0 * this.restBasisU[0] + ry0 * this.restBasisU[1] + rz0 * this.restBasisU[2]) * frame.scale;
    const aF = (rx0 * this.restBasisF[0] + ry0 * this.restBasisF[1] + rz0 * this.restBasisF[2]) * frame.scale;
    return [
      frame.cx + frame.rX * aR + frame.uX * aU + frame.fX * aF,
      frame.cy + frame.rY * aR + frame.uY * aU + frame.fY * aF,
      frame.cz + frame.rZ * aR + frame.uZ * aU + frame.fZ * aF,
    ];
  }

  private dirToWorld(frame: HeadFrame, nx: number, ny: number, nz: number): [number, number, number] {
    const aR = nx * this.restBasisR[0] + ny * this.restBasisR[1] + nz * this.restBasisR[2];
    const aU = nx * this.restBasisU[0] + ny * this.restBasisU[1] + nz * this.restBasisU[2];
    const aF = nx * this.restBasisF[0] + ny * this.restBasisF[1] + nz * this.restBasisF[2];
    return [
      frame.rX * aR + frame.uX * aU + frame.fX * aF,
      frame.rY * aR + frame.uY * aU + frame.fY * aF,
      frame.rZ * aR + frame.uZ * aU + frame.fZ * aF,
    ];
  }

  /**
   * Generates deterministic 3D-anchored Afro curl positions & hairline root anchors
   * scaled cleanly to the user's preferred 80%-reduced volume range (0% tight crop -> 45% reference -> 100% big afro).
   */
  private ensureAfroNodes(volume: number) {
    const qVol = Math.round(clamp(volume, 0, 1) * 100) / 100;
    if (Math.abs(this.cachedAfroVol - qVol) < 0.004 && this.afroNodes.length > 0) return;
    this.cachedAfroVol = qVol;

    const nodes: AfroCurlNode[] = [];
    const skullC = { x: 0, y: 142.5, z: -6.0 };

    // Outward afro volume growth: 0% tight crop (+3.2u), 45% exact reference afro (+11u), 100% big full afro (+19.5u)
    const maxGrow = lerp(3.2, 19.5, qVol);
    const curlBaseR = lerp(5.2, 8.6, qVol);

    const evalPoint = (theta: number, phi: number, layerBoost: number): { pt: Pt3; out: Pt3; absT: number } => {
      const base = evalRefSkullPoint(theta, phi);
      const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);
      const frontMask = smoothstep(1.05, 0.0, absT);
      const sideMask = Math.exp(-Math.pow((absT - 1.48) / 0.68, 2));
      const backMask = smoothstep(1.45, 2.75, absT);

      let ox = base.x - skullC.x;
      let oy = (base.y - skullC.y) * 1.04;
      let oz = base.z - skullC.z;
      const ol = Math.hypot(ox, oy, oz) || 1;
      ox /= ol;
      oy /= ol;
      oz /= ol;

      // 100% rooted at hairline (phi=1.0 -> 0 growth), lush rounded volume toward crown & sides
      const rootRamp = Math.pow(smoothstep(1.0, 0.56, phi), 0.72);
      const crownFull = 0.88 + 0.16 * smoothstep(0.55, 0.0, phi);
      const lobe =
        1.0 +
        0.06 * Math.sin(theta * 3.0 + phi * 2.6) +
        0.045 * Math.cos(theta * 5.0 - phi * 4.1);
      const zoneMult =
        (1.0 - 0.34 * frontMask) * (1.0 + 0.14 * sideMask + 0.12 * backMask) * crownFull;
      const grow = maxGrow * rootRamp * zoneMult * lobe * layerBoost;

      return {
        pt: {
          x: base.x + ox * grow,
          y: base.y + oy * grow + rootRamp * lerp(0.6, 2.8, qVol) * layerBoost,
          z: base.z + oz * grow,
        },
        out: { x: ox, y: oy, z: oz },
        absT,
      };
    };

    const golden = 2.39996323;

    // 1. Inner/Mid dense body curls (~125 clusters forming cohesive painted afro mass)
    const nInner = 128;
    for (let i = 0; i < nInner; i++) {
      const f = (i + 0.5) / nInner;
      const phi = lerp(0.04, 0.94, Math.pow(f, 0.64));
      const theta = (i * golden) % (Math.PI * 2);
      const { pt, out, absT } = evalPoint(theta, phi, 0.76 + hash01(i * 3.7) * 0.24);
      const behindEarPocket = Math.abs(pt.x) > 22 && pt.y < 141 && pt.z < 5 && pt.z > -18;
      const rootSizeScale = lerp(1.0, 0.64, smoothstep(0.76, 0.96, phi));

      nodes.push({
        lx: pt.x,
        ly: pt.y,
        lz: pt.z,
        nx: out.x,
        ny: out.y,
        nz: out.z,
        radius: curlBaseR * rootSizeScale * (0.86 + hash01(i * 5.1) * 0.34),
        phi,
        absT,
        behindEarPocket,
        isRootRing: phi > 0.84,
        roll: hash01(i * 9.3) * Math.PI * 2,
        variant: i % 2 === 0 ? 0 : 1,
        swayW: Math.pow(1.0 - smoothstep(0.60, 0.98, phi), 1.4) * (0.14 + qVol * 0.22),
        phase: i * 0.71,
        shadeJitter: (hash01(i * 11.7) - 0.5) * 0.16,
      });
    }

    // 2. Outer painterly spiral curls & bumpy silhouette puffs (~95 clusters giving lush cake-piping edges!)
    const nOuter = 96;
    for (let i = 0; i < nOuter; i++) {
      const f = (i + 0.35) / nOuter;
      const phi = lerp(0.06, 0.88, Math.pow(f, 0.68));
      const theta = (i * golden * 1.41 + 0.7) % (Math.PI * 2);
      const { pt, out, absT } = evalPoint(theta, phi, 0.98 + hash01(i * 7.1 + 50) * 0.26);
      // Keep immediate central forehead crisp for dedicated root-ring baby curls
      if (absT < 0.65 && phi > 0.82) continue;

      const behindEarPocket = Math.abs(pt.x) > 22 && pt.y < 141 && pt.z < 5 && pt.z > -18;
      const rootSizeScale = lerp(1.0, 0.68, smoothstep(0.72, 0.92, phi));

      nodes.push({
        lx: pt.x,
        ly: pt.y,
        lz: pt.z,
        nx: out.x,
        ny: out.y,
        nz: out.z,
        radius: curlBaseR * rootSizeScale * (0.82 + hash01(i * 6.3 + 19) * 0.36),
        phi,
        absT,
        behindEarPocket,
        isRootRing: false,
        roll: hash01(i * 13.1 + 7) * Math.PI * 2,
        variant: i % 2 === 0 ? 1 : 0,
        swayW: Math.pow(1.0 - smoothstep(0.58, 0.95, phi), 1.4) * (0.18 + qVol * 0.28),
        phase: i * 0.93 + 1.5,
        shadeJitter: (hash01(i * 8.9 + 3) - 0.5) * 0.18,
      });
    }

    // 3. Dedicated fine hairline root-coils hugging forehead, temples, sideburns & nape (~34 tight coils!)
    const nHairline = 34;
    const anchors: HairlineAnchor[] = [];
    for (let i = 0; i < nHairline; i++) {
      const u = i / nHairline;
      const theta = u * Math.PI * 2;
      const absT = Math.abs(theta > Math.PI ? theta - Math.PI * 2 : theta);
      const base = evalRefSkullPoint(theta, 0.96);
      const next = evalRefSkullPoint(theta + 0.08, 0.96);
      const inner = evalRefSkullPoint(theta, 0.84);

      let ox = base.x - skullC.x;
      let oy = (base.y - skullC.y) * 1.02;
      let oz = base.z - skullC.z;
      const ol = Math.hypot(ox, oy, oz) || 1;
      ox /= ol;
      oy /= ol;
      oz /= ol;

      let tx = next.x - base.x;
      let ty = next.y - base.y;
      let tz = next.z - base.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;

      const isSideburn = absT > 0.92 && absT < 1.38;
      const isNape = absT > 2.15;

      anchors.push({
        lx: base.x,
        ly: base.y,
        lz: base.z,
        nx: ox,
        ny: oy,
        nz: oz,
        tx,
        ty,
        tz,
        absT,
        isSideburn,
        isNape,
        seed: i * 1.37 + 0.5,
      });

      // Tiny tight root-coils seated right along the forehead/temple/nape edge!
      const behindEarPocket = absT > 1.38 && absT < 1.92;
      nodes.push({
        lx: lerp(base.x, inner.x, 0.25),
        ly: lerp(base.y, inner.y, 0.25),
        lz: lerp(base.z, inner.z, 0.25),
        nx: ox,
        ny: oy,
        nz: oz,
        radius: lerp(3.5, 4.9, qVol) * (isSideburn ? 0.85 : 1.0),
        phi: 0.94,
        absT,
        behindEarPocket,
        isRootRing: true,
        roll: hash01(i * 17.3) * Math.PI * 2,
        variant: i % 2 === 0 ? 0 : 1,
        swayW: 0.02,
        phase: i * 0.5,
        shadeJitter: -0.08,
      });
    }

    this.afroNodes = nodes;
    this.hairlineAnchors = anchors;
  }

  /**
   * Builds (and caches per color + rim color) 7 offscreen painterly 2D brush/piping/spray/pencil stamps
   * directly replicating the layered Arcane/Fortiche curly illustration technique from the reference sheet.
   */
  private getAfroStamps(colorId: HairColorId, paletteKey: PaletteKey): AfroStampSet {
    const key = `${colorId}|${paletteKey}`;
    const existing = this.stampCache.get(key);
    if (existing) return existing;

    const pal = HAIR_PALETTES[colorId] || HAIR_PALETTES.castanho;
    const rimRgb: [number, number, number] =
      paletteKey === 'zaun' ? [244, 134, 198] : paletteKey === 'paper' ? [246, 224, 200] : [108, 228, 232];

    const S = 96;
    const half = S * 0.5;
    const mkCanvas = () => {
      const c = document.createElement('canvas');
      c.width = S;
      c.height = S;
      return c;
    };

    const drawPipingStamp = (
      baseCol: [number, number, number],
      ringDark: [number, number, number],
      crescentLit: [number, number, number],
      seedOff: number,
      showSpec: boolean
    ) => {
      const c = mkCanvas();
      const ctx = c.getContext('2d')!;

      // 1. Soft painterly base dab (cake-piping cushion)
      const g = ctx.createRadialGradient(half - 4, half - 4, 4, half, half, half * 0.84);
      g.addColorStop(0.0, rgbaStr(baseCol, 0.96));
      g.addColorStop(0.68, rgbaStr(mixRgb(baseCol, ringDark, 0.45), 0.92));
      g.addColorStop(1.0, rgbaStr(ringDark, 0.0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.84, 0, Math.PI * 2);
      ctx.fill();

      // 2. 5 overlapping circular "cake-piping" spiral curls inside the cluster!
      const nSub = 5;
      for (let i = 0; i < nSub; i++) {
        const ang = (i / nSub) * Math.PI * 2 + seedOff;
        const dist = i === 0 ? 3 : 13 + hash01(seedOff + i * 3.1) * 7;
        const cx = half + Math.cos(ang) * dist;
        const cy = half + Math.sin(ang) * dist;
        const r = i === 0 ? 15 : 10 + hash01(seedOff + i * 7.3) * 6;

        // Soft shaded coil body
        const cg = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.3, r * 0.1, cx, cy, r);
        cg.addColorStop(0.0, rgbaStr(mixRgb(baseCol, crescentLit, 0.35), 0.94));
        cg.addColorStop(0.7, rgbaStr(baseCol, 0.94));
        cg.addColorStop(1.0, rgbaStr(ringDark, 0.88));
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();

        // Dark recessed inner spiral curl eye (gives authentic 4C coil depth!)
        ctx.strokeStyle = rgbaStr(ringDark, 0.78);
        ctx.lineWidth = Math.max(1.8, r * 0.24);
        ctx.lineCap = 'round';
        ctx.beginPath();
        const a0 = hash01(seedOff + i * 11.1) * Math.PI * 2;
        ctx.arc(cx, cy, r * 0.56, a0, a0 + Math.PI * 1.42);
        ctx.stroke();

        // Warm painterly crescent highlight along upper-left coil ridge
        ctx.strokeStyle = rgbaStr(crescentLit, showSpec ? 0.85 : 0.52);
        ctx.lineWidth = Math.max(1.6, r * 0.25);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.78, Math.PI * 1.02, Math.PI * 1.82);
        ctx.stroke();
      }

      // 3. Spray-mist fine coiled texture dots around perimeter
      for (let d = 0; d < 14; d++) {
        const a = hash01(seedOff + d * 19.3) * Math.PI * 2;
        const dist = 24 + hash01(seedOff + d * 23.7) * 18;
        const dx = half + Math.cos(a) * dist;
        const dy = half + Math.sin(a) * dist;
        const dr = 1.4 + hash01(seedOff + d * 5.9) * 2.2;
        ctx.fillStyle = rgbaStr(d % 3 === 0 ? crescentLit : baseCol, 0.55);
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      }

      return c;
    };

    // Base dark silhouette cloud stamp (fills behind-head volume softly)
    const baseCloud = mkCanvas();
    {
      const ctx = baseCloud.getContext('2d')!;
      const deepDark = mixRgb(pal.deep, [12, 6, 10], 0.35);
      const g = ctx.createRadialGradient(half, half, 6, half, half, half * 0.92);
      g.addColorStop(0.0, rgbaStr(deepDark, 0.98));
      g.addColorStop(0.68, rgbaStr(deepDark, 0.92));
      g.addColorStop(0.88, rgbaStr(pal.deep, 0.48));
      g.addColorStop(1.0, rgbaStr(pal.deep, 0.0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.92, 0, Math.PI * 2);
      ctx.fill();
    }

    const shadowCoil = drawPipingStamp(
      mixRgb(pal.deep, pal.shd, 0.45),
      mixRgb(pal.deep, [10, 5, 8], 0.45),
      pal.shd,
      1.1,
      false
    );
    const midCoilA = drawPipingStamp(pal.mid, pal.deep, pal.lit, 2.7, false);
    const midCoilB = drawPipingStamp(mixRgb(pal.shd, pal.mid, 0.72), pal.deep, pal.lit, 5.4, false);
    const litCoil = drawPipingStamp(
      mixRgb(pal.mid, pal.lit, 0.65),
      pal.shd,
      mixRgb(pal.lit, pal.spec, 0.48),
      8.2,
      true
    );

    // Hand-drawn artist pencil/ink curly loops stamp (crisp C & O loops at silhouette edges!)
    const pencilLoop = mkCanvas();
    {
      const ctx = pencilLoop.getContext('2d')!;
      const inkCol = mixRgb(pal.deep, [14, 7, 12], 0.62);
      ctx.strokeStyle = rgbaStr(inkCol, 0.86);
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.35;
        const dist = 16 + hash01(i * 13.7) * 14;
        const cx = half + Math.cos(a) * dist;
        const cy = half + Math.sin(a) * dist;
        const r = 7 + hash01(i * 7.9) * 6;
        ctx.lineWidth = 1.6 + hash01(i * 4.3) * 1.1;
        ctx.beginPath();
        const startA = a - 1.1;
        ctx.arc(cx, cy, r, startA, startA + Math.PI * (1.2 + hash01(i * 2.3) * 0.65));
        ctx.stroke();
      }
      // Fine spray stipple freckles
      ctx.fillStyle = rgbaStr(pal.shd, 0.45);
      for (let i = 0; i < 16; i++) {
        const a = hash01(i * 31.1) * Math.PI * 2;
        const d = 22 + hash01(i * 17.7) * 20;
        ctx.beginPath();
        ctx.arc(half + Math.cos(a) * d, half + Math.sin(a) * d, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Studio cool cyan/rim-light curly halo stamp (matching the exact outer glow in the reference sheet!)
    const rimCyan = mkCanvas();
    {
      const ctx = rimCyan.getContext('2d')!;
      // Soft atmospheric spray aura
      const g = ctx.createRadialGradient(half, half, 6, half, half, half * 0.9);
      g.addColorStop(0.0, rgbaStr(rimRgb, 0.28));
      g.addColorStop(0.6, rgbaStr(rimRgb, 0.14));
      g.addColorStop(1.0, rgbaStr(rimRgb, 0.0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Crisp backlit cyan curly loop arcs catching the rim light!
      ctx.strokeStyle = rgbaStr(rimRgb, 0.85);
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.5;
        const dist = 14 + hash01(i * 9.7 + 4) * 10;
        const cx = half + Math.cos(a) * dist;
        const cy = half + Math.sin(a) * dist;
        const r = 8 + hash01(i * 6.1) * 5;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a - 0.8, a + 1.45);
        ctx.stroke();
      }
    }

    // Soft airbrush / gouache spray cloud stamp (velvety shaded mist to blend scalp & volume cleanly)
    const sprayCloud = mkCanvas();
    {
      const ctx = sprayCloud.getContext('2d')!;
      const sprayMid = mixRgb(pal.shd, pal.mid, 0.55);
      const sprayDeep = mixRgb(pal.deep, pal.shd, 0.45);
      const g = ctx.createRadialGradient(half - 3, half - 3, 4, half, half, half * 0.94);
      g.addColorStop(0.0, rgbaStr(sprayMid, 0.86));
      g.addColorStop(0.45, rgbaStr(sprayDeep, 0.72));
      g.addColorStop(0.78, rgbaStr(pal.deep, 0.28));
      g.addColorStop(1.0, rgbaStr(pal.deep, 0.0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.94, 0, Math.PI * 2);
      ctx.fill();

      // Velvety fine micro-mist spray grain
      for (let i = 0; i < 42; i++) {
        const a = hash01(i * 19.7 + 2.1) * Math.PI * 2;
        const d = Math.sqrt(hash01(i * 13.3 + 5.7)) * half * 0.86;
        const r = 1.2 + hash01(i * 7.7) * 2.4;
        ctx.fillStyle = rgbaStr(i % 3 === 0 ? pal.mid : pal.deep, 0.36);
        ctx.beginPath();
        ctx.arc(half + Math.cos(a) * d, half + Math.sin(a) * d, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const set: AfroStampSet = {
      key,
      baseCloud,
      sprayCloud,
      shadowCoil,
      midCoilA,
      midCoilB,
      litCoil,
      pencilLoop,
      rimCyan,
    };
    this.stampCache.set(key, set);
    return set;
  }

  private updateMotionSpring(headYawDeg: number) {
    const dYaw = headYawDeg - this.prevHeadYaw;
    this.prevHeadYaw = headYawDeg;
    this.lagVel = this.lagVel * 0.78 - dYaw * 0.32 - this.lagYaw * 0.16;
    this.lagYaw = clamp(this.lagYaw + this.lagVel, -12, 12);
    if (Math.abs(this.lagYaw) < 0.01 && Math.abs(this.lagVel) < 0.01) {
      this.lagYaw = 0;
      this.lagVel = 0;
    }
  }

  private projectAfroCurls(params: Hair2DRenderParams): {
    frame: HeadFrame;
    cam: Cam2D;
    curls: ProjectedCurl[];
    lightDir: [number, number, number];
  } {
    const {
      shell,
      hairState,
      action,
      animTime,
      lightAngleDeg,
      vw,
      vh,
      yawDeg,
      pitchDeg,
      dist,
      targetX,
      targetY,
      targetZ,
      ox,
      oy,
    } = params;

    this.ensureAfroNodes(hairState.volume);
    const frame = this.computeHeadFrame(shell);
    const cam = makeCam2D(yawDeg, pitchDeg, dist, targetX, targetY, targetZ, vw, vh, ox, oy);

    const lAng = (lightAngleDeg * Math.PI) / 180;
    const lx0 = Math.sin(lAng) * 0.72;
    const ly0 = 0.56;
    const lz0 = Math.cos(lAng) * 0.72;
    const ll = Math.hypot(lx0, ly0, lz0) || 1;
    const lightDir: [number, number, number] = [lx0 / ll, ly0 / ll, lz0 / ll];

    // Subtle motion offset (strictly zero wind on idle or lying — magnetically locked!)
    const motion = clamp(hairState.motion, 0, 1);
    const isCalm = action === 'idle' || action === 'sit' || action === 'lie' || action === 'lie2';
    const walkBounceY = action === 'walk' ? Math.abs(Math.sin(animTime * 5.2)) * 2.8 * motion : 0;
    const walkSwayX = action === 'walk' ? Math.sin(animTime * 5.2 - 0.7) * 3.0 * motion : 0;
    const jumpLiftY =
      action === 'jump' || action === 'jump2'
        ? computeJumpKinematics(animTime, action).clothSlideY * 0.42 * motion
        : action === 'jumpingJack'
        ? computeJumpingJackLegKinematics(animTime).clothSlideY * 0.42 * motion
        : 0;
    const turnLagX = isCalm ? 0 : this.lagYaw * 0.42 * motion;

    // Live head center (around skull center y=142, z=-6) for depth splitting
    const [hcX, hcY, hcZ] = this.localToWorld(frame, 0, 142.5, -6.0);
    const [, , headCenterCz] = project3D(cam, hcX, hcY, hcZ);

    const curls: ProjectedCurl[] = [];
    for (let i = 0; i < this.afroNodes.length; i++) {
      const node = this.afroNodes[i];
      let nlx = node.lx;
      let nly = node.ly;
      let nlz = node.lz;
      if (!isCalm && node.swayW > 0.01 && motion > 0.01) {
        const rip = Math.sin(animTime * 4.2 + node.phase) * 0.8 * motion;
        nlx += (walkSwayX + turnLagX + rip) * node.swayW;
        nly += (walkBounceY + jumpLiftY) * node.swayW;
      }

      const [wx, wy, wz] = this.localToWorld(frame, nlx, nly, nlz);
      const [wnx, wny, wnz] = this.dirToWorld(frame, node.nx, node.ny, node.nz);
      const [sx, sy, cz, sc] = project3D(cam, wx, wy, wz);

      // View vector from curl toward camera
      const vxC = cam.eyeX - wx;
      const vyC = cam.eyeY - wy;
      const vzC = cam.eyeZ - wz;
      const vl = Math.hypot(vxC, vyC, vzC) || 1;
      const ndv = (wnx * vxC + wny * vyC + wnz * vzC) / vl;
      const ndl = wnx * lightDir[0] + wny * lightDir[1] + wnz * lightDir[2];

      // Camera-relative depth vs head center: positive = in front of head center, negative = behind
      const relDepth = headCenterCz - cz;

      // Exact Back vs Front split:
      // - Curls facing away from camera or behind head center plane go to BACK canvas (cleanly occluded by 3D face & ears!)
      // - Behind-ear pocket curls go to BACK canvas unless looking from directly behind!
      const isBack =
        node.behindEarPocket && ndv < 0.42
          ? true
          : node.isRootRing
          ? ndv < -0.08 || relDepth < -14
          : relDepth < -3.0 || ndv < 0.04;

      curls.push({
        node,
        sx,
        sy,
        cz,
        pxRad: node.radius * frame.scale * sc,
        relDepth,
        ndl,
        ndv,
        isBack,
      });
    }

    // Painter's depth sort: farthest first, closest last!
    curls.sort((a, b) => b.cz - a.cz);
    return { frame, cam, curls, lightDir };
  }

  /**
   * Paints seamless rooted scalp shadow wash & delicate hand-drawn pencil baby-hair curls
   * directly onto the forehead, temples, sideburns & nape so hair visibly grows OUT OF the skin!
   */
  private drawAfroRootMeltAndBabyHairs(
    ctx: CanvasRenderingContext2D,
    frame: HeadFrame,
    cam: Cam2D,
    colorId: HairColorId,
    drawBabyCurls = true
  ) {
    const pal = HAIR_PALETTES[colorId] || HAIR_PALETTES.castanho;
    const rootWashCol = mixRgb(pal.deep, [24, 12, 16], 0.35);
    const babyStrokeCol = mixRgb(pal.deep, [16, 8, 12], 0.52);

    ctx.save();
    for (let i = 0; i < this.hairlineAnchors.length; i++) {
      const h = this.hairlineAnchors[i];
      const [wx, wy, wz] = this.localToWorld(frame, h.lx, h.ly, h.lz);
      const [wnx, wny, wnz] = this.dirToWorld(frame, h.nx, h.ny, h.nz);
      const vxC = cam.eyeX - wx;
      const vyC = cam.eyeY - wy;
      const vzC = cam.eyeZ - wz;
      const vl = Math.hypot(vxC, vyC, vzC) || 1;
      const ndv = (wnx * vxC + wny * vyC + wnz * vzC) / vl;
      if (ndv < 0.08) continue;

      const [sx, sy, , sc] = project3D(cam, wx, wy, wz);
      const vis = smoothstep(0.08, 0.34, ndv);
      const washR = clamp((h.isSideburn ? 4.2 : 4.8) * frame.scale * sc, 2.2, 22);

      // Soft painterly root-to-skin glaze (lighter for straight styles where Scalp Cap already hugs hairline)
      const g = ctx.createRadialGradient(sx, sy, washR * 0.1, sx, sy, washR);
      const rootAlpha = drawBabyCurls ? 0.48 : 0.22;
      g.addColorStop(0.0, rgbaStr(rootWashCol, rootAlpha * vis));
      g.addColorStop(0.55, rgbaStr(rootWashCol, rootAlpha * 0.45 * vis));
      g.addColorStop(1.0, rgbaStr(rootWashCol, 0.0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, washR, 0, Math.PI * 2);
      ctx.fill();

      // Delicate hand-drawn artist pencil baby-hair curl wisps (oriented strictly along head-local down!)
      if (drawBabyCurls && !h.isNape && washR > 4.0) {
        const [wtx, wty, wtz] = this.dirToWorld(frame, h.tx, h.ty, h.tz);
        const [wdx, wdy, wdz] = this.dirToWorld(frame, 0, -1, 0);
        const [sx2, sy2] = project3D(cam, wx + wtx * 5.0, wy + wty * 5.0, wz + wtz * 5.0);
        const [sxDown, syDown] = project3D(cam, wx + wdx * 5.0, wy + wdy * 5.0, wz + wdz * 5.0);
        const dx = sx2 - sx;
        const dy = sy2 - sy;
        const dLen = Math.hypot(dx, dy) || 1;
        const dirX = dx / dLen;
        const dirY = dy / dLen;

        const ddx = sxDown - sx;
        const ddy = syDown - sy;
        const ddLen = Math.hypot(ddx, ddy) || 1;
        const skinX = ddx / ddLen;
        const skinY = ddy / ddLen;

        const wispLen = washR * (0.58 + hash01(h.seed * 7.1) * 0.36);
        const curlSign = h.lx >= 0 ? 1 : -1;

        ctx.strokeStyle = rgbaStr(babyStrokeCol, 0.68 * vis);
        ctx.lineWidth = clamp(washR * 0.11, 0.65, 2.0);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx - dirX * wispLen * 0.25, sy - dirY * wispLen * 0.25);
        ctx.quadraticCurveTo(
          sx + skinX * wispLen * 0.62 + dirX * curlSign * wispLen * 0.28,
          sy + skinY * wispLen * 0.62 + dirY * curlSign * wispLen * 0.28,
          sx + dirX * wispLen * 0.52 + skinX * wispLen * 0.45,
          sy + dirY * wispLen * 0.52 + skinY * wispLen * 0.45
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /**
   * Sprays a seamless shaded gouache undercoat over the ScalpShell cranium underneath Afro curls
   * so turning in 360° or enabling 'Só Cabelo' never reveals bare gray skull gaps between curls.
   */
  private drawAfroScalpUnderSpray(
    ctx: CanvasRenderingContext2D,
    frame: HeadFrame,
    cam: Cam2D,
    colorId: HairColorId,
    lightDir: [number, number, number]
  ) {
    const pal = HAIR_PALETTES[colorId] || HAIR_PALETTES.castanho;
    const [hcX, hcY, hcZ] = this.localToWorld(frame, 0, 143.6, -5.8);
    const [hcSx, hcSy, , hcSc] = project3D(cam, hcX, hcY, hcZ);

    const litSpot = evalRefSkullPoint(Math.atan2(lightDir[0], lightDir[2]), 0.36);
    const [wlX, wlY, wlZ] = this.localToWorld(frame, litSpot.x, litSpot.y, litSpot.z);
    const [lSx, lSy] = project3D(cam, wlX, wlY, wlZ);

    const sprayGrad = ctx.createRadialGradient(
      lSx,
      lSy,
      4 * hcSc * frame.scale,
      hcSx,
      hcSy + 3 * hcSc * frame.scale,
      44 * hcSc * frame.scale
    );
    sprayGrad.addColorStop(0.0, rgbaStr(mixRgb(pal.shd, pal.mid, 0.72), 0.94));
    sprayGrad.addColorStop(0.55, rgbaStr(mixRgb(pal.deep, pal.shd, 0.85), 0.94));
    sprayGrad.addColorStop(1.0, rgbaStr(mixRgb(pal.deep, [12, 6, 10], 0.25), 0.96));

    const nSlices = 40;
    const phis = [0.0, 0.25, 0.50, 0.74, 0.955];
    const grid: Array<Array<[number, number]>> = [];
    const vis: boolean[] = [];

    const [wfX, wfY, wfZ] = this.dirToWorld(frame, 0, 0, 1);
    const viewFrontDot = wfX * cam.fzX + wfY * cam.fzY + wfZ * cam.fzZ;

    for (let i = 0; i <= nSlices; i++) {
      const theta = (i / nSlices) * Math.PI * 2 - Math.PI;
      const absT = Math.abs(theta);
      const earTuck =
        viewFrontDot > 0.16 ? smoothstep(1.32, 1.50, absT) * (1 - smoothstep(1.60, 1.78, absT)) : 0;
      const col: Array<[number, number]> = [];
      let maxNdv = -1;
      for (let r = 0; r < phis.length; r++) {
        const ph = r === phis.length - 1 ? lerp(phis[r], 0.87, earTuck) : phis[r];
        const base = evalRefSkullPoint(theta, ph);
        let ox = base.x;
        let oy = base.y - 143.6;
        let oz = base.z + 5.8;
        const ol = Math.hypot(ox, oy, oz) || 1;
        ox /= ol;
        oy /= ol;
        oz /= ol;
        const loft = lerp(1.75, 0.35, ph);
        const [wx, wy, wz] = this.localToWorld(frame, base.x + ox * loft, base.y + oy * loft, base.z + oz * loft);
        const [sx, sy] = project3D(cam, wx, wy, wz);
        col.push([sx, sy]);
        if (r >= 1 && r <= 3) {
          const [wnx, wny, wnz] = this.dirToWorld(frame, ox, oy, oz);
          const vxC = cam.eyeX - wx;
          const vyC = cam.eyeY - wy;
          const vzC = cam.eyeZ - wz;
          const vl = Math.hypot(vxC, vyC, vzC) || 1;
          const ndv = (wnx * vxC + wny * vyC + wnz * vzC) / vl;
          if (ndv > maxNdv) maxNdv = ndv;
        }
      }
      grid.push(col);
      vis.push(maxNdv > -0.20);
    }

    ctx.save();
    ctx.fillStyle = sprayGrad;
    ctx.strokeStyle = sprayGrad;
    ctx.lineWidth = 1.05;
    ctx.lineJoin = 'round';
    for (let i = 0; i < nSlices; i++) {
      if (!vis[i] && !vis[(i + 1) % nSlices]) continue;
      const a = grid[i];
      const b = grid[i + 1];
      const rMax = phis.length - 1;
      ctx.beginPath();
      ctx.moveTo(a[0][0], a[0][1]);
      for (let r = 1; r <= rMax; r++) ctx.lineTo(a[r][0], a[r][1]);
      for (let r = rMax; r >= 0; r--) ctx.lineTo(b[r][0], b[r][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private stampCurl(
    ctx: CanvasRenderingContext2D,
    img: HTMLCanvasElement,
    x: number,
    y: number,
    r: number,
    roll: number,
    alpha = 1
  ) {
    if (r < 1.0 || alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(x, y);
    ctx.rotate(roll);
    const d = r * 2.15;
    ctx.drawImage(img, -d * 0.5, -d * 0.5, d, d);
    ctx.restore();
  }

  /**
   * Smoothly subdivides a projected 2D lock spine using Catmull-Rom interpolation
   * so brush ribbons drape cleanly with zero polygonal corners or sawtooth tips.
   */
  private sampleSmoothSpine(
    raw: Array<[number, number, number, number]>,
    subSteps = 3
  ): Array<[number, number, number, number]> {
    if (raw.length < 3) return raw;
    const out: Array<[number, number, number, number]> = [];
    const n = raw.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = raw[Math.max(0, i - 1)];
      const p1 = raw[i];
      const p2 = raw[i + 1];
      const p3 = raw[Math.min(n - 1, i + 2)];
      for (let s = 0; s < subSteps; s++) {
        const t = s / subSteps;
        const t2 = t * t;
        const t3 = t2 * t;
        const cr = (a: number, b: number, c: number, d: number) =>
          0.5 *
          (2 * b +
            (-a + c) * t +
            (2 * a - 5 * b + 4 * c - d) * t2 +
            (-a + 3 * b - 3 * c + d) * t3);
        out.push([
          cr(p0[0], p1[0], p2[0], p3[0]),
          cr(p0[1], p1[1], p2[1], p3[1]),
          lerp(p1[2], p2[2], t),
          lerp(p1[3], p2[3], t),
        ]);
      }
    }
    out.push(raw[n - 1]);
    return out;
  }

  /**
   * Traces a buttery-smooth Catmull-Rom / quadratic-midpoint curve through 2D points.
   */
  private traceSmoothClosedPath(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>) {
    const n = pts.length;
    if (n < 3) return;
    ctx.beginPath();
    ctx.moveTo((pts[0][0] + pts[n - 1][0]) * 0.5, (pts[0][1] + pts[n - 1][1]) * 0.5);
    for (let i = 0; i < n; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p0[0], p0[1], (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5);
    }
    ctx.closePath();
  }

  /**
   * Paints a borderless, soft-tapered Arcane gouache hair clump along a smooth spine.
   * Both root (soft fade-in) and tip (calligraphic pointed feather) taper cleanly so
   * overlapping clumps fuse into an organic painted mass rather than stiff cardboard strips.
   */
  private drawPainterlyClump(
    ctx: CanvasRenderingContext2D,
    rawPts: Array<[number, number, number, number]>,
    widthRoot: number,
    widthMid: number,
    widthTip: number,
    colTop: [number, number, number],
    colMid: [number, number, number],
    colBot: [number, number, number],
    scRef: number,
    alpha = 0.88,
    rootFadeAlpha = 0.12
  ) {
    if (rawPts.length < 3) return;
    const pts = this.sampleSmoothSpine(rawPts, 4);
    const leftSide: Array<[number, number]> = [];
    const rightSide: Array<[number, number]> = [];

    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const pPrev = pts[Math.max(0, i - 1)];
      const pNext = pts[Math.min(pts.length - 1, i + 1)];
      const tx = pNext[0] - pPrev[0];
      const ty = pNext[1] - pPrev[1];
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl;
      const ny = tx / tl;

      const rootRamp = lerp(0.08, 1.0, smoothstep(0.0, 0.22, t));
      const tipRamp = 1.0 - Math.pow(smoothstep(0.58, 1.0, t), 1.35) * 0.96;
      const bodyW =
        t < 0.44
          ? lerp(widthRoot, widthMid, smoothstep(0.0, 0.44, t))
          : lerp(widthMid, widthTip, (t - 0.44) / 0.56);
      const w = bodyW * rootRamp * tipRamp * scRef;
      leftSide.push([pts[i][0] + nx * w, pts[i][1] + ny * w]);
      rightSide.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
    }

    const grad = ctx.createLinearGradient(
      pts[0][0],
      pts[0][1],
      pts[pts.length - 1][0],
      pts[pts.length - 1][1]
    );
    grad.addColorStop(0.0, rgbaStr(colTop, alpha * rootFadeAlpha));
    grad.addColorStop(0.22, rgbaStr(colTop, alpha));
    grad.addColorStop(0.58, rgbaStr(colMid, alpha));
    grad.addColorStop(0.92, rgbaStr(colBot, alpha * 0.94));
    grad.addColorStop(1.0, rgbaStr(colBot, alpha * 0.35));

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < leftSide.length; i++) {
      const prev = leftSide[i - 1];
      const cur = leftSide[i];
      ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
    }
    ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    for (let i = rightSide.length - 1; i >= 1; i--) {
      const cur = rightSide[i];
      const next = rightSide[i - 1];
      ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + next[0]) * 0.5, (cur[1] + next[1]) * 0.5);
    }
    ctx.closePath();
    ctx.fill();
  }

  /**
   * Draws an organic curved Arcane/Fortiche anisotropic sheen halo wrapping horizontally
   * across hair curvature using soft feathered painterly bristle dashes along strand flow.
   */
  private drawArcaneSheenBand(
    ctx: CanvasRenderingContext2D,
    samples: Array<{
      x: number;
      y: number;
      fx: number;
      fy: number;
      sc: number;
      ndl: number;
      ndv: number;
      seed: number;
    }>,
    specCol: [number, number, number],
    litCol: [number, number, number],
    alphaScale = 1.0
  ) {
    if (samples.length < 3) return;
    ctx.save();
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (s.ndv < 0.14) continue;
      const litW = smoothstep(-0.12, 0.72, s.ndl) * smoothstep(0.14, 0.44, s.ndv);
      if (litW < 0.06) continue;

      const u = i / Math.max(1, samples.length - 1);
      const bandEnv = Math.sin(u * Math.PI);
      const rimScale = 0.55 + 0.45 * smoothstep(0.14, 0.48, s.ndv);
      const jitter = 0.65 + hash01(s.seed * 11.3) * 0.55;
      const halfLen = (3.4 + hash01(s.seed * 7.1) * 2.8) * s.sc * (0.68 + 0.45 * bandEnv) * rimScale;
      const thick = clamp((1.4 + hash01(s.seed * 5.7) * 1.2) * s.sc, 0.9, 4.0);
      const shift = (hash01(s.seed * 17.9) - 0.5) * 1.8 * s.sc;

      const cx = s.x + s.fx * shift;
      const cy = s.y + s.fy * shift;
      const x0 = cx - s.fx * halfLen;
      const y0 = cy - s.fy * halfLen;
      const x1 = cx + s.fx * halfLen;
      const y1 = cy + s.fy * halfLen;

      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      const col = i % 3 === 0 ? litCol : specCol;
      const a = clamp(litW * jitter * (0.28 + 0.24 * bandEnv) * alphaScale, 0.05, 0.56);
      g.addColorStop(0.0, rgbaStr(col, 0.0));
      g.addColorStop(0.45, rgbaStr(col, a));
      g.addColorStop(0.65, rgbaStr(col, a * 0.9));
      g.addColorStop(1.0, rgbaStr(col, 0.0));

      ctx.strokeStyle = g;
      ctx.lineWidth = thick;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Renders rich 360°-layered pure-2D hand-painted Arcane/Fortiche hair for
   * 'curto' (Chanel), 'medio', 'longo', and 'rabo' anchored onto the fitted 3D Scalp Cap.
   *
   * Architectural guarantees:
   *  1. Zero bald forehead/scalp dome holes: parted curtain bangs & sleek skull canopy cover
   *     the 3D Scalp Cap across 360° while keeping eyes, brows & ears clear.
   *  2. Zero wooden plank strips or stiff vertical cream lines: cohesive closed silhouette masses
   *     + soft borderless gouache clump strokes + curved horizontal Arcane sheen halos + tapered wisps.
   *  3. Physically exact 360° compositing: every visible skull-facing patch (ndv >= -0.06) sits on
   *     front pass over ScalpShell, while far-side / behind-neck / behind-ear drapes sit cleanly on back pass.
   */
  private renderStraightStyle(
    ctx: CanvasRenderingContext2D,
    params: Hair2DRenderParams,
    pass: 'back' | 'front'
  ) {
    const {
      shell,
      hairState,
      action,
      animTime,
      lightAngleDeg,
      showInk,
      showRim,
      paletteKey,
      vw,
      vh,
      yawDeg,
      pitchDeg,
      dist,
      targetX,
      targetY,
      targetZ,
      ox,
      oy,
    } = params;

    const style = hairState.style;
    const vol = clamp(hairState.volume, 0, 1);
    const motion = clamp(hairState.motion, 0, 1);
    const pal = HAIR_PALETTES[hairState.color] || HAIR_PALETTES.castanho;
    const frame = this.computeHeadFrame(shell);
    const cam = makeCam2D(yawDeg, pitchDeg, dist, targetX, targetY, targetZ, vw, vh, ox, oy);

    this.ensureAfroNodes(hairState.volume);

    const isCalm = action === 'idle' || action === 'sit' || action === 'lie' || action === 'lie2';
    const isArm =
      action === 'armT' ||
      action === 'clapFront' ||
      action === 'armsUp' ||
      action === 'heartHead' ||
      action === 'armSeq';
    const swayX = isCalm
      ? 0
      : (this.lagYaw * 0.65 + Math.sin(animTime * 4.4) * (isArm ? 1.1 : 3.6)) * motion;
    const bounceY = action === 'walk' ? Math.abs(Math.sin(animTime * 5.2)) * 2.4 * motion : 0;
    const jumpY =
      action === 'jump' || action === 'jump2'
        ? computeJumpKinematics(animTime, action).clothSlideY * 0.35 * motion
        : action === 'jumpingJack'
        ? computeJumpingJackLegKinematics(animTime).clothSlideY * 0.35 * motion
        : 0;

    // Project head-local coordinates rigidly locked to live skull, with gentle floor-plane rest clamp
    // so long hanging tips never poke underneath the studio floor (Y = -412) when lying on the ground!
    const P = (lx: number, ly: number, lz: number): [number, number, number, number] => {
      const [wx, wyRaw, wz] = this.localToWorld(frame, lx, ly, lz);
      const wy = action === 'lie2' && wyRaw < -410.5 ? -410.5 : wyRaw;
      return project3D(cam, wx, wy, wz);
    };

    const [hcX, hcY, hcZ] = this.localToWorld(frame, 0, 143.6, -5.8);
    const [hcSx, hcSy, headCenterCz, hcSc] = project3D(cam, hcX, hcY, hcZ);

    const lAng = (lightAngleDeg * Math.PI) / 180;
    const lx0 = Math.sin(lAng) * 0.72;
    const ly0 = 0.56;
    const lz0 = Math.cos(lAng) * 0.72;
    const ll = Math.hypot(lx0, ly0, lz0) || 1;
    const lightDir: [number, number, number] = [lx0 / ll, ly0 / ll, lz0 / ll];

    const rimRgb: [number, number, number] =
      paletteKey === 'zaun'
        ? [244, 134, 198]
        : paletteKey === 'paper'
        ? [255, 240, 224]
        : [104, 232, 236];
    const inkCol = mixRgb(pal.deep, [12, 6, 12], 0.68);

    const [wfX, wfY, wfZ] = this.dirToWorld(frame, 0, 0, 1);
    const viewFrontDot = wfX * cam.fzX + wfY * cam.fzY + wfZ * cam.fzZ;

    const skullPt = (theta: number, phi: number, loft: number): Pt3 => {
      const base = evalRefSkullPoint(theta, phi);
      let ox0 = base.x;
      let oy0 = base.y - 143.6;
      let oz0 = base.z + 5.8;
      const len = Math.hypot(ox0, oy0, oz0) || 1;
      ox0 /= len;
      oy0 /= len;
      oz0 /= len;
      return {
        x: base.x + ox0 * loft,
        y: base.y + oy0 * loft,
        z: base.z + oz0 * loft,
      };
    };

    const pointNdv = (pt: Pt3, outDir?: Pt3): { ndv: number; ndl: number; cz: number } => {
      let dx = outDir ? outDir.x : pt.x;
      let dy = outDir ? outDir.y : pt.y - 143.6;
      let dz = outDir ? outDir.z : pt.z + 5.8;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl;
      dy /= dl;
      dz /= dl;
      const [wx, wy, wz] = this.localToWorld(frame, pt.x, pt.y, pt.z);
      const [wnx, wny, wnz] = this.dirToWorld(frame, dx, dy, dz);
      const vxC = cam.eyeX - wx;
      const vyC = cam.eyeY - wy;
      const vzC = cam.eyeZ - wz;
      const vl = Math.hypot(vxC, vyC, vzC) || 1;
      const [, , cz] = project3D(cam, wx, wy, wz);
      return {
        ndv: (wnx * vxC + wny * vyC + wnz * vzC) / vl,
        ndl: wnx * lightDir[0] + wny * lightDir[1] + wnz * lightDir[2],
        cz,
      };
    };

    const skullLoft = style === 'rabo' ? 1.15 + vol * 1.45 : 1.55 + vol * 2.85;
    const crownPt = skullPt(0, 0, skullLoft + 1.4);
    const crownProj = P(crownPt.x, crownPt.y, crownPt.z);
    const litAnchor = skullPt(Math.atan2(lightDir[0], lightDir[2]), 0.34, skullLoft);
    const litProj = P(litAnchor.x, litAnchor.y, litAnchor.z);

    const crownCenterProj = P(0, 162, 2);

    // Unified screen-space painterly skull dome gradient (warm midtone -> soft shadow, zero harsh dark trench!)
    const domeGrad = ctx.createRadialGradient(
      lerp(litProj[0], crownCenterProj[0], 0.45),
      lerp(litProj[1], crownCenterProj[1], 0.45),
      5 * hcSc * frame.scale,
      hcSx,
      hcSy + 4 * hcSc * frame.scale,
      46 * hcSc * frame.scale
    );
    domeGrad.addColorStop(0.0, rgbaStr(mixRgb(pal.mid, pal.lit, 0.56), 1.0));
    domeGrad.addColorStop(0.55, rgbaStr(mixRgb(pal.shd, pal.mid, 0.80), 1.0));
    domeGrad.addColorStop(0.88, rgbaStr(mixRgb(pal.shd, pal.mid, 0.48), 1.0));
    domeGrad.addColorStop(1.0, rgbaStr(mixRgb(pal.shd, pal.mid, 0.30), 1.0));

    /**
     * Paints the seamless skull-hugging hair canopy on FRONT pass over every ScalpShell zone
     * facing the camera, keeping the forehead hairline & ear pocket cleanly smooth (no corner notches!).
     * Returns a Path2D of the painted canopy so crown brushwork & sheen halos clip 100% cleanly inside it.
     */
    const drawSeamlessSkullCanopy = (tightToHairline: boolean): Path2D | null => {
      if (pass !== 'front') return null;
      const nSlices = 48;
      const phis = [0.0, 0.24, 0.50, 0.74, tightToHairline ? 1.012 : 0.955];
      const grid: Array<Array<[number, number, number, number]>> = [];
      const sliceVis: boolean[] = [];

      for (let i = 0; i <= nSlices; i++) {
        const theta = (i / nSlices) * Math.PI * 2 - Math.PI;
        const absT = Math.abs(theta);
        const earTuck =
          viewFrontDot > 0.14
            ? tightToHairline
              ? smoothstep(1.26, 1.50, absT) * (1 - smoothstep(1.64, 1.88, absT))
              : smoothstep(1.18, 1.48, absT) * (1 - smoothstep(1.66, 1.98, absT))
            : 0;
        const napeLift = tightToHairline ? smoothstep(1.92, 2.95, absT) * 0.105 : 0;
        const edgePhi = clamp(
          phis[4] - earTuck * (tightToHairline ? 0.058 : 0.020) - napeLift,
          0.84,
          1.014
        );

        const col: Array<[number, number, number, number]> = [];
        let maxNdv = -1;
        for (let r = 0; r < phis.length; r++) {
          const ph = r === phis.length - 1 ? edgePhi : phis[r];
          const loft =
            r === 0
              ? skullLoft + 1.1
              : lerp(skullLoft + 0.85, tightToHairline ? skullLoft * 0.42 : skullLoft * 0.78, ph);
          const p = skullPt(theta, ph, loft);
          const pr = P(p.x, p.y, p.z);
          col.push(pr);
          if (r >= 1 && r <= 3) {
            const { ndv } = pointNdv(p);
            if (ndv > maxNdv) maxNdv = ndv;
          }
        }
        grid.push(col);
        sliceVis.push(maxNdv > -0.18);
      }

      ctx.save();
      // Pass 1: Single buttery-smooth upper-dome silhouette arch aligned with live projected crown direction!
      if (showInk || (showRim && paletteKey !== 'paper')) {
        const cUx = crownProj[0] - hcSx;
        const cUy = crownProj[1] - hcSy;
        const cULen = Math.hypot(cUx, cUy) || 1;
        const upX = cUx / cULen;
        const upY = cUy / cULen;
        const crownAng = Math.atan2(upY, upX);
        const relMin = -Math.PI * 0.5 + 0.16;
        const relMax = Math.PI * 0.5 - 0.28;
        const rimRing: Array<{ x: number; y: number; ang: number; d: number }> = [];
        let maxCrownR = 1;
        for (let i = 0; i < nSlices; i++) {
          const theta = (i / nSlices) * Math.PI * 2 - Math.PI;
          const absT = Math.abs(theta);
          const maxR = absT < 1.2 ? 1 : absT < 1.65 ? 2 : 3;
          for (let r = 1; r <= maxR; r++) {
            const p = grid[i][r];
            const dxC = p[0] - hcSx;
            const dyC = p[1] - hcSy;
            if (dxC * upX + dyC * upY < 16 * hcSc * frame.scale) continue;
            let relAng = Math.atan2(dyC, dxC) - crownAng;
            while (relAng > Math.PI) relAng -= Math.PI * 2;
            while (relAng < -Math.PI) relAng += Math.PI * 2;
            if (relAng <= relMin || relAng >= relMax) continue;
            const d = Math.hypot(dxC, dyC);
            if (d > maxCrownR) maxCrownR = d;
            rimRing.push({ x: p[0], y: p[1], ang: relAng, d });
          }
        }
        const nBins = 24;
        const minRimR = maxCrownR * 0.88;
        const outerPts: Array<[number, number]> = [];
        for (let b = 0; b < nBins; b++) {
          const aLo = lerp(relMin, relMax, b / nBins);
          const aHi = lerp(relMin, relMax, (b + 1) / nBins);
          let bestD = -1;
          let bestPt: [number, number] | null = null;
          for (let k = 0; k < rimRing.length; k++) {
            const pt = rimRing[k];
            if (pt.ang >= aLo && pt.ang <= aHi && pt.d > bestD) {
              bestD = pt.d;
              bestPt = [pt.x, pt.y];
            }
          }
          if (bestPt && bestD >= minRimR) {
            outerPts.push(bestPt);
          }
        }
        if (outerPts.length >= 4) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(outerPts[0][0], outerPts[0][1]);
          for (let i = 1; i < outerPts.length - 1; i++) {
            ctx.quadraticCurveTo(
              outerPts[i][0],
              outerPts[i][1],
              (outerPts[i][0] + outerPts[i + 1][0]) * 0.5,
              (outerPts[i][1] + outerPts[i + 1][1]) * 0.5
            );
          }
          ctx.lineTo(outerPts[outerPts.length - 1][0], outerPts[outerPts.length - 1][1]);
          if (showRim && paletteKey !== 'paper') {
            ctx.strokeStyle = rgbaStr(rimRgb, 0.44);
            ctx.lineWidth = clamp(hcSc * frame.scale * 2.4, 1.8, 4.8);
            ctx.stroke();
          }
          if (showInk) {
            ctx.strokeStyle = rgbaStr(inkCol, 0.58);
            ctx.lineWidth = clamp(hcSc * frame.scale * 1.1, 0.85, 2.1);
            ctx.stroke();
          }
        }
      }

      // Pass 2: Seamless solid screen-space gradient canopy fill + Path2D union for crisp crown clipping
      const canopyPath = new Path2D();
      ctx.fillStyle = domeGrad;
      ctx.strokeStyle = domeGrad;
      ctx.lineWidth = 1.0;
      ctx.lineJoin = 'round';
      for (let i = 0; i < nSlices; i++) {
        if (!sliceVis[i] && !sliceVis[(i + 1) % nSlices]) continue;
        const a = grid[i];
        const b = grid[i + 1];
        const rMax = phis.length - 1;
        const qPath = new Path2D();
        qPath.moveTo(a[0][0], a[0][1]);
        for (let r = 1; r <= rMax; r++) qPath.lineTo(a[r][0], a[r][1]);
        for (let r = rMax; r >= 0; r--) qPath.lineTo(b[r][0], b[r][1]);
        qPath.closePath();
        canopyPath.addPath(qPath);
        ctx.fill(qPath);
        ctx.stroke(qPath);
      }
      ctx.restore();
      return canopyPath;
    };

    const drawFineWisp = (
      pts3: Pt3[],
      col: [number, number, number],
      alpha: number,
      width: number
    ) => {
      const pr = pts3.map((p) => P(p.x, p.y, p.z));
      const sm = this.sampleSmoothSpine(pr, 3);
      if (sm.length < 3) return;
      const g = ctx.createLinearGradient(
        sm[0][0],
        sm[0][1],
        sm[sm.length - 1][0],
        sm[sm.length - 1][1]
      );
      g.addColorStop(0.0, rgbaStr(col, alpha * 0.14));
      g.addColorStop(0.38, rgbaStr(col, alpha));
      g.addColorStop(1.0, rgbaStr(col, alpha * 0.04));
      ctx.strokeStyle = g;
      ctx.lineWidth = clamp(width * sm[0][3] * frame.scale, 0.65, 2.25);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sm[0][0], sm[0][1]);
      for (let i = 1; i < sm.length - 1; i++) {
        ctx.quadraticCurveTo(
          sm[i][0],
          sm[i][1],
          (sm[i][0] + sm[i + 1][0]) * 0.5,
          (sm[i][1] + sm[i + 1][1]) * 0.5
        );
      }
      ctx.lineTo(sm[sm.length - 1][0], sm[sm.length - 1][1]);
      ctx.stroke();
    };

    /**
     * Paints multi-toned directional gouache hair bands and silky strand lines directly across
     * the skull dome & temples on FRONT pass so the top/sides have the same hand-painted
     * brushstroke richness as the flowing tail and never look flat or plastic.
     */
    const drawBrushedCrownStrands = (isRabo: boolean, tiePos?: Pt3) => {
      if (pass !== 'front') return;
      const nBands = isRabo ? 32 : 28;

      if (isRabo && tiePos) {
        for (let i = 0; i < nBands; i++) {
          const theta = ((i + 0.5) / nBands) * Math.PI * 2 - Math.PI;
          const absT = Math.abs(theta);
          const earTuck =
            viewFrontDot > 0.14
              ? smoothstep(1.30, 1.50, absT) * (1 - smoothstep(1.62, 1.84, absT))
              : 0;
          const phiRoot = clamp(0.92 - earTuck * 0.10 - smoothstep(1.92, 2.95, absT) * 0.08, 0.78, 0.94);

          let p0: Pt3;
          let p1: Pt3;
          let p2: Pt3;
          let p3: Pt3;
          if (absT < 1.05) {
            // Front/top forehead strands arch UP over the crown toward the back tie (NEVER crossing sideways!)
            const backTheta = theta >= 0 ? Math.PI - theta * 0.25 : -Math.PI - theta * 0.25;
            p0 = skullPt(theta, 0.80, skullLoft * 0.76);
            p1 = skullPt(theta * 0.78, 0.42, skullLoft * 0.84);
            p2 = skullPt(backTheta, 0.20, skullLoft * 0.84);
            p3 = {
              x: lerp(p2.x, tiePos.x, 0.86),
              y: lerp(p2.y, tiePos.y, 0.86),
              z: lerp(p2.z, tiePos.z + 2.0, 0.86),
            };
          } else {
            // Temple/side/nape strands sweep cleanly backward along the sides toward tiePos
            const targetTheta = theta >= 0 ? Math.PI : -Math.PI;
            p0 = skullPt(theta, Math.min(phiRoot, 0.85), skullLoft * 0.72);
            p1 = skullPt(lerp(theta, targetTheta, 0.36), lerp(phiRoot, 0.46, 0.48), skullLoft * 0.84);
            p2 = skullPt(lerp(theta, targetTheta, 0.76), 0.34, skullLoft * 0.84);
            p3 = {
              x: lerp(p2.x, tiePos.x, 0.84),
              y: lerp(p2.y, tiePos.y, 0.84),
              z: lerp(p2.z, tiePos.z + 2.0, 0.84),
            };
          }

          const n0 = pointNdv(p0).ndv;
          const { ndv: n1, ndl } = pointNdv(p1);
          const n2 = pointNdv(p2).ndv;
          if (Math.min(n0, n1) < 0.14) continue;
          const rimCull = smoothstep(0.14, 0.44, Math.min(n0, n1, Math.max(0.18, n2 + 0.14)));

          const litAmt = clamp(ndl * 0.5 + 0.5, 0, 1);
          const toneMode = i % 3;
          const colTop =
            toneMode === 0
              ? mixRgb(pal.deep, pal.shd, 0.65)
              : toneMode === 1
              ? mixRgb(pal.shd, pal.mid, 0.50 + litAmt * 0.40)
              : mixRgb(pal.mid, pal.lit, 0.28 + litAmt * 0.50);
          const colMid =
            toneMode === 0
              ? pal.shd
              : toneMode === 1
              ? pal.mid
              : mixRgb(pal.mid, pal.lit, 0.20 + litAmt * 0.40);
          const colBot = mixRgb(pal.deep, pal.shd, 0.60);

          const jW = (0.85 + hash01(i * 4.3) * 0.45) * lerp(0.45, 1.0, rimCull);
          const prPts = [P(p0.x, p0.y, p0.z), P(p1.x, p1.y, p1.z), P(p2.x, p2.y, p2.z), P(p3.x, p3.y, p3.z)];
          this.drawPainterlyClump(
            ctx,
            prPts,
            2.2 * jW,
            3.9 * jW,
            1.2,
            colTop,
            colMid,
            colBot,
            prPts[1][3] * frame.scale,
            (toneMode === 0 ? 0.36 : 0.46) * rimCull,
            0.04
          );

          if ((i % 2 === 0 || litAmt > 0.68) && rimCull > 0.35) {
            const wispCol = toneMode === 0 ? pal.deep : mixRgb(pal.lit, pal.spec, litAmt * 0.42);
            drawFineWisp([p0, p1, p2, p3], wispCol, (toneMode === 0 ? 0.34 : 0.28) * rimCull, 0.85);
          }
        }
        return;
      }

      // Chanel / Médio / Longo: swept radial lock bands radiating smoothly under bangs & over crown/sides
      for (let i = 0; i < nBands; i++) {
        const theta = ((i + 0.5) / nBands) * Math.PI * 2 - Math.PI;
        const absT = Math.abs(theta);
        const earTuck =
          viewFrontDot > 0.14
            ? smoothstep(1.30, 1.50, absT) * (1 - smoothstep(1.62, 1.84, absT))
            : 0;
        const frontRecess = (1 - smoothstep(0.0, 1.25, absT)) * 0.14;
        const phiEnd = clamp(0.84 - earTuck * 0.04 - frontRecess, 0.72, 0.86);

        const p0 = skullPt(theta, 0.06, skullLoft * 0.84);
        const p1 = skullPt(theta + (theta >= 0 ? 0.05 : -0.05), 0.32, skullLoft * 0.85);
        const p2 = skullPt(theta + (theta >= 0 ? 0.06 : -0.06), 0.56, skullLoft * 0.83);
        const p3 = skullPt(theta, phiEnd, skullLoft * 0.78);

        const n0 = pointNdv(p0).ndv;
        const { ndv: n1, ndl } = pointNdv(p1);
        const n2 = pointNdv(p2).ndv;
        if (Math.max(n0, n1, n2) < 0.14) continue;
        const rimCull = smoothstep(0.10, 0.38, Math.min(Math.max(n0, n1), Math.max(n1, n2)));

        const litAmt = clamp(ndl * 0.52 + 0.50, 0, 1);
        const toneMode = i % 3;
        const colTop =
          toneMode === 0
            ? mixRgb(pal.deep, pal.shd, 0.65)
            : toneMode === 1
            ? mixRgb(pal.shd, pal.mid, 0.45 + litAmt * 0.45)
            : mixRgb(pal.mid, pal.lit, 0.32 + litAmt * 0.50);
        const colMid =
          toneMode === 0
            ? pal.shd
            : toneMode === 1
            ? pal.mid
            : mixRgb(pal.mid, pal.lit, 0.22 + litAmt * 0.42);
        const colBot = mixRgb(pal.deep, pal.shd, 0.55);

        const jW = (0.86 + hash01(i * 6.7) * 0.46) * lerp(0.45, 1.0, rimCull);
        const prPts = [P(p0.x, p0.y, p0.z), P(p1.x, p1.y, p1.z), P(p2.x, p2.y, p2.z), P(p3.x, p3.y, p3.z)];
        this.drawPainterlyClump(
          ctx,
          prPts,
          2.0 * jW,
          3.9 * jW,
          1.2,
          colTop,
          colMid,
          colBot,
          prPts[1][3] * frame.scale,
          (toneMode === 0 ? 0.40 : 0.50) * rimCull,
          0.08
        );

        if ((i % 2 === 0 || litAmt > 0.66) && rimCull > 0.35) {
          const wispCol = toneMode === 0 ? pal.deep : mixRgb(pal.lit, pal.spec, litAmt * 0.38);
          drawFineWisp([p0, p1, p2, p3], wispCol, (toneMode === 0 ? 0.32 : 0.28) * rimCull, 0.82);
        }
      }
    };

    /**
     * Paints a circumferential horizontal Arcane specular gloss halo wrapping smoothly around
     * the skull curvature (`along theta`, NEVER radial spokes pointing out from the crown pole!).
     */
    const drawCircumferentialCrownHalo = (phiRing: number, alphaScale: number, nSamples = 32) => {
      const samples: Array<{
        x: number;
        y: number;
        fx: number;
        fy: number;
        sc: number;
        ndl: number;
        ndv: number;
        seed: number;
      }> = [];
      for (let i = 0; i < nSamples; i++) {
        const theta = ((i + 0.5) / nSamples) * Math.PI * 2 - Math.PI;
        const jitterPhi = phiRing + (hash01(i * 9.3 + phiRing * 31) - 0.5) * 0.045;
        const pMid = skullPt(theta, jitterPhi, skullLoft * 0.96);
        const pPrev = skullPt(theta - 0.15, jitterPhi, skullLoft * 0.96);
        const pNext = skullPt(theta + 0.15, jitterPhi, skullLoft * 0.96);
        const prMid = P(pMid.x, pMid.y, pMid.z);
        const prPrev = P(pPrev.x, pPrev.y, pPrev.z);
        const prNext = P(pNext.x, pNext.y, pNext.z);
        const dx = prNext[0] - prPrev[0];
        const dy = prNext[1] - prPrev[1];
        const dl = Math.hypot(dx, dy) || 1;
        const { ndv: nMid, ndl } = pointNdv(pMid);
        const nPrev = pointNdv(pPrev).ndv;
        const nNext = pointNdv(pNext).ndv;
        const ndv = Math.min(nMid, nPrev, nNext);
        samples.push({
          x: prMid[0],
          y: prMid[1],
          fx: dx / dl,
          fy: dy / dl,
          sc: prMid[3] * frame.scale,
          ndl,
          ndv,
          seed: i * 1.9 + phiRing * 13.7,
        });
      }
      this.drawArcaneSheenBand(ctx, samples, pal.spec, pal.lit, alphaScale);
    };

    // =========================================================================
    // STYLE 1: 'rabo' — Sleek Pulled-Back Ponytail + Sculpted Scrunchy + Plume
    // =========================================================================
    if (style === 'rabo') {
      const tiePos: Pt3 = { x: 0, y: 151.5 + vol * 1.0, z: -41.5 - vol * 1.4 };
      const tieProj = P(tiePos.x, tiePos.y, tiePos.z);
      const tailIsBack = headCenterCz - tieProj[2] < -1.5;

      ctx.save();
      // 1. Tight conformal brushed skull wrap (100% covers ScalpShell from forehead hairline to nape!)
      const raboCanopyClip = drawSeamlessSkullCanopy(true);

      // 2. Rich hand-painted converging crown strands + clipped circumferential sheen halos
      if (pass === 'front') {
        drawBrushedCrownStrands(true, tiePos);
        ctx.save();
        if (raboCanopyClip) ctx.clip(raboCanopyClip);
        drawCircumferentialCrownHalo(0.30, 0.72, 30);
        drawCircumferentialCrownHalo(0.37, 0.88, 30);
        ctx.restore();

        // Delicate face-framing temple tendrils
        if (viewFrontDot > -0.15) {
          for (const sgn of [-1, 1] as const) {
            const pRoot = skullPt(sgn * 0.96, 0.90, skullLoft * 0.65);
            const pMid: Pt3 = {
              x: sgn * (25.2 + vol * 1.2) + swayX * 0.2,
              y: 135,
              z: 10.5,
            };
            const pTip: Pt3 = {
              x: sgn * (22.4 + vol * 0.8) + swayX * 0.55,
              y: 112 + bounceY * 0.3,
              z: 8.5,
            };
            const { ndv, ndl } = pointNdv(pRoot);
            if (ndv > 0.04) {
              const cLit = mixRgb(pal.mid, pal.lit, clamp(ndl * 0.4 + 0.5, 0, 1));
              this.drawPainterlyClump(
                ctx,
                [P(pRoot.x, pRoot.y, pRoot.z), P(pMid.x, pMid.y, pMid.z), P(pTip.x, pTip.y, pTip.z)],
                1.8,
                2.6,
                0.22,
                cLit,
                pal.mid,
                pal.shd,
                hcSc * frame.scale,
                0.94,
                0.28
              );
              drawFineWisp([pRoot, pMid, pTip], pal.deep, 0.48, 0.78);
            }
          }
        }
      }

      // 3. Flowing S-Curve Ponytail Plume + Sculpted Fabric Scrunchy Tie
      if (tailIsBack === (pass === 'back')) {
        const dropTail = 44 - vol * 6;
        const flareW = 12.0 + vol * 4.5;
        const tailCenterPts: Pt3[] = [
          tiePos,
          { x: swayX * 0.18, y: 155.5 + vol * 2.0 + bounceY * 0.2, z: tiePos.z - 12.5 - vol * 2.5 },
          { x: swayX * 0.48, y: 132 + bounceY * 0.4, z: tiePos.z - 21 - vol * 3.2 },
          { x: swayX * 0.82, y: 98 + bounceY * 0.65 + jumpY * 0.5, z: tiePos.z - 20.5 - vol * 2.5 },
          { x: swayX * 1.15, y: 66 + bounceY * 0.85 + jumpY * 0.8, z: tiePos.z - 14.5 },
          { x: swayX * 1.4, y: dropTail + bounceY + jumpY, z: tiePos.z - 8 },
        ];
        const tailCenterProj = this.sampleSmoothSpine(
          tailCenterPts.map((p) => P(p.x, p.y, p.z)),
          3
        );
        const tailTop = tailCenterProj[0];
        const tailBot = tailCenterProj[tailCenterProj.length - 1];

        const leftContour: Array<[number, number]> = [];
        const rightContour: Array<[number, number]> = [];
        for (let i = 0; i < tailCenterProj.length; i++) {
          const t = i / (tailCenterProj.length - 1);
          const c = tailCenterProj[i];
          const cPrev = tailCenterProj[Math.max(0, i - 1)];
          const cNext = tailCenterProj[Math.min(tailCenterProj.length - 1, i + 1)];
          const dx = cNext[0] - cPrev[0];
          const dy = cNext[1] - cPrev[1];
          const dl = Math.hypot(dx, dy) || 1;
          const nx = -dy / dl;
          const ny = dx / dl;
          const bellW =
            t < 0.35
              ? lerp(4.8, flareW, smoothstep(0.0, 0.35, t))
              : lerp(flareW, 1.4, Math.pow((t - 0.35) / 0.65, 1.25));
          const pxW = bellW * c[3] * frame.scale;
          leftContour.push([c[0] + nx * pxW, c[1] + ny * pxW]);
          rightContour.push([c[0] - nx * pxW, c[1] - ny * pxW]);
        }
        const plumeOutline = leftContour.concat(rightContour.slice().reverse());

        const plumeGrad = ctx.createLinearGradient(tailTop[0], tailTop[1], tailBot[0], tailBot[1]);
        plumeGrad.addColorStop(0.0, rgbaStr(pal.deep, 1.0));
        plumeGrad.addColorStop(0.18, rgbaStr(mixRgb(pal.mid, pal.lit, 0.48), 1.0));
        plumeGrad.addColorStop(0.55, rgbaStr(mixRgb(pal.shd, pal.mid, 0.72), 1.0));
        plumeGrad.addColorStop(1.0, rgbaStr(pal.deep, 0.98));

        if (showRim && paletteKey !== 'paper') {
          ctx.save();
          ctx.shadowColor = rgbaStr(rimRgb, 0.45);
          ctx.shadowBlur = 5;
          ctx.fillStyle = plumeGrad;
          this.traceSmoothClosedPath(ctx, plumeOutline);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = plumeGrad;
          this.traceSmoothClosedPath(ctx, plumeOutline);
          ctx.fill();
        }

        const subClumps = [
          { dx: -4.6, dz: 1.8, wR: 3.6, wM: 6.2, drop: dropTail + 8, col: pal.shd, a: 0.76 },
          { dx: 4.8, dz: 1.5, wR: 3.6, wM: 6.2, drop: dropTail + 6, col: pal.mid, a: 0.78 },
          { dx: -1.8, dz: -3.2, wR: 3.8, wM: 7.4, drop: dropTail - 2, col: mixRgb(pal.mid, pal.lit, 0.42), a: 0.72 },
          { dx: 2.2, dz: -2.8, wR: 3.4, wM: 6.4, drop: dropTail + 3, col: pal.lit, a: 0.56 },
          { dx: 0.0, dz: 3.2, wR: 4.0, wM: 6.8, drop: dropTail + 10, col: pal.deep, a: 0.52 },
        ];
        for (let s = 0; s < subClumps.length; s++) {
          const sc = subClumps[s];
          const spine = [
            tiePos,
            {
              x: sc.dx * 0.55 + swayX * 0.25,
              y: 155 + vol * 1.8 + bounceY * 0.2,
              z: tiePos.z - 12 + sc.dz * 0.5,
            },
            {
              x: sc.dx * (1.05 + vol * 0.2) + swayX * 0.55,
              y: 126 + bounceY * 0.45,
              z: tiePos.z - 21 + sc.dz,
            },
            {
              x: sc.dx * 0.8 + swayX * 0.95,
              y: lerp(126, sc.drop, 0.56) + bounceY * 0.7 + jumpY * 0.6,
              z: tiePos.z - 16 + sc.dz * 0.6,
            },
            {
              x: sc.dx * 0.28 + swayX * 1.35,
              y: sc.drop + bounceY + jumpY,
              z: tiePos.z - 8,
            },
          ].map((p) => P(p.x, p.y, p.z));
          this.drawPainterlyClump(
            ctx,
            spine,
            sc.wR,
            sc.wM,
            0.4,
            mixRgb(pal.deep, sc.col, 0.5),
            sc.col,
            pal.deep,
            tailTop[3] * frame.scale,
            sc.a,
            0.35
          );
        }

        const archSamples: Array<{
          x: number;
          y: number;
          fx: number;
          fy: number;
          sc: number;
          ndl: number;
          ndv: number;
          seed: number;
        }> = [];
        for (let k = 0; k < 9; k++) {
          const u = k / 8;
          const dx = lerp(-8.2, 8.2, u);
          const pA: Pt3 = {
            x: dx * 0.8 + swayX * 0.3,
            y: 152 - Math.abs(dx) * 0.35,
            z: tiePos.z - 14 - (1 - Math.abs(u - 0.5) * 1.6) * 3.5,
          };
          const pB: Pt3 = {
            x: dx + swayX * 0.45,
            y: 138 - Math.abs(dx) * 0.3,
            z: tiePos.z - 19.5 - (1 - Math.abs(u - 0.5) * 1.6) * 3.5,
          };
          const prA = P(pA.x, pA.y, pA.z);
          const prB = P(pB.x, pB.y, pB.z);
          const vx = prB[0] - prA[0];
          const vy = prB[1] - prA[1];
          const vl = Math.hypot(vx, vy) || 1;
          archSamples.push({
            x: lerp(prA[0], prB[0], 0.45),
            y: lerp(prA[1], prB[1], 0.45),
            fx: vx / vl,
            fy: vy / vl,
            sc: prA[3] * frame.scale,
            ndl: 0.48 + lightDir[0] * (u - 0.5) * 0.6,
            ndv: 0.72,
            seed: k * 2.1 + 7.4,
          });
        }
        this.drawArcaneSheenBand(ctx, archSamples, pal.spec, pal.lit, 0.92);

        if (showInk) {
          ctx.strokeStyle = rgbaStr(inkCol, 0.68);
          ctx.lineWidth = clamp(tailTop[3] * frame.scale * 0.95, 0.85, 2.0);
          ctx.lineJoin = 'round';
          this.traceSmoothClosedPath(ctx, plumeOutline);
          ctx.stroke();
        }
        drawFineWisp(
          [
            { x: -1.5, y: tiePos.y - 3, z: tiePos.z - 6 },
            { x: -10.5 + swayX * 0.5, y: 126, z: tiePos.z - 22 },
            { x: -13.0 + swayX * 1.1, y: 78, z: tiePos.z - 16 },
          ],
          pal.mid,
          0.52,
          0.95
        );
        drawFineWisp(
          [
            { x: 1.5, y: tiePos.y - 3, z: tiePos.z - 6 },
            { x: 11.2 + swayX * 0.5, y: 122, z: tiePos.z - 21 },
            { x: 12.6 + swayX * 1.2, y: 70, z: tiePos.z - 15 },
          ],
          pal.lit,
          0.48,
          0.85
        );

        const [trX, trY] = this.dirToWorld(frame, 1, 0, 0);
        const [tuX, tuY] = this.dirToWorld(frame, 0, 0.92, 0.38);
        const rxT = clamp((5.8 + vol * 0.7) * tieProj[3] * frame.scale * (0.65 + 0.35 * Math.hypot(trX, trY)), 4.0, 26);
        const ryT = clamp(3.6 * tieProj[3] * frame.scale * (0.72 + 0.28 * Math.hypot(tuX, tuY)), 3.0, 18);
        const rotT = Math.atan2(
          P(tiePos.x + 6, tiePos.y, tiePos.z)[1] - tieProj[1],
          P(tiePos.x + 6, tiePos.y, tiePos.z)[0] - tieProj[0]
        );

        ctx.save();
        ctx.translate(tieProj[0], tieProj[1]);
        ctx.rotate(rotT);
        ctx.fillStyle = rgbaStr(pal.deep, 0.45);
        ctx.beginPath();
        ctx.ellipse(0, ryT * 0.45, rxT * 1.04, ryT * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();

        const bandG = ctx.createLinearGradient(-rxT * 0.5, -ryT, rxT * 0.5, ryT);
        bandG.addColorStop(0.0, rgbaStr(mixRgb(pal.tie, [255, 232, 228], 0.42), 1));
        bandG.addColorStop(0.45, rgbaStr(pal.tie, 1));
        bandG.addColorStop(1.0, rgbaStr(mixRgb(pal.tie, [18, 6, 12], 0.54), 1));
        ctx.fillStyle = bandG;
        ctx.beginPath();
        ctx.ellipse(0, 0, rxT, ryT, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = rgbaStr(mixRgb(pal.tie, [22, 8, 12], 0.55), 0.52);
        ctx.lineWidth = clamp(tieProj[3] * frame.scale * 0.48, 0.5, 1.2);
        ctx.beginPath();
        ctx.ellipse(0, ryT * 0.08, rxT * 0.78, ryT * 0.42, 0, 0.15, Math.PI - 0.15);
        ctx.stroke();

        if (showInk) {
          ctx.strokeStyle = rgbaStr(inkCol, 0.76);
          ctx.lineWidth = clamp(tieProj[3] * frame.scale * 0.75, 0.75, 1.8);
          ctx.beginPath();
          ctx.ellipse(0, 0, rxT, ryT, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
      return;
    }

    // =========================================================================
    // STYLE 2: 'curto' (Chanel), 'medio', 'longo' — Seamless 360° Painted Cuts
    // =========================================================================
    const dropY = style === 'curto' ? 104 : style === 'medio' ? 54 : 14;
    const outerSpread = style === 'curto' ? 1.8 : style === 'medio' ? 6.2 : 9.2;
    const curlIn = style === 'curto' ? -5.0 : style === 'medio' ? -1.2 : 1.4;
    const thetaStart = 0.88;
    const bangDrop = style === 'curto' ? 106 : style === 'medio' ? 84 : 50;
    const midFrontDrop = style === 'curto' ? 106 : style === 'medio' ? 88 : 60;

    ctx.save();

    // 1. Seamless Skull-Hugging Upper Hair Canopy + Clipped Brushed Crown Strands on FRONT pass
    const straightCanopyClip = drawSeamlessSkullCanopy(false);
    if (pass === 'front') {
      ctx.save();
      if (straightCanopyClip) ctx.clip(straightCanopyClip);
      drawBrushedCrownStrands(false);
      ctx.restore();
    }

    // 2. Angularly Ordered 360° Curtain Mesh (zero sort(mx) sawtooth, zero blocky 290° shoulder step!)
    const nCurtainPts = 37;
    interface CurtainSlice {
      crownPt: [number, number];
      upperPt: [number, number];
      shoulderPt: [number, number];
      midPt: [number, number];
      hemPt: [number, number];
      cz: number;
      edgeTaper: number;
      normTheta: number;
      absT: number;
      spine3: Pt3[];
      wisp3: Pt3[];
      ndv: number;
      ndl: number;
    }
    const curtainSlices: CurtainSlice[] = [];

    for (let i = 0; i < nCurtainPts; i++) {
      const u = i / (nCurtainPts - 1);
      const theta = lerp(thetaStart, Math.PI * 2 - thetaStart, u);
      const normTheta = theta > Math.PI ? theta - Math.PI * 2 : theta;
      const absT = Math.abs(normTheta);
      const sinT = Math.sin(normTheta);
      const cosT = Math.cos(normTheta);
      const backFactor = smoothstep(1.35, 3.0, absT);
      const edgeTaper = smoothstep(1.02, 1.72, absT);

      const pCrown = skullPt(normTheta, lerp(0.14, 0.22, edgeTaper), skullLoft * 0.90);
      const pUpper = skullPt(normTheta, lerp(0.46, 0.44, edgeTaper), skullLoft * lerp(0.92, 1.00, edgeTaper));
      const pShoulder = skullPt(normTheta, lerp(0.78, 0.68, edgeTaper), skullLoft * lerp(0.88, 1.05, edgeTaper));

      const rXZ = Math.hypot(pShoulder.x, pShoulder.z + 5.8) || 1;
      const ux = pShoulder.x / rXZ;
      const uz = (pShoulder.z + 5.8) / rXZ;

      const flare = (outerSpread + vol * 3.4) * edgeTaper;
      const curl = curlIn * edgeTaper;
      const hemArch = (1.0 - backFactor) * (style === 'curto' ? 1.8 : style === 'medio' ? 3.4 : 4.2);
      const softAsym = Math.sin(normTheta * 2.0) * 0.65 * edgeTaper;
      const localDrop = lerp(bangDrop, dropY, smoothstep(thetaStart, 1.50, absT)) + hemArch + softAsym;

      const midWaveX =
        (style === 'longo' ? Math.sin(u * Math.PI * 3.5) * 1.1 : style === 'medio' ? Math.sin(u * Math.PI * 3.0) * 0.6 : 0) *
        edgeTaper;
      const pMidDrape: Pt3 = {
        x: pShoulder.x + ux * (flare * 0.62) + midWaveX + swayX * 0.42 * edgeTaper,
        y: lerp(pShoulder.y, localDrop, 0.52) + bounceY * 0.4 + jumpY * 0.4,
        z: pShoulder.z + uz * (flare * 0.62) - backFactor * (style === 'curto' ? 0.5 : 2.5),
      };
      const pTip: Pt3 = {
        x: pShoulder.x + ux * (flare + curl) + swayX * 0.90 * edgeTaper,
        y: localDrop + bounceY + jumpY,
        z: pShoulder.z + uz * (flare * 0.85 + curl * 0.65) - backFactor * (style === 'curto' ? 1.0 : 4.2),
      };

      // Painterly internal brush clump stays recessed well above hem line (zero ▼▼▼ sawtooth teeth!)
      const clumpRecess = (style === 'curto' ? 8.5 : style === 'medio' ? 13.0 : 16.0) + hash01(i * 4.7) * 5.0;
      const tRecess = clamp(1.0 - clumpRecess / Math.max(20, pShoulder.y - pTip.y), 0.48, 0.84);
      const pClumpEnd: Pt3 = {
        x: lerp(pMidDrape.x, pTip.x, tRecess),
        y: lerp(pMidDrape.y, pTip.y, tRecess),
        z: lerp(pMidDrape.z, pTip.z, tRecess),
      };
      const pWispEnd: Pt3 = {
        x: lerp(pMidDrape.x, pTip.x, 0.90),
        y: lerp(pMidDrape.y, pTip.y, 0.90),
        z: lerp(pMidDrape.z, pTip.z, 0.90),
      };

      const { ndv, ndl, cz } = pointNdv(pShoulder, { x: sinT, y: 0.22, z: cosT });
      const prCrown = P(pCrown.x, pCrown.y, pCrown.z);
      const prUpper = P(pUpper.x, pUpper.y, pUpper.z);
      const prShoulder = P(pShoulder.x, pShoulder.y, pShoulder.z);
      const prMid = P(pMidDrape.x, pMidDrape.y, pMidDrape.z);
      const prTip = P(pTip.x, pTip.y, pTip.z);
      curtainSlices.push({
        crownPt: [prCrown[0], prCrown[1]],
        upperPt: [prUpper[0], prUpper[1]],
        shoulderPt: [prShoulder[0], prShoulder[1]],
        midPt: [prMid[0], prMid[1]],
        hemPt: [prTip[0], prTip[1]],
        cz: (cz + prTip[2]) * 0.5,
        edgeTaper,
        normTheta,
        absT,
        spine3: [pUpper, pShoulder, pMidDrape, pClumpEnd],
        wisp3: [pUpper, pShoulder, pMidDrape, pWispEnd],
        ndv,
        ndl,
      });
    }

    const curtainWantPass: 'back' | 'front' = viewFrontDot > 0.04 ? 'back' : 'front';

    if (pass === curtainWantPass) {
      if (viewFrontDot > 0.04) {
        // Front / 3/4 / Side / 290°: draw far-to-near angular quad strips so grazing folds layer seamlessly
        // without sort(mx) interleaving or zigzag teeth!
        const strips: Array<{ i: number; cz: number }> = [];
        for (let i = 0; i < curtainSlices.length - 1; i++) {
          strips.push({
            i,
            cz: (curtainSlices[i].cz + curtainSlices[i + 1].cz) * 0.5,
          });
        }
        strips.sort((a, b) => b.cz - a.cz);

        for (let k = 0; k < strips.length; k++) {
          const sA = curtainSlices[strips[k].i];
          const sB = curtainSlices[strips[k].i + 1];
          const litW = clamp((sA.ndl + sB.ndl) * 0.25 + 0.52, 0, 1);

          const topX = (sA.crownPt[0] + sB.crownPt[0]) * 0.5;
          const topY = (sA.crownPt[1] + sB.crownPt[1]) * 0.5;
          const botX = (sA.hemPt[0] + sB.hemPt[0]) * 0.5;
          const botY = (sA.hemPt[1] + sB.hemPt[1]) * 0.5;

          const sGrad = ctx.createLinearGradient(topX, topY, botX, botY);
          sGrad.addColorStop(0.0, rgbaStr(mixRgb(pal.shd, pal.mid, 0.35 + litW * 0.35), 1.0));
          sGrad.addColorStop(0.35, rgbaStr(mixRgb(pal.shd, pal.mid, 0.25 + litW * 0.45), 1.0));
          sGrad.addColorStop(0.72, rgbaStr(mixRgb(pal.deep, pal.shd, 0.50 + litW * 0.35), 1.0));
          sGrad.addColorStop(1.0, rgbaStr(pal.deep, 0.99));

          ctx.fillStyle = sGrad;
          ctx.strokeStyle = sGrad;
          ctx.lineWidth = 1.05;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(sA.crownPt[0], sA.crownPt[1]);
          ctx.lineTo(sA.upperPt[0], sA.upperPt[1]);
          ctx.lineTo(sA.shoulderPt[0], sA.shoulderPt[1]);
          ctx.lineTo(sA.midPt[0], sA.midPt[1]);
          ctx.lineTo(sA.hemPt[0], sA.hemPt[1]);
          ctx.lineTo(sB.hemPt[0], sB.hemPt[1]);
          ctx.lineTo(sB.midPt[0], sB.midPt[1]);
          ctx.lineTo(sB.shoulderPt[0], sB.shoulderPt[1]);
          ctx.lineTo(sB.upperPt[0], sB.upperPt[1]);
          ctx.lineTo(sB.crownPt[0], sB.crownPt[1]);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Bottom hem ink along visible tapered curtain perimeter (near strips paint over far overlaps!)
          const hemEdgeAlpha = Math.min(sA.edgeTaper, sB.edgeTaper);
          if (showInk && hemEdgeAlpha > 0.28) {
            ctx.strokeStyle = rgbaStr(inkCol, 0.62 * smoothstep(0.28, 0.72, hemEdgeAlpha));
            ctx.lineWidth = clamp(hcSc * frame.scale * 0.92, 0.85, 1.9);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(sA.hemPt[0], sA.hemPt[1]);
            ctx.lineTo(sB.hemPt[0], sB.hemPt[1]);
            ctx.stroke();
          }
        }
      } else {
        // Back & Back-3/4 views: draw one contiguous theta-ordered sheet fading invisibly into crown dome
        const visSlices = curtainSlices.filter((s) => s.ndv >= -0.22);
        if (visSlices.length >= 4) {
          const crownOutline = visSlices.map((s) => s.crownPt);
          const hemOutline = visSlices.map((s) => s.hemPt);
          const midIdx = Math.floor(visSlices.length / 2);
          const topC = crownOutline[midIdx];
          const botC = hemOutline[midIdx];
          const outlinePts = crownOutline.concat(hemOutline.slice().reverse());

          const grad = ctx.createLinearGradient(topC[0], topC[1], botC[0], botC[1]);
          grad.addColorStop(0.0, rgbaStr(mixRgb(pal.mid, pal.lit, 0.25), 0.0));
          grad.addColorStop(0.24, rgbaStr(mixRgb(pal.shd, pal.mid, 0.72), 1.0));
          grad.addColorStop(0.68, rgbaStr(mixRgb(pal.deep, pal.shd, 0.75), 1.0));
          grad.addColorStop(1.0, rgbaStr(pal.deep, 0.99));

          ctx.fillStyle = grad;
          this.traceSmoothClosedPath(ctx, outlinePts);
          ctx.fill();

          if (showInk && hemOutline.length >= 4) {
            ctx.save();
            ctx.strokeStyle = rgbaStr(inkCol, 0.58);
            ctx.lineWidth = clamp(hcSc * frame.scale * 0.92, 0.85, 1.9);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(hemOutline[0][0], hemOutline[0][1]);
            for (let i = 1; i < hemOutline.length - 1; i++) {
              ctx.quadraticCurveTo(
                hemOutline[i][0],
                hemOutline[i][1],
                (hemOutline[i][0] + hemOutline[i + 1][0]) * 0.5,
                (hemOutline[i][1] + hemOutline[i + 1][1]) * 0.5
              );
            }
            ctx.lineTo(hemOutline[hemOutline.length - 1][0], hemOutline[hemOutline.length - 1][1]);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // Painterly depth-ordered internal lock clumps (recessed above hem, zero ▼▼▼ sawtooth!)
      const orderedCurtain = curtainSlices
        .filter((s) => s.edgeTaper > 0.25 && s.ndv > -0.25)
        .sort((a, b) => b.cz - a.cz);
      for (let i = 0; i < orderedCurtain.length; i++) {
        const sl = orderedCurtain[i];
        const litW = clamp(sl.ndl * 0.48 + 0.52, 0, 1);
        const proj = sl.spine3.map((p) => P(p.x, p.y, p.z));
        const colTop = mixRgb(pal.shd, pal.mid, 0.38 + litW * 0.48);
        const colMid = mixRgb(pal.deep, pal.mid, 0.24 + litW * 0.54);
        const colBot = mixRgb(pal.deep, pal.shd, litW * 0.35);
        const wRand = 0.82 + hash01(i * 7.3) * 0.45;
        this.drawPainterlyClump(
          ctx,
          proj,
          3.8 * wRand,
          (6.6 + vol * 1.4) * wRand,
          1.4,
          colTop,
          colMid,
          colBot,
          proj[0][3] * frame.scale,
          i % 2 === 0 ? 0.48 : 0.38,
          0.08
        );
        if (i % 2 === 0) {
          drawFineWisp(sl.wisp3, litW > 0.62 ? pal.lit : pal.deep, litW > 0.62 ? 0.26 : 0.30, 0.85);
        }
      }
    }

    // 4. Sweeping Parted Forehead Curtain Bangs & Cohesive Side Sweeps (no detached floating ear-muff pads!)
    const partX = 2.6;

    const paintCohesiveSideSweep = (
      outerContour3: Pt3[],
      inkIndices: [number, number],
      innerSpine3: Pt3[],
      litBias: number,
      clumpW: number
    ) => {
      const { ndl, ndv } = pointNdv(innerSpine3[1]);
      if (ndv < -0.14) return;
      const wantSweepPass: 'back' | 'front' = ndv >= 0.02 ? 'front' : 'back';
      if (pass !== wantSweepPass) return;

      const cPts = outerContour3.map((p) => {
        const pr = P(p.x, p.y, p.z);
        return [pr[0], pr[1]] as [number, number];
      });
      const spProj = innerSpine3.map((p) => P(p.x, p.y, p.z));
      const pRoot = spProj[0];
      const pEnd = spProj[spProj.length - 1];

      const litAmt = clamp(ndl * 0.46 + 0.54 + litBias, 0, 1);
      const colTop = mixRgb(pal.mid, pal.lit, litAmt * 0.78);
      const colMid = mixRgb(pal.shd, pal.mid, 0.42 + litAmt * 0.58);
      const colBot = mixRgb(pal.deep, pal.shd, litAmt * 0.52);

      const grad = ctx.createLinearGradient(pRoot[0], pRoot[1], pEnd[0], pEnd[1]);
      grad.addColorStop(0.0, rgbaStr(colMid, 0.0));
      grad.addColorStop(0.14, rgbaStr(colTop, 0.96));
      grad.addColorStop(0.54, rgbaStr(colMid, 0.99));
      grad.addColorStop(1.0, rgbaStr(colBot, 0.97));

      ctx.fillStyle = grad;
      this.traceSmoothClosedPath(ctx, cPts);
      ctx.fill();

      this.drawPainterlyClump(
        ctx,
        spProj,
        clumpW * 0.46,
        clumpW * 0.84,
        0.55,
        mixRgb(colTop, pal.lit, 0.24),
        colMid,
        pal.deep,
        pRoot[3] * frame.scale,
        0.54,
        0.04
      );
      drawFineWisp(innerSpine3, pal.deep, 0.28, 0.78);

      if (showInk) {
        const [i0, i1] = inkIndices;
        if (i1 > i0 + 1) {
          ctx.save();
          ctx.strokeStyle = rgbaStr(inkCol, 0.54);
          ctx.lineWidth = clamp(pRoot[3] * frame.scale * 0.82, 0.75, 1.8);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(cPts[i0][0], cPts[i0][1]);
          for (let k = i0 + 1; k < i1; k++) {
            ctx.quadraticCurveTo(
              cPts[k][0],
              cPts[k][1],
              (cPts[k][0] + cPts[k + 1][0]) * 0.5,
              (cPts[k][1] + cPts[k + 1][1]) * 0.5
            );
          }
          ctx.lineTo(cPts[i1][0], cPts[i1][1]);
          ctx.stroke();
          ctx.restore();
        }
      }
    };

    // Left sweep (blends smoothly from center part across temple & blends seamlessly into side curtain!)
    paintCohesiveSideSweep(
      [
        { x: partX + 0.4, y: 175.8 + vol * 0.6, z: 2.5 },
        { x: -14.5 - vol * 0.6, y: 166.8 + vol * 0.5, z: 4.5 },
        { x: -26.2 - vol * 1.1, y: 148.5, z: 2.0 },
        { x: -28.4 - vol * 1.6, y: 130.0, z: 4.5 },
        { x: -26.8 - vol * 1.8 + swayX * 0.45, y: midFrontDrop + 6 + bounceY * 0.4, z: 5.5 },
        { x: -22.2 - vol * 1.0 + swayX * 0.65, y: bangDrop + bounceY * 0.5, z: 7.5 },
        { x: -24.0 - vol * 1.0 + swayX * 0.35, y: 122 + bounceY * 0.25, z: 9.0 },
        { x: -23.8 - vol * 0.7, y: 141.5, z: 17.5 },
        { x: -13.0, y: 153.2, z: 32.0 },
        { x: -1.6, y: 162.8, z: 29.8 },
        { x: partX - 0.4, y: 172.8, z: 16.5 },
      ],
      [4, 10],
      [
        { x: partX, y: 175.2 + vol * 0.5, z: 7.5 },
        { x: -11.5, y: 163.5, z: 24.0 },
        { x: -24.2 - vol * 1.0, y: 145.0, z: 18.0 },
        { x: -26.2 - vol * 1.4 + swayX * 0.3, y: 124.0, z: 9.5 },
        { x: -22.2 - vol * 1.0 + swayX * 0.6, y: bangDrop + 2 + bounceY * 0.45, z: 7.5 },
      ],
      0.04,
      5.0
    );

    // Right sweep (blends smoothly from center part across temple & blends seamlessly into side curtain!)
    paintCohesiveSideSweep(
      [
        { x: partX - 0.4, y: 175.8 + vol * 0.6, z: 2.5 },
        { x: partX + 0.5, y: 172.8, z: 16.5 },
        { x: 10.5, y: 162.5, z: 28.8 },
        { x: 20.5, y: 152.5, z: 26.5 },
        { x: 24.6 + vol * 0.7, y: 141.5, z: 16.5 },
        { x: 24.4 + vol * 1.0 + swayX * 0.35, y: 122 + bounceY * 0.25, z: 8.8 },
        { x: 22.2 + vol * 1.0 + swayX * 0.65, y: bangDrop + bounceY * 0.5, z: 7.5 },
        { x: 27.0 + vol * 1.8 + swayX * 0.45, y: midFrontDrop + 6 + bounceY * 0.4, z: 5.5 },
        { x: 28.4 + vol * 1.6, y: 130.0, z: 4.5 },
        { x: 26.2 + vol * 1.1, y: 148.5, z: 2.0 },
        { x: 15.0 + vol * 0.6, y: 166.8 + vol * 0.5, z: 4.5 },
      ],
      [1, 7],
      [
        { x: partX + 0.4, y: 175.2 + vol * 0.5, z: 7.5 },
        { x: 14.5, y: 163.5, z: 24.2 },
        { x: 24.8 + vol * 1.0, y: 145.0, z: 18.8 },
        { x: 26.4 + vol * 1.4 + swayX * 0.3, y: 124.0, z: 9.2 },
        { x: 22.2 + vol * 1.0 + swayX * 0.6, y: bangDrop + 2 + bounceY * 0.45, z: 7.5 },
      ],
      0.06,
      5.0
    );

    if (pass === 'front') {
      // Soft delicate central forehead parting wisp (compact & feathery, zero awkward top-view hook)
      const { ndv: cwNdv, ndl: cwNdl } = pointNdv({ x: 0, y: 162, z: 30 });
      if (cwNdv > 0.14) {
        const centerWispSpine = [
          { x: partX, y: 173.5 + vol * 0.5, z: 15.0 },
          { x: 1.0, y: 164.0, z: 28.5 },
          { x: -1.8, y: 156.5, z: 32.8 },
          { x: -5.2, y: 151.5, z: 31.8 },
        ].map((p) => P(p.x, p.y, p.z));
        const cTop = mixRgb(pal.mid, pal.lit, clamp(cwNdl * 0.4 + 0.52, 0, 1));
        this.drawPainterlyClump(
          ctx,
          centerWispSpine,
          2.2,
          3.2,
          0.3,
          cTop,
          pal.mid,
          pal.shd,
          hcSc * frame.scale,
          0.74,
          0.08
        );
      }

      // Curved Circumferential Arcane Gloss Halo clipped cleanly inside canopy (NO protruding sticks!)
      ctx.save();
      if (straightCanopyClip) ctx.clip(straightCanopyClip);
      drawCircumferentialCrownHalo(0.28, 0.72, 32);
      drawCircumferentialCrownHalo(0.36, 0.90, 32);
      ctx.restore();

      // Secondary softer horizontal gloss band on mid-back/side curtain (anchored strictly to curtainSlices!)
      if (style !== 'curto' && pass === curtainWantPass) {
        const midSheen: Array<{
          x: number;
          y: number;
          fx: number;
          fy: number;
          sc: number;
          ndl: number;
          ndv: number;
          seed: number;
        }> = [];
        for (let i = 1; i < curtainSlices.length - 1; i++) {
          const sl = curtainSlices[i];
          if (sl.absT < 1.55 || sl.ndv < 0.16) continue;
          const prev = curtainSlices[i - 1];
          const next = curtainSlices[i + 1];
          const dx = next.midPt[0] - prev.midPt[0];
          const dy = next.midPt[1] - prev.midPt[1];
          const dl = Math.hypot(dx, dy) || 1;
          midSheen.push({
            x: sl.midPt[0],
            y: sl.midPt[1],
            fx: dx / dl,
            fy: dy / dl,
            sc: hcSc * frame.scale,
            ndl: sl.ndl,
            ndv: sl.ndv,
            seed: i * 2.7 + 4.1,
          });
        }
        this.drawArcaneSheenBand(ctx, midSheen, pal.spec, pal.lit, 0.56);
      }

      // Subtle Dark Parting Crease + Delicate Calligraphic Flyaway Wisps (front/top view only!)
      if (viewFrontDot > -0.15) {
        const pPartFront = skullPt(0.08, 0.24, skullLoft * 0.95);
        const pPartBack = skullPt(Math.PI, 0.18, skullLoft * 0.95);
        const ppf = P(pPartFront.x, pPartFront.y, pPartFront.z);
        const ppb = P(pPartBack.x, pPartBack.y, pPartBack.z);
        ctx.strokeStyle = rgbaStr(pal.deep, 0.44);
        ctx.lineWidth = clamp(crownProj[3] * frame.scale * 0.82, 0.75, 1.6);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ppf[0], ppf[1]);
        ctx.quadraticCurveTo(crownProj[0], crownProj[1], ppb[0], ppb[1]);
        ctx.stroke();

        for (const sgn of [-1, 1] as const) {
          drawFineWisp(
            [
              { x: sgn * 24.5, y: 146, z: 16.5 },
              { x: sgn * (28.0 + vol * 1.4) + swayX * 0.4, y: 125, z: 10.5 },
              { x: sgn * (21.5 + vol * 1.0) + swayX * 0.8, y: bangDrop + 2, z: 7.0 },
            ],
            pal.mid,
            0.52,
            0.85
          );
        }
      }
    }

    ctx.restore();
  }

  /**
   * Renders the BACK layer of the pure 2D painted hair (drawn BEHIND the 3D sculpted head, ears & neck).
   */
  public renderBack(ctx: CanvasRenderingContext2D, params: Hair2DRenderParams) {
    if (!params.hairState.enabled || params.vw < 8 || params.vh < 8) return;
    this.updateMotionSpring(params.headYawDeg);

    ctx.save();
    ctx.beginPath();
    ctx.rect(params.vx, params.vy, params.vw, params.vh);
    ctx.clip();
    ctx.translate(params.vx, params.vy);

    if (params.hairState.style !== 'afro') {
      this.renderStraightStyle(ctx, params, 'back');
      ctx.restore();
      return;
    }

    const { curls } = this.projectAfroCurls(params);
    const stamps = this.getAfroStamps(params.hairState.color, params.paletteKey);

    // Pass 1: Soft volumetric base cloud + velvety spray-mist puff under all rear curls
    for (let i = 0; i < curls.length; i++) {
      const c = curls[i];
      if (!c.isBack && c.ndv > 0.36) continue;
      this.stampCurl(ctx, stamps.baseCloud, c.sx, c.sy, c.pxRad * 1.24, c.node.roll, 0.94);
      this.stampCurl(ctx, stamps.sprayCloud, c.sx, c.sy, c.pxRad * 1.38, c.node.roll + 0.4, 0.65);
    }

    // Pass 2: Cool studio rim spray halo behind outer backlit perimeter curls (matching reference sheet!)
    if (params.showRim && params.paletteKey !== 'paper') {
      for (let i = 0; i < curls.length; i++) {
        const c = curls[i];
        if (!c.isBack) continue;
        if (c.ndv < 0.22 && c.node.phi < 0.88) {
          const rimStrength = smoothstep(0.35, -0.45, c.ndl) * 0.72 + 0.25;
          this.stampCurl(ctx, stamps.rimCyan, c.sx, c.sy, c.pxRad * 1.18, c.node.roll, rimStrength * 0.85);
        }
      }
    }

    // Pass 3: Back-hemisphere layered cake-piping circular curls (sorted far-to-near)
    for (let i = 0; i < curls.length; i++) {
      const c = curls[i];
      if (!c.isBack) continue;
      const litVal = clamp(c.ndl * 0.5 + 0.52 + c.node.shadeJitter, 0, 1);
      const stamp =
        litVal < 0.38
          ? stamps.shadowCoil
          : litVal < 0.70
          ? c.node.variant === 0
            ? stamps.midCoilA
            : stamps.midCoilB
          : stamps.litCoil;
      this.stampCurl(ctx, stamp, c.sx, c.sy, c.pxRad * 1.04, c.node.roll, 0.96);

      // Hand-drawn artist pencil curly loops dancing around outer silhouette
      if (params.showInk && c.ndv < 0.18) {
        this.stampCurl(ctx, stamps.pencilLoop, c.sx, c.sy, c.pxRad * 1.12, c.node.roll + 0.7, 0.78);
      }
    }

    ctx.restore();
  }

  /**
   * Renders the FRONT layer of the pure 2D painted hair (drawn ON TOP of the 3D sculpted head & face):
   * seamless scalp under-spray + root shadow melt + baby-hair curls + layered crown/temple
   * cake-piping curls + cyan rim highlights!
   */
  public renderFront(ctx: CanvasRenderingContext2D, params: Hair2DRenderParams) {
    if (!params.hairState.enabled || params.vw < 8 || params.vh < 8) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(params.vx, params.vy, params.vw, params.vh);
    ctx.clip();
    ctx.translate(params.vx, params.vy);

    if (params.hairState.style !== 'afro') {
      this.renderStraightStyle(ctx, params, 'front');
      ctx.restore();
      return;
    }

    const { frame, cam, curls, lightDir } = this.projectAfroCurls(params);
    const stamps = this.getAfroStamps(params.hairState.color, params.paletteKey);

    // 1. Shaded Gouache Scalp Under-Spray so bare skull gaps NEVER show through between curls!
    this.drawAfroScalpUnderSpray(ctx, frame, cam, params.hairState.color, lightDir);

    // 2. Seamless Root-to-Skin Melt + Fine Hand-Drawn Pencil Baby-Hairs right on forehead/temples/sideburns!
    this.drawAfroRootMeltAndBabyHairs(ctx, frame, cam, params.hairState.color);

    // 3. Soft dark inner cloud + velvety airbrush spray foundation under front crown curls for lush volume
    for (let i = 0; i < curls.length; i++) {
      const c = curls[i];
      if (c.isBack) continue;
      if (!c.node.isRootRing) {
        this.stampCurl(ctx, stamps.baseCloud, c.sx, c.sy, c.pxRad * 1.18, c.node.roll, 0.90);
      }
      this.stampCurl(ctx, stamps.sprayCloud, c.sx, c.sy, c.pxRad * 1.42, c.node.roll + 0.3, c.node.isRootRing ? 0.55 : 0.78);
    }

    // 4. Layered Cake-Piping / Spray / Pencil Coils across front crown, temples & hairline!
    for (let i = 0; i < curls.length; i++) {
      const c = curls[i];
      if (c.isBack) continue;

      const rootDarken = c.node.isRootRing ? -0.22 : 0.0;
      const litVal = clamp(c.ndl * 0.54 + 0.50 + c.node.shadeJitter + rootDarken, 0, 1);

      const stamp =
        litVal < 0.34
          ? stamps.shadowCoil
          : litVal < 0.68
          ? c.node.variant === 0
            ? stamps.midCoilA
            : stamps.midCoilB
          : stamps.litCoil;

      this.stampCurl(ctx, stamp, c.sx, c.sy, c.pxRad * 1.02, c.node.roll, c.node.isRootRing ? 0.90 : 0.97);

      // Delicate hand-drawn pencil/ink curl loops on outer silhouette & upper crown curls
      if (params.showInk && (c.ndv < 0.56 || c.node.phi < 0.32)) {
        const inkA = c.ndv < 0.42 ? 0.72 : 0.36;
        this.stampCurl(ctx, stamps.pencilLoop, c.sx, c.sy, c.pxRad * 1.06, c.node.roll + 1.2, inkA);
      }

      // Cool studio cyan rim catchlight on outer silhouette curls!
      if (params.showRim && params.paletteKey !== 'paper' && c.ndv < 0.48 && !c.node.isRootRing) {
        const rimW = smoothstep(0.48, 0.08, c.ndv) * (0.35 + 0.65 * smoothstep(0.35, -0.35, c.ndl));
        if (rimW > 0.08) {
          this.stampCurl(ctx, stamps.rimCyan, c.sx, c.sy, c.pxRad * 1.12, c.node.roll, rimW * 0.78);
        }
      }
    }

    ctx.restore();
  }
}

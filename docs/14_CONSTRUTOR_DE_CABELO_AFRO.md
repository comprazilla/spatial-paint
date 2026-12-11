# 14 — CONSTRUTOR DE CABELO: Processo e Código do Cabelo Afro (`StudioHair2D` + `ScalpShell`)

## 1. Pipeline Completo do Cabelo Afro

O cabelo Afro ativo no estúdio não usa malha 3D de tubos ou esferas; ele é construído por um **pipeline híbrido em 3 camadas (Canvas 2D Fundo + Touca Conformal WebGL + Canvas 2D Frente)** sincronizado à deformação viva do crânio 3D:

```text
[1] Definição de Linha de Implante Compartilhada (`src/engine/scalpLayer.ts` + `src/engine/hair2d.ts`)
      • `evalHairlineMaxPolar(absT)` + `evalScalpHairlineSignedDist(rx, ry, rz)`
      • Define testa arqueada, têmporas, costeletas (`sideburnDip`), arco acima/atrás da orelha (`earArch` + pocket guard)
        para manter a orelha 100% descoberta e nuca afilada (`y ~ 114`).
        │
        ▼
[2] Touca / Pele de Peruca Colada no Crânio (`ScalpShell` em `src/engine/scalpLayer.ts`)
      • Recorta os próprios triângulos da cabeça (`Sutherland–Hodgman`, `CLIP_MARGIN = -1.6`).
      • Liga cada vértice por coordenadas baricêntricas (`_triA/B/C`, `_wA/B/C`) aos triângulos vivos da cabeça,
        deslocando `+0.12u .. +0.36u` ao longo das normais vivas (`updateScalpPose`).
      • Borda em degradê suave (`vAlpha`) e profundidade raiz->coroa (`vTone`), renderizada no WebGL via `scalpMat`
        para impedir qualquer buraco cinza entre os cachos ao girar em 360°.
        │
        ▼
[3] Ancoragem Rígida em 5 Vértices do Crânio (`ensureSkullAnchors` & `computeHeadFrame`)
      • Localiza 5 vértices rígidos longe de mandíbula/olhos/boca: Topo, Têmpora Esq, Têmpora Dir, Testa Alta e Nuca.
      • Constrói base ortonormal viva `(cx, cy, cz, R, U, F, scale)` em `buildCraniumBasis` -> acompanha
        `headYaw`, respiração, `walk`, `jump`, `sit`, `lie` e morph `head` em 360° sem descolar.
        │
        ▼
[4] Distribuição de Cachos 4C em Espiral Áurea + 3 Anéis (`ensureAfroNodes`)
      • Ângulo áureo (`2.39996323 rad`) sobre `evalRefSkullPoint(theta, phi)`:
        1) `nInner = 128`: massa densa interna/média.
        2) `nOuter = 96`: nós externos de silhueta em nuvem orgânica (bico de confeiteiro / cake-piping).
        3) `nHairline = 34`: micro-cachos de raiz + `HairlineAnchor[]` abraçando testa, têmporas, costeletas e nuca.
      • Volume parametrizado (`0%` rente `+3.2u`, `45%` referência `+11u`, `100%` cheio `+19.5u`).
        │
        ▼
[5] Cache de 7 Carimbos Artísticos Offscreen 96×96 px (`getAfroStamps`)
      • Pré-pinta por `(colorId, paletteKey)`: `baseCloud`, `sprayCloud`, `shadowCoil`, `midCoilA`, `midCoilB`,
        `litCoil` (5 espirais internas com olho escuro 4C + crescente de brilho + 14 pontos spray),
        `pencilLoop` (traços em C/O a lápis/nanquim) e `rimCyan` (halo de contra-luz).
        │
        ▼
[6] Projeção, Separação Back/Front & Composição em 3 Camadas (`App.tsx` + `hair2d.ts`)
      • `projectAfroCurls`: projeta alinhado ao FOV 31° do WebGL, ordena por `cz` (Painter's sort) e divide por `ndv` / `relDepth` / `behindEarPocket`.
      • Camada 1 (`#hairBackCanvas` atrás do WebGL): `hair2d.renderBack` — `baseCloud` + `sprayCloud`, halo `rimCyan`, cachos traseiros e `pencilLoop`.
      • Camada 2 (WebGL `StudioRenderer3D`): cabeça 3D + `ScalpShell` (`scalpMat`).
      • Camada 3 (`#overlay2dCanvas` na frente do WebGL): traço facial + `hair2d.renderFront` — `drawAfroScalpUnderSpray`,
        `drawAfroRootMeltAndBabyHairs` (degradê de raiz + baby hairs em curvas quadráticas), nuvem frontal, cachos frontais,
        `pencilLoop` e `rimCyan`.
      • Movimento: zero vento em `idle`/`sit`/`lie`; responde apenas a `walk`, `jump`/`jumpingJack` e inércia `lagYaw`.
```

---

## 2. Código Exato

### `src/engine/hair2d.ts` — Núcleo, Ancoragem, Carimbos e Pipeline Afro (linhas 1–1344)

```ts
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

export interface ScannedHairPaletteV2 {
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  spec: [number, number, number];
  ink: [number, number, number];
}

export interface ScannedHairOverlayV2 {
  backCanvas: HTMLCanvasElement;
  frontCanvas: HTMLCanvasElement;
  worldScale: number;
  worldCenterY: number;
  sampledPalette?: ScannedHairPaletteV2;
  hairLandmarks?: Array<{ id: string; u: number; v: number }>;
}

let globalScannedHairOverlayV2: ScannedHairOverlayV2 | null = null;

export function setGlobalScannedHairOverlayV2(overlay: ScannedHairOverlayV2 | null): void {
  globalScannedHairOverlayV2 = overlay;
}

export function getGlobalScannedHairOverlayV2(): ScannedHairOverlayV2 | null {
  return globalScannedHairOverlayV2;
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
  scannedHair?: ScannedHairOverlayV2 | null;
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
  private scannedTintCache = new WeakMap<HTMLCanvasElement, Map<HairColorId, HTMLCanvasElement>>();
  private prevHeadYaw = 0;
  private lagYaw = 0;
  private lagVel = 0;
  private skullFit = {
    cy: 143.6,
    cz: -5.8,
    rx: 28.4,
    ry: 37.2,
    rzFront: 34.4,
    rzBack: 37.2,
    chinY: 102.5,
    foreheadZ: 25.0,
    isRemesh2K: false,
  };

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

    // Measure real head cranium bounds so Chanel 2K hugs either 2K remesh or standard head seamlessly
    let maxCrownY = -1e9;
    let minBackZ = 1e9;
    let maxFrontZ = -1e9;
    let maxSideX = 0;
    let minChinY = 1e9;
    for (let i = 0; i < shell.verts.length; i++) {
      const rx0 = shell.restX[i];
      const ry0 = shell.restY[i];
      const rz0 = shell.restZ[i];
      if (ry0 < 92) continue;
      if (Math.abs(rx0) < 9 && rz0 < 16 && ry0 > maxCrownY) maxCrownY = ry0;
      if (Math.abs(rx0) < 12 && ry0 > 130 && ry0 < 166 && rz0 < minBackZ) minBackZ = rz0;
      if (Math.abs(rx0) < 7 && ry0 > 148 && ry0 < 166 && rz0 > maxFrontZ) maxFrontZ = rz0;
      if (ry0 > 142 && ry0 < 160 && rz0 > -18 && rz0 < 12) {
        const ax = Math.abs(rx0);
        if (ax > maxSideX) maxSideX = ax;
      }
      if (Math.abs(rx0) < 4 && rz0 > 12 && ry0 > 92 && ry0 < 116 && ry0 < minChinY) {
        minChinY = ry0;
      }
    }

    const validCrown = maxCrownY > 155 && maxCrownY < 200 ? maxCrownY : 178.0;
    const validBackZ = minBackZ < -18 && minBackZ > -65 ? minBackZ : -40.0;
    const validFrontZ = maxFrontZ > 12 && maxFrontZ < 42 ? maxFrontZ : 24.5;
    const validSideX = maxSideX > 18 && maxSideX < 38 ? maxSideX : 27.6;
    const validChinY = minChinY < 115 && minChinY > 92 ? minChinY : 102.5;
    const isRemesh2K = validCrown < 174.5;

    if (isRemesh2K) {
      const cy = lerp(135.8, 143.6, clamp((validCrown - 168.5) / 10.5, 0, 1));
      const ry = Math.max(28.5, validCrown - cy + 1.35);
      const cz = clamp((validFrontZ + validBackZ) * 0.5, -9.5, -3.5);
      this.skullFit = {
        cy,
        cz,
        rx: clamp(validSideX + 0.65, 25.4, 29.0),
        ry,
        rzFront: Math.max(26.5, validFrontZ - cz + 3.2),
        rzBack: Math.max(27.5, cz - validBackZ + 0.75),
        chinY: validChinY,
        foreheadZ: validFrontZ,
        isRemesh2K: true,
      };
    } else {
      this.skullFit = {
        cy: 143.6,
        cz: -5.8,
        rx: 28.4,
        ry: 37.2,
        rzFront: 34.4,
        rzBack: 37.2,
        chinY: validChinY,
        foreheadZ: validFrontZ,
        isRemesh2K: false,
      };
    }

    // 5 rigid cranial vertices far from jaw/lips/eyelids/brows (magnetic skull lock!)
    const topIdx = findNearest(0, validCrown, -4);
    const leftIdx = findNearest(validSideX * 0.94, validCrown - 22, -6);
    const rightIdx = findNearest(-validSideX * 0.94, validCrown - 22, -6);
    const frontIdx = findNearest(0, validCrown - 16, validFrontZ);
    const backIdx = findNearest(0, validCrown - 24, validBackZ);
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

```

### `src/engine/hair2d.ts` — `renderBack` e `renderFront` (linhas 4200–4376)

```ts
  /**
   * Renders the BACK layer of the pure 2D painted hair (drawn BEHIND the 3D sculpted head, ears & neck).
   */
  public renderBack(ctx: CanvasRenderingContext2D, params: Hair2DRenderParams) {
    if (!params.hairState.enabled || params.vw < 8 || params.vh < 8) return;
    this.updateMotionSpring(params.headYawDeg);

    if (params.hairState.style === 'chanel2k') {
      const activeScanned = params.scannedHair ?? globalScannedHairOverlayV2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(params.vx, params.vy, params.vw, params.vh);
      ctx.clip();
      ctx.translate(params.vx, params.vy);
      this.renderChanel2KStyle(ctx, params, 'back', activeScanned);
      ctx.restore();
      return;
    }

    if (params.hairState.style !== 'afro') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(params.vx, params.vy, params.vw, params.vh);
      ctx.clip();
      ctx.translate(params.vx, params.vy);
      this.renderStraightStyle(ctx, params, 'back');
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(params.vx, params.vy, params.vw, params.vh);
    ctx.clip();
    ctx.translate(params.vx, params.vy);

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

    if (params.hairState.style === 'chanel2k') {
      const activeScanned = params.scannedHair ?? globalScannedHairOverlayV2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(params.vx, params.vy, params.vw, params.vh);
      ctx.clip();
      ctx.translate(params.vx, params.vy);
      this.renderChanel2KStyle(ctx, params, 'front', activeScanned);
      ctx.restore();
      return;
    }

    if (params.hairState.style !== 'afro') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(params.vx, params.vy, params.vw, params.vh);
      ctx.clip();
      ctx.translate(params.vx, params.vy);
      this.renderStraightStyle(ctx, params, 'front');
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(params.vx, params.vy, params.vw, params.vh);
    ctx.clip();
    ctx.translate(params.vx, params.vy);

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

```

### `src/engine/scalpLayer.ts` — Touca Conformal no Crânio (`ScalpShell`, completo linhas 1–425)

```ts
import { clamp, lerp, smoothstep } from './deform';
import type { FacePoly, HairLayerState, MeshShell, Vertex3D } from './types';

export interface ScalpShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  vNorms: Float32Array;
  fNorms: Float32Array;
  fCenters: Float32Array;
  /** Feathered root-to-scalp coverage alpha (0 = feathered skin melt at hairline, 1 = full scalp) */
  vAlpha: Float32Array;
  /** Subtle crown-to-hairline tonal weight (0 = deep root edge, 1 = mid/crown) */
  vTone: Float32Array;
  /** Projected 2D screen coordinates for StudioRenderer2D */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  topologyVersion: number;

  // Barycentric binding to parent bodyShell (zero raycasting, follows head morphs & actions!)
  _parentShell: MeshShell | null;
  _triA: Int32Array;
  _triB: Int32Array;
  _triC: Int32Array;
  _wA: Float32Array;
  _wB: Float32Array;
  _wC: Float32Array;
  _restX: Float32Array;
  _restY: Float32Array;
  _restZ: Float32Array;
}

interface ClipScalpVert {
  a: number;
  b: number;
  c: number;
  wa: number;
  wb: number;
  wc: number;
  rx: number;
  ry: number;
  rz: number;
}

/**
 * Anatomical hairline polar angle (from crown +Y axis) as a function of azimuth |theta|.
 * Shared 1:1 between the conformal 3D Scalp Cap and the 2D painted hair roots.
 */
export function evalHairlineMaxPolar(absT: number): number {
  const frontMask = smoothstep(0.98, 0.18, absT);
  const widowDip = Math.exp(-Math.pow(absT / 0.30, 2)) * 0.005;
  const cornerArch = Math.exp(-Math.pow((absT - 0.62) / 0.28, 2)) * 0.014;
  const sideburnDip = Math.exp(-Math.pow((absT - 1.16) / 0.19, 2));
  const earArch = Math.exp(-Math.pow((absT - 1.54) / 0.25, 2));
  const backMask = smoothstep(1.68, 2.75, absT);

  return (
    Math.PI *
    (0.362 * frontMask +
      widowDip -
      cornerArch +
      0.514 * (1 - frontMask) +
      0.062 * sideburnDip -
      0.052 * earArch +
      0.214 * backMask)
  );
}

/**
 * Signed distance inside the anatomical hairline (in rest-space units, matching evalRefSkullPoint).
 * > 0 = inside scalp cap; 0 = exact hairline edge; < 0 = forehead / face / ear / lower neck.
 * Leaves the forehead clean, shapes delicate temples & sideburns, arches cleanly OVER/BEHIND
 * both ears so ears remain 100% uncovered, and tapers cleanly down to the nape (y ~ 114).
 */
export function evalScalpHairlineSignedDist(rx: number, ry: number, rz: number): number {
  const skullY = 143.6;
  const skullZ = -5.8;
  const dx = rx;
  const dy = ry - skullY;
  const dz = rz - skullZ;

  const radXZ = Math.hypot(dx, dz);
  const polar = Math.atan2(radXZ, dy);
  const theta = Math.atan2(dx, dz);
  const absT = Math.abs(theta);

  const maxPolar = evalHairlineMaxPolar(absT);

  // Convert angular margin into approximate millimeter-like head units (~33u radius)
  let signed = (maxPolar - polar) * 33.0;

  // Hard anatomical ear pocket guard: never cover protruding outer ear lobe/helix!
  const ax = Math.abs(rx);
  if (ax > 21.5 && ry < 142.5 && rz > -16.0 && rz < 6.5) {
    const earPush =
      smoothstep(21.5, 26.5, ax) *
      smoothstep(142.5, 134.0, ry) *
      smoothstep(-16.0, -9.0, rz) *
      smoothstep(6.5, 0.0, rz);
    signed -= earPush * 7.8;
  }

  // Keep lower neck clean below nape (y < 112)
  if (ry < 116.5) {
    signed -= smoothstep(116.5, 108.0, ry) * 8.0;
  }

  return signed;
}

function clipPolyAgainstHairline(
  poly: ClipScalpVert[],
  margin: number
): ClipScalpVert[] {
  const n = poly.length;
  if (n < 3) return [];
  const out: ClipScalpVert[] = [];
  const vals = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    vals[i] = evalScalpHairlineSignedDist(p.rx, p.ry, p.rz) - margin;
  }

  const EPS = 1e-5;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const p0 = poly[i];
    const p1 = poly[j];
    const f0 = vals[i];
    const f1 = vals[j];
    const in0 = f0 >= -EPS;
    const in1 = f1 >= -EPS;

    if (in0) out.push(p0);
    if (in0 !== in1) {
      const denom = f0 - f1;
      const t = Math.abs(denom) > 1e-8 ? clamp(f0 / denom, 0, 1) : 0.5;
      out.push({
        a: p0.a,
        b: p0.b,
        c: p0.c,
        wa: lerp(p0.wa, p1.wa, t),
        wb: lerp(p0.wb, p1.wb, t),
        wc: lerp(p0.wc, p1.wc, t),
        rx: lerp(p0.rx, p1.rx, t),
        ry: lerp(p0.ry, p1.ry, t),
        rz: lerp(p0.rz, p1.rz, t),
      });
    }
  }
  return out;
}

export function createScalpShell(): ScalpShell {
  return {
    verts: [],
    faces: [],
    vNorms: new Float32Array(0),
    fNorms: new Float32Array(0),
    fCenters: new Float32Array(0),
    vAlpha: new Float32Array(0),
    vTone: new Float32Array(0),
    px: new Float32Array(0),
    py: new Float32Array(0),
    pz: new Float32Array(0),
    topologyVersion: 0,
    _parentShell: null,
    _triA: new Int32Array(0),
    _triB: new Int32Array(0),
    _triC: new Int32Array(0),
    _wA: new Float32Array(0),
    _wB: new Float32Array(0),
    _wC: new Float32Array(0),
    _restX: new Float32Array(0),
    _restY: new Float32Array(0),
    _restZ: new Float32Array(0),
  };
}

function buildScalpGeometryFromBody(scalp: ScalpShell, bodyShell: MeshShell) {
  const restX = bodyShell.restX;
  const restY = bodyShell.restY;
  const restZ = bodyShell.restZ;

  const verts: Vertex3D[] = [];
  const faces: FacePoly[] = [];
  const triA: number[] = [];
  const triB: number[] = [];
  const triC: number[] = [];
  const wA: number[] = [];
  const wB: number[] = [];
  const wC: number[] = [];
  const rX: number[] = [];
  const rY: number[] = [];
  const rZ: number[] = [];
  const alphas: number[] = [];
  const tones: number[] = [];

  // Deduplicate vertices shared across clipped polygons inside the same parent triangle or seam
  const vertKeyMap = new Map<string, number>();
  const addClipVert = (v: ClipScalpVert): number => {
    const qx = Math.round(v.rx * 200);
    const qy = Math.round(v.ry * 200);
    const qz = Math.round(v.rz * 200);
    const key = `${qx},${qy},${qz}`;
    const existing = vertKeyMap.get(key);
    if (existing !== undefined) return existing;

    const idx = verts.length;
    vertKeyMap.set(key, idx);
    verts.push({ x: v.rx, y: v.ry, z: v.rz, sym: Math.abs(v.rx) < 0.05 });
    triA.push(v.a);
    triB.push(v.b);
    triC.push(v.c);
    wA.push(v.wa);
    wB.push(v.wb);
    wC.push(v.wc);
    rX.push(v.rx);
    rY.push(v.ry);
    rZ.push(v.rz);

    const sd = evalScalpHairlineSignedDist(v.rx, v.ry, v.rz);
    // Smooth feathered edge across ~2.7u along forehead/temples/nape so it melts cleanly into skin
    const feather = smoothstep(-1.6, 1.1, sd);
    alphas.push(feather);
    // Deep root near hairline -> slightly lighter mid/crown for sculpted depth
    const crownDepth = smoothstep(0.0, 14.0, sd);
    tones.push(crownDepth);
    return idx;
  };

  // Clip cranial head polygons tightly along hairlineSignedDist >= -1.6
  const CLIP_MARGIN = -1.6;
  for (let fi = 0; fi < bodyShell.faces.length; fi++) {
    const fv = bodyShell.faces[fi].v;
    if (fv.length < 3) continue;

    // Fast reject polygons completely below neck/head
    let maxY = -1e9;
    for (let k = 0; k < fv.length; k++) {
      const y = restY[fv[k]];
      if (y > maxY) maxY = y;
    }
    if (maxY < 106) continue;

    const i0 = fv[0];
    for (let k = 1; k < fv.length - 1; k++) {
      const i1 = fv[k];
      const i2 = fv[k + 1];

      const s0 = evalScalpHairlineSignedDist(restX[i0], restY[i0], restZ[i0]);
      const s1 = evalScalpHairlineSignedDist(restX[i1], restY[i1], restZ[i1]);
      const s2 = evalScalpHairlineSignedDist(restX[i2], restY[i2], restZ[i2]);
      if (s0 < CLIP_MARGIN && s1 < CLIP_MARGIN && s2 < CLIP_MARGIN) continue;

      const basePoly: ClipScalpVert[] = [
        {
          a: i0,
          b: i1,
          c: i2,
          wa: 1,
          wb: 0,
          wc: 0,
          rx: restX[i0],
          ry: restY[i0],
          rz: restZ[i0],
        },
        {
          a: i0,
          b: i1,
          c: i2,
          wa: 0,
          wb: 1,
          wc: 0,
          rx: restX[i1],
          ry: restY[i1],
          rz: restZ[i1],
        },
        {
          a: i0,
          b: i1,
          c: i2,
          wa: 0,
          wb: 0,
          wc: 1,
          rx: restX[i2],
          ry: restY[i2],
          rz: restZ[i2],
        },
      ];

      const clipped = clipPolyAgainstHairline(basePoly, CLIP_MARGIN);
      if (clipped.length < 3) continue;

      const cIdx0 = addClipVert(clipped[0]);
      for (let m = 1; m < clipped.length - 1; m++) {
        const cIdx1 = addClipVert(clipped[m]);
        const cIdx2 = addClipVert(clipped[m + 1]);
        if (cIdx0 !== cIdx1 && cIdx1 !== cIdx2 && cIdx2 !== cIdx0) {
          faces.push({ v: [cIdx0, cIdx1, cIdx2], block: 'scalp' });
        }
      }
    }
  }

  const V = verts.length;
  const F = faces.length;
  scalp.verts = verts;
  scalp.faces = faces;
  scalp.vNorms = new Float32Array(V * 3);
  scalp.fNorms = new Float32Array(F * 3);
  scalp.fCenters = new Float32Array(F * 3);
  scalp.vAlpha = new Float32Array(alphas);
  scalp.vTone = new Float32Array(tones);
  scalp.px = new Float32Array(V);
  scalp.py = new Float32Array(V);
  scalp.pz = new Float32Array(V);

  scalp._parentShell = bodyShell;
  scalp._triA = new Int32Array(triA);
  scalp._triB = new Int32Array(triB);
  scalp._triC = new Int32Array(triC);
  scalp._wA = new Float32Array(wA);
  scalp._wB = new Float32Array(wB);
  scalp._wC = new Float32Array(wC);
  scalp._restX = new Float32Array(rX);
  scalp._restY = new Float32Array(rY);
  scalp._restZ = new Float32Array(rZ);
  scalp.topologyVersion++;
}

/**
 * Updates the conformal 3D Scalp Cap ("pele de peruca colada na cabeça") directly
 * from the deformed head triangles via barycentric coordinates, hugging the skull
 * at +0.06..+0.28u along live vertex normals with zero holes or floating distance.
 */
export function updateScalpPose(
  scalp: ScalpShell,
  bodyShell: MeshShell,
  hairState?: HairLayerState
): void {
  if (hairState && !hairState.enabled) return;

  if (scalp._parentShell !== bodyShell) {
    buildScalpGeometryFromBody(scalp, bodyShell);
  }

  const V = scalp.verts.length;
  if (V === 0) return;

  const bVerts = bodyShell.verts;
  const bNorms = bodyShell.vNorms;
  const triA = scalp._triA;
  const triB = scalp._triB;
  const triC = scalp._triC;
  const wA = scalp._wA;
  const wB = scalp._wB;
  const wC = scalp._wC;
  const vAlpha = scalp.vAlpha;
  const vNorms = scalp.vNorms;

  // Hugging skin-tight cap offset: practically glued at the feathered edge (+0.08u),
  // comfortably hugging the skull dome inside (+0.26u) so zero clipping or floating!
  for (let i = 0; i < V; i++) {
    const a = triA[i];
    const b = triB[i];
    const c = triC[i];
    const wa = wA[i];
    const wb = wB[i];
    const wc = wC[i];

    const va = bVerts[a];
    const vb = bVerts[b];
    const vc = bVerts[c];

    let nx = bNorms[a * 3] * wa + bNorms[b * 3] * wb + bNorms[c * 3] * wc;
    let ny = bNorms[a * 3 + 1] * wa + bNorms[b * 3 + 1] * wb + bNorms[c * 3 + 1] * wc;
    let nz = bNorms[a * 3 + 2] * wa + bNorms[b * 3 + 2] * wb + bNorms[c * 3 + 2] * wc;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const hug = lerp(0.12, 0.36, vAlpha[i]);
    const sv = scalp.verts[i];
    sv.x = va.x * wa + vb.x * wb + vc.x * wc + nx * hug;
    sv.y = va.y * wa + vb.y * wb + vc.y * wc + ny * hug;
    sv.z = va.z * wa + vb.z * wb + vc.z * wc + nz * hug;

    const i3 = i * 3;
    vNorms[i3] = nx;
    vNorms[i3 + 1] = ny;
    vNorms[i3 + 2] = nz;
  }

  const faces = scalp.faces;
  const fNorms = scalp.fNorms;
  const fCenters = scalp.fCenters;
  for (let fi = 0; fi < faces.length; fi++) {
    const fv = faces[fi].v;
    const v0 = scalp.verts[fv[0]];
    const v1 = scalp.verts[fv[1]];
    const v2 = scalp.verts[fv[2]];

    const f3 = fi * 3;
    fCenters[f3] = (v0.x + v1.x + v2.x) / 3;
    fCenters[f3 + 1] = (v0.y + v1.y + v2.y) / 3;
    fCenters[f3 + 2] = (v0.z + v1.z + v2.z) / 3;

    const ex = v1.x - v0.x;
    const ey = v1.y - v0.y;
    const ez = v1.z - v0.z;
    const fx = v2.x - v0.x;
    const fy = v2.y - v0.y;
    const fz = v2.z - v0.z;
    let fnx = ey * fz - ez * fy;
    let fny = ez * fx - ex * fz;
    let fnz = ex * fy - ey * fx;
    const fl = Math.hypot(fnx, fny, fnz) || 1;
    fNorms[f3] = fnx / fl;
    fNorms[f3 + 1] = fny / fl;
    fNorms[f3 + 2] = fnz / fl;
  }
}
```

### `src/engine/hairLayer.ts` — Estado Padrão e Paletas de Cor (linhas 1–99)

```ts
import { clamp, lerp, smoothstep } from './deform';
import type {
  ActionType,
  FacePoly,
  HairColorId,
  HairLayerState,
  HairStyleId,
  MeshShell,
  Vertex3D,
} from './types';

export const DEFAULT_HAIR_LAYER: HairLayerState = {
  enabled: true,
  style: 'afro',
  color: 'castanho',
  volume: 0.45,
  motion: 0.3, // Restrained, natural movement only when needed
};

export interface HairPalette {
  label: string;
  swatch: string;
  lit: [number, number, number];
  mid: [number, number, number];
  shd: [number, number, number];
  deep: [number, number, number];
  spec: [number, number, number];
  tie: [number, number, number];
  roughness: number;
}

export const HAIR_PALETTES: Record<HairColorId, HairPalette> = {
  castanho: {
    label: 'Castanho Espresso',
    swatch: '#4c2f23',
    lit: [158, 102, 72],
    mid: [96, 58, 42],
    shd: [54, 31, 25],
    deep: [26, 15, 16],
    spec: [248, 206, 170],
    tie: [194, 86, 94],
    roughness: 0.52,
  },
  preto: {
    label: 'Preto Azulado',
    swatch: '#1f283d',
    lit: [96, 114, 154],
    mid: [48, 58, 82],
    shd: [25, 30, 46],
    deep: [12, 14, 24],
    spec: [182, 212, 252],
    tie: [56, 172, 190],
    roughness: 0.46,
  },
  ruivo: {
    label: 'Ruivo Cobre',
    swatch: '#b84926',
    lit: [248, 138, 86],
    mid: [188, 78, 42],
    shd: [122, 42, 26],
    deep: [64, 20, 16],
    spec: [255, 222, 176],
    tie: [46, 114, 110],
    roughness: 0.5,
  },
  loiro: {
    label: 'Loiro Mel',
    swatch: '#d8aa5e',
    lit: [254, 232, 172],
    mid: [218, 172, 98],
    shd: [156, 112, 58],
    deep: [96, 66, 36],
    spec: [255, 252, 232],
    tie: [168, 74, 88],
    roughness: 0.48,
  },
  azul: {
    label: 'Azul Zaun',
    swatch: '#2474ab',
    lit: [116, 216, 252],
    mid: [48, 134, 188],
    shd: [26, 74, 120],
    deep: [12, 38, 72],
    spec: [198, 248, 255],
    tie: [232, 92, 142],
    roughness: 0.48,
  },
  platinado: {
    label: 'Platinado Prata',
    swatch: '#d6dde9',
    lit: [248, 250, 254],
    mid: [198, 204, 214],
    shd: [134, 142, 156],
    deep: [72, 78, 94],
    spec: [255, 255, 255],
    tie: [78, 88, 112],
    roughness: 0.46,
  },
};
```

### `src/engine/types.ts` — Tipos de Cabelo (linhas 539–550)

```ts
export type HairStyleId = 'medio' | 'curto' | 'longo' | 'rabo' | 'afro' | 'chanel2k';
export type HairColorId = 'castanho' | 'preto' | 'ruivo' | 'loiro' | 'azul' | 'platinado';

export interface HairLayerState {
  enabled: boolean;
  style: HairStyleId;
  color: HairColorId;
  /** Sculpted silhouette volume / fullness (0..1) */
  volume: number;
  /** Restrained tip movement intensity (0 = locked static, 0.35 = subtle natural, 1 = lively) */
  motion: number;
}
```

### `src/engine/renderer3d.ts` — Shader e Buffers WebGL da `ScalpShell` (linhas 812–822, 1719–1786, 3195–3264, 3733–3765, 4121–4127)

```ts
  // Conformal Glued Wig-Skin Scalp Cap (Camada no Couro Cabeludo · ZERO holes!)
  private scalpShellRef: ScalpShell | null = null;
  private scalpTopoVer = -1;
  private scalpPosAttr: THREE.BufferAttribute | null = null;
  private scalpNormAttr: THREE.BufferAttribute | null = null;
  private scalpGeo: THREE.BufferGeometry | null = null;
  private scalpWireGeo: THREE.BufferGeometry | null = null;
  private scalpMat: THREE.ShaderMaterial;
  private scalpWireMat: THREE.LineBasicMaterial;
  private scalpMesh: THREE.Mesh | null = null;
  private scalpWireLines: THREE.LineSegments | null = null;

    // Conformal Glued Wig-Skin Scalp Cap ShaderMaterial (hugs skull at +0.08..0.28u with feathered hairline melt!)
    this.scalpMat = new THREE.ShaderMaterial({
      uniforms: this.hairUniforms,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: `
        attribute float aAlpha;
        attribute float aTone;
        varying float vAlpha;
        varying float vTone;
        varying vec3 vWorldNorm;
        varying vec3 vWorldPos;
        void main() {
          vAlpha = aAlpha;
          vTone = aTone;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uKeyDir;
        uniform vec3 uDeep;
        uniform vec3 uShd;
        uniform vec3 uMid;
        uniform vec3 uLit;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        varying float vAlpha;
        varying float vTone;
        varying vec3 vWorldNorm;
        varying vec3 vWorldPos;
        void main() {
          if (vAlpha < 0.05) discard;
          vec3 N = normalize(vWorldNorm);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uKeyDir);
          float ndl = dot(N, L);
          float wrapLit = clamp(ndl * 0.44 + 0.54, 0.0, 1.0);
          // Subtle radial strand grain flowing down from crown so the wig cap reads like painted hair
          float az = atan(N.x, N.z);
          float strandGrain = 0.5 + 0.5 * sin(az * 34.0 + N.y * 6.0) * cos(az * 17.0 - N.y * 4.0);
          vec3 rootCol = mix(uDeep * 0.85, uShd, 0.35 + 0.50 * vTone);
          vec3 crownCol = mix(uShd, mix(uMid, uLit, 0.18 + strandGrain * 0.14), wrapLit);
          vec3 col = mix(rootCol, crownCol, 0.25 + 0.72 * vTone);
          if (uRimStrength > 0.01) {
            float fresnel = pow(1.0 - abs(dot(N, V)), 3.2);
            float oppSide = smoothstep(0.32, -0.45, ndl);
            col += uRimColor * fresnel * (0.20 + 0.65 * oppSide) * uRimStrength * 0.42;
          }
          gl_FragColor = vec4(col, smoothstep(0.05, 0.92, vAlpha));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.scalpWireMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.46,
      depthTest: true,
    });

  private disposeScalpMeshes() {
    if (this.scalpMesh) this.scene.remove(this.scalpMesh);
    if (this.scalpWireLines) this.scene.remove(this.scalpWireLines);
    this.scalpMesh = null;
    this.scalpWireLines = null;

    this.scalpGeo?.dispose();
    this.scalpWireGeo?.dispose();
    this.scalpGeo = null;
    this.scalpWireGeo = null;
    this.scalpPosAttr = null;
    this.scalpNormAttr = null;
  }

  private ensureScalpGeometry(scalp: ScalpShell) {
    if (
      this.scalpShellRef === scalp &&
      this.scalpTopoVer === scalp.topologyVersion &&
      this.scalpGeo
    ) {
      return;
    }
    this.disposeScalpMeshes();
    this.scalpShellRef = scalp;
    this.scalpTopoVer = scalp.topologyVersion;

    const V = scalp.verts.length;
    if (V === 0 || scalp.faces.length === 0) return;

    const posArr = new Float32Array(V * 3);
    const normArr = new Float32Array(V * 3);
    this.scalpPosAttr = new THREE.BufferAttribute(posArr, 3);
    this.scalpPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.scalpNormAttr = new THREE.BufferAttribute(normArr, 3);
    this.scalpNormAttr.setUsage(THREE.DynamicDrawUsage);
    const alphaAttr = new THREE.BufferAttribute(new Float32Array(scalp.vAlpha), 1);
    const toneAttr = new THREE.BufferAttribute(new Float32Array(scalp.vTone), 1);

    const triIndices: number[] = [];
    const wireEdges: number[] = [];
    for (let fi = 0; fi < scalp.faces.length; fi++) {
      const fv = scalp.faces[fi].v;
      triIndices.push(fv[0], fv[1], fv[2]);
      wireEdges.push(fv[0], fv[1], fv[1], fv[2], fv[2], fv[0]);
    }

    this.scalpGeo = new THREE.BufferGeometry();
    this.scalpGeo.setAttribute('position', this.scalpPosAttr);
    this.scalpGeo.setAttribute('normal', this.scalpNormAttr);
    this.scalpGeo.setAttribute('aAlpha', alphaAttr);
    this.scalpGeo.setAttribute('aTone', toneAttr);
    this.scalpGeo.setIndex(triIndices);

    this.scalpWireGeo = new THREE.BufferGeometry();
    this.scalpWireGeo.setAttribute('position', this.scalpPosAttr);
    this.scalpWireGeo.setIndex(wireEdges);

    this.scalpMesh = new THREE.Mesh(this.scalpGeo, this.scalpMat);
    this.scalpMesh.castShadow = false;
    this.scalpMesh.receiveShadow = false;
    this.scalpMesh.frustumCulled = false;
    this.scalpMesh.renderOrder = 3;
    this.scene.add(this.scalpMesh);

    this.scalpWireLines = new THREE.LineSegments(this.scalpWireGeo, this.scalpWireMat);
    this.scalpWireLines.frustumCulled = false;
    this.scalpWireLines.visible = false;
    this.scalpWireLines.renderOrder = 12;
    this.scene.add(this.scalpWireLines);
  }

  private syncScalpBuffers(scalp: ScalpShell, opts: RenderOptions) {
    if (!this.scalpPosAttr || !this.scalpNormAttr) return;

    const V = scalp.verts.length;
    const pArr = this.scalpPosAttr.array as Float32Array;
    const nArr = this.scalpNormAttr.array as Float32Array;
    const verts = scalp.verts;
    const vNorms = scalp.vNorms;

    for (let i = 0; i < V; i++) {
      const i3 = i * 3;
      const v = verts[i];
      pArr[i3] = v.x;
      pArr[i3 + 1] = v.y;
      pArr[i3 + 2] = v.z;
      nArr[i3] = vNorms[i3];
      nArr[i3 + 1] = vNorms[i3 + 1];
      nArr[i3 + 2] = vNorms[i3 + 2];
    }
    this.scalpPosAttr.needsUpdate = true;
    this.scalpNormAttr.needsUpdate = true;

    const hState = opts.hairState ?? DEFAULT_HAIR_LAYER;
    const hPal = HAIR_PALETTES[hState.color] || HAIR_PALETTES.castanho;
    setRgbSrgb(this.hairUniforms.uDeep.value, hPal.deep);
    setRgbSrgb(this.hairUniforms.uShd.value, hPal.shd);
    setRgbSrgb(this.hairUniforms.uMid.value, hPal.mid);
    setRgbSrgb(this.hairUniforms.uLit.value, hPal.lit);

    const showScalp = Boolean(hState.enabled);
    if (this.scalpMesh) this.scalpMesh.visible = showScalp;
    if (this.scalpWireLines) this.scalpWireLines.visible = showScalp && opts.showQuadsOverlay;
  }

    if (hasHead && opts.scalp && opts.hairState?.enabled && opts.scalp.verts.length > 0 && !useChanel2KPbr3D) {
      this.ensureScalpGeometry(opts.scalp);
      this.syncScalpBuffers(opts.scalp, opts);
    } else {
      if (this.scalpMesh) this.scalpMesh.visible = false;
      if (this.scalpWireLines) this.scalpWireLines.visible = false;
    }
```

### `src/App.tsx` — Composição em 3 Canvas e Chamadas no Loop (linhas 442–443, 802–822, 1326–1374, 3931–3960)

```ts
  const scalpShellRef = useRef<ScalpShell>(createScalpShell());
  const hair2dRef = useRef<StudioHair2D>(new StudioHair2D());

    const scalp = scalpShellRef.current;
    if (hasHead && scalp && st.hairLayer.enabled) {
      updateScalpPose(scalp, shell, st.hairLayer);
    }
    const hairOnlyActive = hasHead && st.hairLayer.enabled && st.hairOnlyView;

    const stRect = stage.getBoundingClientRect();
    const w = Math.max(1, stRect.width || window.innerWidth || 960);
    const h = Math.max(1, stRect.height || window.innerHeight || 600);

    ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const hairBackCanvas = hairBackCanvasRef.current;
    const hairBackCtx = hairBackCanvas ? hairBackCanvas.getContext('2d') : null;
    if (hairBackCtx) {
      hairBackCtx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      hairBackCtx.clearRect(0, 0, w, h);
    }

    const hair2d = hair2dRef.current;

        const useHair2DInWebGL =
          !isLowPolyFaceBust && st.hairLayer.enabled && st.hairLayer.style !== 'chanel2k';
        if (hasHead && hairBackCtx && useHair2DInWebGL) {
          hair2d.renderBack(hairBackCtx, hairParams);
        }
        r3d.renderSingle(
          shell,
          w,
          h,
          cam.yaw,
          cam.pitch,
          dist,
          cam.targetY,
          cam.panX,
          cam.panY,
          opts,
          cam.targetX,
          cam.targetZ
        );
        if (hasHead) {
          const shouldRender2DOverlay =
            !isLowPolyFaceBust &&
            !shell.preserveRestGeometry &&
            !hairOnlyActive &&
            (st.showFace2DOverlay || (!isAnime2K && !st.showFacePaint3D));
          if (shouldRender2DOverlay) {
            renderer.renderFaceOverlayOnly(
              ctx,
              shell,
              0,
              0,
              w,
              h,
              cam.yaw,
              cam.pitch,
              dist,
              cam.targetY,
              cam.panX,
              cam.panY,
              opts,
              cam.targetX,
              cam.targetZ
            );
          }
          if (useHair2DInWebGL) {
            hair2d.renderFront(ctx, hairParams);
          }
        }
      } else {

          {/* Pure 2D Painted Hair BACK Layer */}
          <canvas
            ref={hairBackCanvasRef}
            className={`absolute inset-0 w-full h-full block pointer-events-none ${
              renderEngine === 'webgl' ? 'block' : 'hidden'
            }`}
          />

          {/* Isolated Three.js WebGL2 Mount Container */}
          <div
            ref={webglMountRef}
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              renderEngine === 'webgl' ? 'block' : 'hidden'
            }`}
          />

          {/* Interactive Canvas: Face/Hair Overlay in WebGL mode, or Full Saved 2D Engine */}
          <canvas
            ref={canvasRef}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={onCanvasPointerDown}
            onWheel={onCanvasWheel}
            className={`absolute inset-0 w-full h-full block touch-none ${
              layoutMode === 'single' || layoutMode === 'showcase3'
                ? isPanning
                  ? 'cursor-move'
                  : 'cursor-grab active:cursor-grabbing'
                : 'cursor-default'
            }`}
          />
```

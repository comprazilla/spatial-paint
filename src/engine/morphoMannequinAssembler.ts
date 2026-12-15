import * as THREE from 'three';
import type { ProceduralV2BoneLayout } from './proceduralV2DatasheetBuilder';
import {
  buildMannequinBodyCage,
  buildMannequinBoneLayout,
  clamp,
  clamp01,
  evalMannequinNeckCollarNormal,
  hexLin,
  lerp,
  MANNEQUIN_NECK_WELD_Y_MM,
  MANNEQUIN_PALETTE,
  MAYA_V2_VERTICAL_METRICS,
  mixRgb,
  sampleMannequinTorsoHalfW,
  smoothstep,
  vCross,
  vSub,
  type RawSculptTri,
  type RgbLin,
  type Vec3,
} from './morphoMannequinBody';
import { buildMannequinHeadAndFaceCage } from './morphoMannequinHead';
import {
  buildFlipFlops3D,
  buildLongBlondeHair3D,
  buildMagneticGymTop,
  buildMagneticSweatpants,
  type CompiledAccessoryLayer,
} from './morphoMagneticOutfitAndHair';

import {
  buildMaleBodyCage,
  buildMaleBoneLayout,
  evalMaleNeckCollarNormal,
  MALE_NECK_WELD_Y_MM,
  MALE_PALETTE,
  MALE_VERTICAL_METRICS,
  sampleMaleTorsoHalfW,
} from './maleAthleticBody';
import { buildMaleHeadAndFaceCage } from './maleAthleticHead';
import {
  buildMaleFlipFlops3D,
  buildMaleMagneticSweatpants,
  buildMaleMagneticWhiteTShirt,
  buildMaleTexturedHair3D,
} from './maleMagneticOutfitAndHair';

import {
  buildDanteBodyCage,
  buildDanteBoneLayout,
  DANTE_NECK_WELD_Y_MM,
  DANTE_PALETTE,
  DANTE_VERTICAL_METRICS,
  evalDanteNeckCollarNormal,
  sampleDanteTorsoHalfW,
} from './danteUrbanBody';
import { buildDanteHeadAndFaceCage } from './danteUrbanHead';
import {
  buildDanteMagneticCargoShorts,
  buildDanteMagneticStreetTank,
  buildDanteStreetSneakers3D,
  buildDanteSweptLocsHair3D,
} from './danteUrbanOutfitAndHair';

import {
  buildKiraBodyCage,
  buildKiraBoneLayout,
  evalKiraNeckCollarNormal,
  KIRA_NECK_WELD_Y_MM,
  KIRA_PALETTE,
  KIRA_VERTICAL_METRICS,
  sampleKiraTorsoHalfW,
} from './kiraFitBody';
import { buildKiraHeadAndFaceCage } from './kiraFitHead';
import {
  buildKiraBarefootEmptyLayer,
  buildKiraShortHair3D,
} from './kiraFitOutfitAndHair';
import {
  KIRA_DEFAULT_CLOTH,
  KIRA_DEFAULT_SHORTS,
  KiraShowroomOutfitController,
} from './kiraShowroomOutfit';
import type { ClothingLayerState, ShortsLayerState } from './types';
import {
  advanceNaturalBlink,
  createAnimationState,
  createUniversalRigPoseResult,
  evaluateUniversalRigPose,
  type AnimationRuntimeState,
  type UniversalRigActionId,
  type UniversalRigPoseResult,
} from '../playground/animationEngine';
import { DEFAULT_RIG_OVERRIDES } from '../playground/presets';
import type { ExpressionId, ManualRigOverrides } from '../playground/types';

export type MannequinVariant = 'kira' | 'dante' | 'male' | 'female';
export type MannequinVisualMode = 'pintado' | 'argila' | 'zonas' | 'dog' | 'normal';
export type MannequinActionId = Exclude<UniversalRigActionId, 'refPose'>;
export type MannequinExpressionId = ExpressionId;
export type MannequinRigOverrides = ManualRigOverrides;
export const DEFAULT_MANNEQUIN_RIG_OVERRIDES = DEFAULT_RIG_OVERRIDES;
export type MannequinLayerId =
  | 'headFace'
  | 'bodySkin'
  | 'gymTop'
  | 'sweatpants'
  | 'flipFlops'
  | 'blondeHair';

const ALL_LAYER_IDS: readonly MannequinLayerId[] = [
  'headFace',
  'bodySkin',
  'gymTop',
  'sweatpants',
  'flipFlops',
  'blondeHair',
];

interface VariantSkinCfg {
  variant: MannequinVariant;
  neckWeldY: number;
  neckWeldMaxX: number;
  collarBlendY: number;
  collarBlendMaxX: number;
  collarFadeY: number;
  armpitY: number;
  armStartY: number;
  armBlendTopY: number;
  armCollarW: number;
  handMaxY: number;
  fingerDistLimit: number;
  crotchY: number;
  thighBlendEndY: number;
  kneeBlendTopY: number;
  kneeBlendBotY: number;
  neckStartY: number;
  chestMinY: number;
  spine1MinY: number;
  spineMinY: number;
  headFullY: number;
  handBlushMaxY: number;
  handBlushTipY: number;
  handNailMaxY: number;
  toeNailMinZ: number;
  toeNailMaxZ: number;
  kneeFlushY: number;
  clavicleFlushY: number;
  chestPeakY: number;
  chestPeakZMin: number;
  underChestAOY: number;
  underGluteAOY: number;
  armpitAOY: number;
  armpitAOX: number;
  innerCrotchAOY: number;
  blinkTravelUpM: number;
  blinkTravelLoM: number;
  torsoHWFn: (yMm: number) => number;
  neckNormalFn: (xMm: number, zMm: number) => Vec3;
  palette:
    | typeof MANNEQUIN_PALETTE
    | typeof MALE_PALETTE
    | typeof DANTE_PALETTE
    | typeof KIRA_PALETTE;
  metrics:
    | typeof MAYA_V2_VERTICAL_METRICS
    | typeof MALE_VERTICAL_METRICS
    | typeof DANTE_VERTICAL_METRICS
    | typeof KIRA_VERTICAL_METRICS;
}

function getVariantSkinCfg(variant: MannequinVariant): VariantSkinCfg {
  if (variant === 'kira') {
    return {
      variant: 'kira',
      neckWeldY: KIRA_NECK_WELD_Y_MM,
      neckWeldMaxX: 48,
      collarBlendY: 1394,
      collarBlendMaxX: 52,
      collarFadeY: 1384,
      armpitY: 1266,
      armStartY: 1270,
      armBlendTopY: 1354,
      armCollarW: 122,
      handMaxY: 992,
      fingerDistLimit: 12.5,
      crotchY: 832,
      thighBlendEndY: 770,
      kneeBlendTopY: 508,
      kneeBlendBotY: 436,
      neckStartY: 1318,
      chestMinY: 1150,
      spine1MinY: 1036,
      spineMinY: 885,
      headFullY: 1476,
      handBlushMaxY: 950,
      handBlushTipY: 855,
      handNailMaxY: 970,
      toeNailMinZ: 84,
      toeNailMaxZ: 128,
      kneeFlushY: 472,
      clavicleFlushY: 1344,
      chestPeakY: 1232,
      chestPeakZMin: 88,
      underChestAOY: 1184,
      underGluteAOY: 844,
      armpitAOY: 1266,
      armpitAOX: 144,
      innerCrotchAOY: 828,
      blinkTravelUpM: 0.0205,
      blinkTravelLoM: 0.0032,
      torsoHWFn: sampleKiraTorsoHalfW,
      neckNormalFn: evalKiraNeckCollarNormal,
      palette: KIRA_PALETTE,
      metrics: KIRA_VERTICAL_METRICS,
    };
  }
  if (variant === 'dante') {
    return {
      variant: 'dante',
      neckWeldY: DANTE_NECK_WELD_Y_MM,
      neckWeldMaxX: 59,
      collarBlendY: 1520,
      collarBlendMaxX: 66,
      collarFadeY: 1506,
      armpitY: 1366,
      armStartY: 1370,
      armBlendTopY: 1468,
      armCollarW: 152,
      handMaxY: 1065,
      fingerDistLimit: 17.0,
      crotchY: 968,
      thighBlendEndY: 896,
      kneeBlendTopY: 562,
      kneeBlendBotY: 484,
      neckStartY: 1410,
      chestMinY: 1255,
      spine1MinY: 1128,
      spineMinY: 968,
      headFullY: 1610,
      handBlushMaxY: 1015,
      handBlushTipY: 920,
      handNailMaxY: 970,
      toeNailMinZ: 104,
      toeNailMaxZ: 156,
      kneeFlushY: 518,
      clavicleFlushY: 1464,
      chestPeakY: 1358,
      chestPeakZMin: 86,
      underChestAOY: 1304,
      underGluteAOY: 936,
      armpitAOY: 1368,
      armpitAOX: 180,
      innerCrotchAOY: 916,
      blinkTravelUpM: 0.0112,
      blinkTravelLoM: 0.0022,
      torsoHWFn: sampleDanteTorsoHalfW,
      neckNormalFn: evalDanteNeckCollarNormal,
      palette: DANTE_PALETTE,
      metrics: DANTE_VERTICAL_METRICS,
    };
  }
  if (variant === 'male') {
    return {
      variant: 'male',
      neckWeldY: MALE_NECK_WELD_Y_MM,
      neckWeldMaxX: 56,
      collarBlendY: 1460,
      collarBlendMaxX: 62,
      collarFadeY: 1446,
      armpitY: 1324,
      armStartY: 1330,
      armBlendTopY: 1424,
      armCollarW: 146,
      handMaxY: 1035,
      fingerDistLimit: 16.5,
      crotchY: 930,
      thighBlendEndY: 858,
      kneeBlendTopY: 540,
      kneeBlendBotY: 465,
      neckStartY: 1352,
      chestMinY: 1205,
      spine1MinY: 1085,
      spineMinY: 930,
      headFullY: 1545,
      handBlushMaxY: 985,
      handBlushTipY: 895,
      handNailMaxY: 942,
      toeNailMinZ: 96,
      toeNailMaxZ: 148,
      kneeFlushY: 500,
      clavicleFlushY: 1420,
      chestPeakY: 1325,
      chestPeakZMin: 82,
      underChestAOY: 1272,
      underGluteAOY: 896,
      armpitAOY: 1328,
      armpitAOX: 178,
      innerCrotchAOY: 876,
      blinkTravelUpM: 0.0110,
      blinkTravelLoM: 0.0022,
      torsoHWFn: sampleMaleTorsoHalfW,
      neckNormalFn: evalMaleNeckCollarNormal,
      palette: MALE_PALETTE,
      metrics: MALE_VERTICAL_METRICS,
    };
  }
  return {
    variant: 'female',
    neckWeldY: MANNEQUIN_NECK_WELD_Y_MM,
    neckWeldMaxX: 52,
    collarBlendY: 1404,
    collarBlendMaxX: 56,
    collarFadeY: 1394,
    armpitY: 1276,
    armStartY: 1280,
    armBlendTopY: 1368,
    armCollarW: 124,
    handMaxY: 1005,
    fingerDistLimit: 14.5,
    crotchY: 915,
    thighBlendEndY: 845,
    kneeBlendTopY: 525,
    kneeBlendBotY: 445,
    neckStartY: 1290,
    chestMinY: 1152,
    spine1MinY: 1042,
    spineMinY: 915,
    headFullY: 1484,
    handBlushMaxY: 960,
    handBlushTipY: 878,
    handNailMaxY: 920,
    toeNailMinZ: 86,
    toeNailMaxZ: 126,
    kneeFlushY: 490,
    clavicleFlushY: 1372,
    chestPeakY: 1244,
    chestPeakZMin: 95,
    underChestAOY: 1192,
    underGluteAOY: 862,
    armpitAOY: 1278,
    armpitAOX: 146,
    innerCrotchAOY: 848,
    blinkTravelUpM: 0.0238,
    blinkTravelLoM: 0.0038,
    torsoHWFn: sampleMannequinTorsoHalfW,
    neckNormalFn: evalMannequinNeckCollarNormal,
    palette: MANNEQUIN_PALETTE,
    metrics: MAYA_V2_VERTICAL_METRICS,
  };
}

export interface MannequinLayerEntry {
  id: MannequinLayerId;
  mesh: THREE.SkinnedMesh;
  material: THREE.MeshStandardMaterial;
  colorSets: Record<'pintado' | 'argila' | 'zonas' | 'dog', Float32Array>;
  vertexCount: number;
  triangleCount: number;
}

export interface MannequinAuditInfo {
  headNonManifold: number;
  headOpenEdges: number;
  neckWeldMaxGapMm: number;
  boneCount: number;
  totalVertices: number;
  totalTriangles: number;
}

export interface MannequinRigSmoothState {
  armsClock: number;
  animState: AnimationRuntimeState;
  targetPose: UniversalRigPoseResult;
  smoothPose: UniversalRigPoseResult;
  blendInitialized: boolean;
}

export interface MannequinCharacterGPU {
  variant: MannequinVariant;
  blinkTravelUpM: number;
  blinkTravelLoM: number;
  rootGroup: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: THREE.Bone[];
  boneIndexByName: Record<string, number>;
  restTransforms: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion }>;
  layers: Record<MannequinLayerId, MannequinLayerEntry>;
  kiraShowroomOutfit?: KiraShowroomOutfitController;
  audit: MannequinAuditInfo;
  dispose: () => void;
}

export function createMannequinSmoothState(): MannequinRigSmoothState {
  const animState = createAnimationState();
  animState.action = 'idle';
  animState.expression = 'smile';
  return {
    armsClock: 0,
    animState,
    targetPose: createUniversalRigPoseResult(),
    smoothPose: createUniversalRigPoseResult(),
    blendInitialized: false,
  };
}

const WORLD_SCALE = 0.001; // 1 mm = 0.001 m
const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

// Reusable temp objects -> zero allocations per frame in 60 FPS GPU loop
const _tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _tmpQuat = new THREE.Quaternion();

// ============================================================================
// 1. BODY RIG ATTRIBUTE ASSIGNER (A-POSE ARMS, 10 FINGERS, LEGS, FEET)
// ============================================================================
function makeMannequinBodyRigAssigner(
  layout: ProceduralV2BoneLayout,
  cfg: VariantSkinCfg,
) {
  return (
    xMm: number,
    yMm: number,
    zMm: number,
    group: number,
    bodyOut: [number, number, number, number],
    fingerOut: [number, number, number, number],
  ) => {
    const ax = Math.abs(xMm);
    const sgn = xMm < 0 ? -1 : 1;

    const shX = cfg.metrics.shoulderPt[0];
    const shY = cfg.metrics.shoulderPt[1];
    const torsoHW =
      yMm >= cfg.crotchY - 60 && yMm <= cfg.neckWeldY
        ? cfg.torsoHWFn(yMm)
        : 152.0;

    // Strictly isolate arm & hand geometry (`group 2/3`) from torso chest/bust & legs
    // while keeping smooth C1 glenoid seam weights ONLY on the lateral axillary wall (`ax >= torsoHW - 12`).
    const isArmGroup = group === 2 || group === 3;
    const dGlen = Math.hypot((ax - shX) * 0.9, yMm - shY);
    const yArmFade =
      smoothstep(cfg.armpitY - 10, cfg.armpitY + 14, yMm) *
      (1 - smoothstep(cfg.armBlendTopY + 14, cfg.neckWeldY - 12, yMm));
    const latArm = Math.max(
      smoothstep(torsoHW - 10, torsoHW + 22, ax),
      smoothstep(48, 10, dGlen) * smoothstep(torsoHW - 14, torsoHW + 6, ax),
    );
    const armWShared =
      yMm >= cfg.armpitY - 10 && yMm < cfg.neckWeldY - 10
        ? latArm * yArmFade
        : 0;
    const armW = isArmGroup
      ? yMm < cfg.armpitY - 10 && ax > torsoHW + 4
        ? 1.0
        : ax > torsoHW + 22 && yMm < cfg.armBlendTopY + 10
          ? 1.0
          : armWShared
      : armWShared;

    if (isArmGroup || (group === 1 && yMm >= cfg.armpitY - 10 && yMm < cfg.neckWeldY && armW > 0.001)) {
      bodyOut[0] = sgn;
      bodyOut[1] = armW;

      if (group === 3 && (yMm < cfg.handMaxY || ax > cfg.metrics.wristPt[0] - 6)) {
        const fingers = sgn < 0 ? layout.fingersL : layout.fingersR;
        let bestId = 0;
        let bestDist = 1e9;
        let bestCurlT = 0;
        for (let fi = 0; fi < fingers.length; fi++) {
          const f = fingers[fi];
          const mx = f.mcp[0] * 1000;
          const my = f.mcp[1] * 1000;
          const mz = f.mcp[2] * 1000;
          const tx = f.tip[0] * 1000;
          const ty = f.tip[1] * 1000;
          const tz = f.tip[2] * 1000;
          const vx = tx - mx;
          const vy = ty - my;
          const vz = tz - mz;
          const lenSq = vx * vx + vy * vy + vz * vz || 1;
          const proj = clamp01(((xMm - mx) * vx + (yMm - my) * vy + (zMm - mz) * vz) / lenSq);
          const d = Math.hypot(
            xMm - (mx + vx * proj),
            yMm - (my + vy * proj),
            zMm - (mz + vz * proj),
          );
          if (d < bestDist) {
            bestDist = d;
            bestId = fi + 1;
            bestCurlT = proj;
          }
        }
        if (bestDist < cfg.fingerDistLimit && bestCurlT > 0.03) {
          fingerOut[1] = bestId;
          fingerOut[2] = bestCurlT;
        }
      }
      return;
    }

    if (yMm < cfg.crotchY && (group === 1 || group === 4 || group === 5)) {
      const upperLegW = smoothstep(cfg.crotchY, cfg.thighBlendEndY, yMm);
      const lowerLegW = upperLegW * smoothstep(cfg.kneeBlendTopY, cfg.kneeBlendBotY, yMm);
      bodyOut[2] = sgn;
      bodyOut[3] = upperLegW;
      fingerOut[0] = lowerLegW;
    }
  };
}

// ============================================================================
// 2. BODY FACET CAGE COMPILER (mm -> BufferGeometry + Crease Normals + Colors)
// ============================================================================
interface CompiledShell {
  geometry: THREE.BufferGeometry;
  dogColors: Float32Array;
  zoneColors: Float32Array;
}

function compileMannequinBodyTris(
  tris: RawSculptTri[],
  layout: ProceduralV2BoneLayout,
  cfg: VariantSkinCfg,
): CompiledShell {
  const triCount = tris.length;
  const cosThresh = Math.cos((58 * Math.PI) / 180);
  const assignRig = makeMannequinBodyRigAssigner(layout, cfg);

  const faceUnit = new Float32Array(triCount * 3);
  const faceW = new Float32Array(triCount * 3);
  const posBucket = new Map<string, number[]>();
  const qKey = (p: Vec3) =>
    `${Math.round(p[0] * 10)}_${Math.round(p[1] * 10)}_${Math.round(p[2] * 10)}`;

  for (let t = 0; t < triCount; t++) {
    const tr = tris[t];
    const w = vCross(vSub(tr.b, tr.a), vSub(tr.c, tr.a));
    const len = Math.hypot(w[0], w[1], w[2]);
    faceW[t * 3] = w[0];
    faceW[t * 3 + 1] = w[1];
    faceW[t * 3 + 2] = w[2];
    if (len > 1e-8) {
      faceUnit[t * 3] = w[0] / len;
      faceUnit[t * 3 + 1] = w[1] / len;
      faceUnit[t * 3 + 2] = w[2] / len;
    } else {
      faceUnit[t * 3 + 2] = 1;
    }
    for (const p of [tr.a, tr.b, tr.c]) {
      const k = qKey(p);
      const list = posBucket.get(k);
      if (list) list.push(t);
      else posBucket.set(k, [t]);
    }
  }

  const pal = cfg.palette;
  const skinLitLin = hexLin(pal.skinLit);
  const skinBaseLin = hexLin(pal.skinBase);
  const skinWarmLin = hexLin(pal.skinWarm);
  const skinShadeLin = hexLin(pal.skinShade);
  const skinBlushLin = hexLin(pal.skinBlush);
  const nailLin = hexLin(pal.nailBase);
  const nailGrooveLin =
    'nailGroove' in pal ? hexLin(pal.nailGroove) : mixRgb(skinWarmLin, skinShadeLin, 0.56);

  const zonePalette: Record<number, RgbLin> = {
    1: hexLin('#f59e0b'), // Torso
    2: hexLin('#38bdf8'), // Arms
    3: hexLin('#f43f5e'), // Hands & 10 Fingers
    4: hexLin('#10b981'), // Legs
    5: hexLin('#8b5cf6'), // Feet & 10 Toes
  };

  const positionsArr: number[] = [];
  const normalsArr: number[] = [];
  const paintedArr: number[] = [];
  const dogArr: number[] = [];
  const zoneArr: number[] = [];
  const bodyRigArr: number[] = [];
  const fingerRigArr: number[] = [];
  const faceMouthArr: number[] = [];
  const faceEyeArr: number[] = [];
  const groupIdArr: number[] = [];
  const indices = new Uint32Array(triCount * 3);

  const vertDedup = new Map<string, number>();
  const bodyTmp: [number, number, number, number] = [0, 0, 0, 0];
  const fingerTmp: [number, number, number, number] = [0, 0, 0, 0];

  const emitCorner = (p: Vec3, tIdx: number, group: number, surfaceTag: number): number => {
    const isNeckWeld =
      Math.abs(p[1] - cfg.neckWeldY) < 0.35 && Math.abs(p[0]) < cfg.neckWeldMaxX;

    let nx: number;
    let ny: number;
    let nz: number;

    if (isNeckWeld) {
      const cn = cfg.neckNormalFn(p[0], p[2]);
      nx = cn[0];
      ny = cn[1];
      nz = cn[2];
    } else {
      const rnx = faceUnit[tIdx * 3];
      const rny = faceUnit[tIdx * 3 + 1];
      const rnz = faceUnit[tIdx * 3 + 2];
      const incident = posBucket.get(qKey(p));
      let sx = 0;
      let sy = 0;
      let sz = 0;
      if (incident) {
        for (let j = 0; j < incident.length; j++) {
          const it = incident[j];
          const itTag = tris[it].surfaceTag ?? 0;
          const tagCosThresh = itTag === surfaceTag ? cosThresh : 0.86;
          const dot =
            rnx * faceUnit[it * 3] +
            rny * faceUnit[it * 3 + 1] +
            rnz * faceUnit[it * 3 + 2];
          if (dot >= tagCosThresh) {
            sx += faceW[it * 3];
            sy += faceW[it * 3 + 1];
            sz += faceW[it * 3 + 2];
          }
        }
      }
      const nl = Math.hypot(sx, sy, sz);
      nx = nl > 1e-8 ? sx / nl : rnx;
      ny = nl > 1e-8 ? sy / nl : rny;
      nz = nl > 1e-8 ? sz / nl : rnz;
    }

    const pk = qKey(p);
    const dedupKey = `${pk}|${group}|${surfaceTag}|${Math.round(nx * 40)}_${Math.round(ny * 40)}_${Math.round(nz * 40)}`;
    const ex = vertDedup.get(dedupKey);
    if (ex !== undefined) return ex;

    const vIdx = positionsArr.length / 3;
    vertDedup.set(dedupKey, vIdx);

    const [xMm, yMm, zMm] = p;
    const ax = Math.abs(xMm);
    positionsArr.push(xMm, yMm, zMm);
    normalsArr.push(nx, ny, nz);

    let col = skinBaseLin;
    const isCollarBlend = yMm > cfg.collarBlendY && ax < cfg.collarBlendMaxX;
    if (surfaceTag === 2) {
      // Sculpted mesh-integrated 3D nail plate (natural pearly-rose sheen)
      const tipSheen = group === 3 ? smoothstep(-0.2, -0.85, nz) * 0.14 : smoothstep(0.45, 0.96, ny) * 0.14;
      col = mixRgb(skinBaseLin, nailLin, 0.88);
      col = mixRgb(col, hexLin('#fff4ef'), tipSheen);
    } else if (surfaceTag === 1) {
      // Recessed U-contour nail sulcus / cuticle shadow trough
      col = mixRgb(skinWarmLin, nailGrooveLin, 0.72);
    } else if (!isNeckWeld && !isCollarBlend) {
      if (ny > 0.35 && nz > 0.05) {
        col = mixRgb(col, skinLitLin, smoothstep(0.35, 0.92, ny) * 0.16);
      }
      if (nz < -0.22) {
        col = mixRgb(col, skinShadeLin, smoothstep(-0.22, -0.92, nz) * 0.14);
      }
      if (group === 3 && yMm < cfg.handBlushMaxY) {
        const tipT = smoothstep(cfg.handBlushMaxY, cfg.handBlushTipY, yMm);
        col = mixRgb(col, skinBlushLin, tipT * 0.14);
        if (cfg.variant !== 'kira' && nz < -0.35 && yMm < cfg.handNailMaxY) {
          col = mixRgb(col, nailLin, smoothstep(cfg.handNailMaxY, cfg.handBlushTipY, yMm) * 0.25);
        }
      } else if (cfg.variant !== 'kira' && group === 5 && zMm > cfg.toeNailMinZ && ny > 0.35) {
        col = mixRgb(col, nailLin, smoothstep(cfg.toeNailMinZ, cfg.toeNailMaxZ, zMm) * 0.24);
      } else if (group === 4 && Math.abs(yMm - cfg.kneeFlushY) < 28 && nz > 0.45) {
        const kneeFlush = Math.exp(-Math.pow((yMm - cfg.kneeFlushY) / 18, 2));
        col = mixRgb(col, skinBlushLin, kneeFlush * 0.12);
      } else if (group === 1) {
        const clavicleFlush =
          Math.exp(-Math.pow((yMm - cfg.clavicleFlushY) / 14, 2)) *
          smoothstep(106, 24, ax) *
          smoothstep(8, 62, zMm);
        const chestPeakLit =
          Math.exp(-Math.pow((yMm - cfg.chestPeakY) / 22, 2)) *
          smoothstep(138, 34, ax) *
          smoothstep(cfg.chestPeakZMin, cfg.chestPeakZMin + 55, zMm);
        col = mixRgb(col, skinWarmLin, clavicleFlush * 0.18);
        col = mixRgb(col, skinLitLin, chestPeakLit * 0.15);
      }
      if (yMm > cfg.collarFadeY && ax < cfg.collarBlendMaxX + 2) {
        col = mixRgb(skinBaseLin, col, smoothstep(cfg.neckWeldY, cfg.collarFadeY, yMm));
      }
    }
    paintedArr.push(col[0], col[1], col[2]);

    const underChestAO =
      Math.exp(-Math.pow((yMm - cfg.underChestAOY) / 15, 2)) *
      smoothstep(135, 22, ax) *
      smoothstep(15, 118, zMm) *
      (cfg.variant === 'female' || cfg.variant === 'kira' ? 0.11 : 0.04);
    const underGluteAO =
      Math.exp(-Math.pow((yMm - cfg.underGluteAOY) / 18, 2)) *
      smoothstep(155, 24, ax) *
      smoothstep(-30, -108, zMm) *
      0.11;
    const armpitAO =
      Math.exp(-Math.pow((yMm - cfg.armpitAOY) / 22, 2)) *
      Math.exp(-Math.pow((ax - cfg.armpitAOX) / 20, 2)) *
      0.08;
    const innerCrotchAO =
      Math.exp(-Math.pow((yMm - cfg.innerCrotchAOY) / 24, 2)) *
      smoothstep(54, 8, ax) *
      0.10;
    const nailGrooveAO = surfaceTag === 1 ? 0.12 : 0.0;
    const ao =
      isNeckWeld || isCollarBlend
        ? 0.96
        : clamp(
            0.96 +
              ny * 0.03 -
              underChestAO -
              underGluteAO -
              armpitAO -
              innerCrotchAO -
              nailGrooveAO,
            0.72,
            1.0,
          );

    const edgeRim = clamp01(1 - Math.abs(nz));
    const dogShade =
      surfaceTag === 1
        ? 0.34
        : surfaceTag === 2
          ? 0.97
          : clamp(0.95 * (1 - edgeRim * 0.24) * ao, 0.08, 0.96);
    dogArr.push(dogShade, dogShade * 0.98, dogShade * 0.96);

    const zc =
      surfaceTag === 2
        ? hexLin('#fef08a')
        : surfaceTag === 1
          ? hexLin('#b45309')
          : (zonePalette[group] ?? skinBaseLin);
    zoneArr.push(zc[0] * ao, zc[1] * ao, zc[2] * ao);

    bodyTmp[0] = 0;
    bodyTmp[1] = 0;
    bodyTmp[2] = 0;
    bodyTmp[3] = 0;
    fingerTmp[0] = 0;
    fingerTmp[1] = 0;
    fingerTmp[2] = 0;
    fingerTmp[3] = 0;
    assignRig(xMm, yMm, zMm, group, bodyTmp, fingerTmp);

    bodyRigArr.push(bodyTmp[0], bodyTmp[1], bodyTmp[2], bodyTmp[3]);
    fingerRigArr.push(fingerTmp[0], fingerTmp[1], fingerTmp[2], fingerTmp[3]);
    faceMouthArr.push(0, 0, 0, 0);
    faceEyeArr.push(0, 0, 0, ao);
    groupIdArr.push(group);

    return vIdx;
  };

  for (let t = 0; t < triCount; t++) {
    const tr = tris[t];
    const st = tr.surfaceTag ?? 0;
    indices[t * 3] = emitCorner(tr.a, t, tr.group, st);
    indices[t * 3 + 1] = emitCorner(tr.b, t, tr.group, st);
    indices[t * 3 + 2] = emitCorner(tr.c, t, tr.group, st);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionsArr, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normalsArr, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(paintedArr, 3));
  geometry.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(bodyRigArr, 4));
  geometry.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(fingerRigArr, 4));
  geometry.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(faceMouthArr, 4));
  geometry.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(faceEyeArr, 4));
  geometry.setAttribute('aGroupId', new THREE.Float32BufferAttribute(groupIdArr, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    dogColors: new Float32Array(dogArr),
    zoneColors: new Float32Array(zoneArr),
  };
}

// ============================================================================
// 3. UNIVERSAL 80-BONE GPU SKELETON & SKIN WEIGHTS
// ============================================================================
function buildMannequinSkeleton80(layout: ProceduralV2BoneLayout) {
  const bones: THREE.Bone[] = [];
  const boneIndexByName: Record<string, number> = {};
  const worldPositions: THREE.Vector3[] = [];

  const addBone = (
    name: string,
    parentName: string | null,
    wx: number,
    wy: number,
    wz: number,
  ) => {
    const bone = new THREE.Bone();
    bone.name = name;
    const worldPos = new THREE.Vector3(wx, wy, wz);
    const idx = bones.length;
    bones.push(bone);
    boneIndexByName[name] = idx;
    worldPositions.push(worldPos);

    if (parentName !== null) {
      const pIdx = boneIndexByName[parentName];
      bones[pIdx].add(bone);
      bone.position.copy(worldPos).sub(worldPositions[pIdx]);
    } else {
      bone.position.copy(worldPos);
    }
  };

  addBone('root', null, 0, 0, 0);
  addBone('hips', 'root', ...layout.hips);
  addBone('pelvisCenter', 'hips', ...layout.pelvisCenter);
  addBone('spine', 'hips', ...layout.spine);
  addBone('spine1', 'spine', ...layout.spine1);
  addBone('chest', 'spine1', ...layout.chest);
  addBone('neck', 'chest', ...layout.neck);
  addBone('head', 'neck', ...layout.head);
  addBone('jaw', 'head', ...layout.jaw);
  addBone('eye_L', 'head', ...layout.eyeL);
  addBone('eye_R', 'head', ...layout.eyeR);
  addBone('eyelidUp_L', 'head', ...layout.eyelidUpL);
  addBone('eyelidUp_R', 'head', ...layout.eyelidUpR);
  addBone('eyelidLo_L', 'head', ...layout.eyelidLoL);
  addBone('eyelidLo_R', 'head', ...layout.eyelidLoR);
  addBone('upperLip', 'head', ...layout.upperLip);
  addBone('lowerLip', 'jaw', ...layout.lowerLip);
  addBone('mouthCorner_L', 'head', ...layout.mouthCornerL);
  addBone('mouthCorner_R', 'head', ...layout.mouthCornerR);
  addBone('crown', 'head', ...layout.crown);
  addBone('hairBack_mid', 'head', ...layout.hairBackMid);
  addBone('hairBack_tip', 'hairBack_mid', ...layout.hairBackTip);

  for (const [sfx, clav, sh, el, wr, fingers] of [
    ['L', layout.clavicleL, layout.shoulderL, layout.elbowL, layout.wristL, layout.fingersL],
    ['R', layout.clavicleR, layout.shoulderR, layout.elbowR, layout.wristR, layout.fingersR],
  ] as const) {
    addBone(`clavicle_${sfx}`, 'chest', ...clav);
    addBone(`upperArm_${sfx}`, `clavicle_${sfx}`, ...sh);
    addBone(`forearm_${sfx}`, `upperArm_${sfx}`, ...el);
    addBone(`hand_${sfx}`, `forearm_${sfx}`, ...wr);
    for (const f of fingers) {
      addBone(`${f.name}1_${sfx}`, `hand_${sfx}`, ...f.mcp);
      addBone(`${f.name}2_${sfx}`, `${f.name}1_${sfx}`, ...f.pip);
      addBone(`${f.name}3_${sfx}`, `${f.name}2_${sfx}`, ...f.dip);
    }
  }

  for (const [sfx, th, shn, ft, hl, tb] of [
    ['L', layout.thighL, layout.shinL, layout.footL, layout.heelL, layout.toeBaseL],
    ['R', layout.thighR, layout.shinR, layout.footR, layout.heelR, layout.toeBaseR],
  ] as const) {
    addBone(`thigh_${sfx}`, 'hips', ...th);
    addBone(`shin_${sfx}`, `thigh_${sfx}`, ...shn);
    addBone(`foot_${sfx}`, `shin_${sfx}`, ...ft);
    addBone(`heel_${sfx}`, `foot_${sfx}`, ...hl);
    addBone(`toeBase_${sfx}`, `foot_${sfx}`, ...tb);
    for (let t = 1; t <= 5; t++) {
      const offsetX = (t - 3) * 0.012;
      addBone(`toe${t}_${sfx}`, `toeBase_${sfx}`, tb[0] + offsetX, 0.015, tb[2] + 0.025);
    }
  }

  bones[0].updateMatrixWorld(true);
  const restTransforms = bones.map((b) => ({
    pos: b.position.clone(),
    quat: b.quaternion.clone(),
  }));

  return { bones, boneIndexByName, restTransforms };
}

function projectAlongSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy || 1;
  return clamp01(((px - ax) * dx + (py - ay) * dy) / lenSq);
}

function computeMannequinSkinWeightsMm(
  geomMm: THREE.BufferGeometry,
  layerId: MannequinLayerId,
  boneMap: Record<string, number>,
  cfg: VariantSkinCfg,
): { skinIndex: Uint16Array; skinWeight: Float32Array } {
  const pos = geomMm.getAttribute('position') as THREE.BufferAttribute;
  const aBodyRig = geomMm.getAttribute('aBodyRig') as THREE.BufferAttribute | undefined;
  const aFingerRig = geomMm.getAttribute('aFingerRig') as THREE.BufferAttribute | undefined;
  const aFaceMouthRig = geomMm.getAttribute('aFaceMouthRig') as THREE.BufferAttribute | undefined;
  const aFaceEyeRig = geomMm.getAttribute('aFaceEyeRig') as THREE.BufferAttribute | undefined;

  const vCount = pos.count;
  const skinIndex = new Uint16Array(vCount * 4);
  const skinWeight = new Float32Array(vCount * 4);
  if (vCount === 0) return { skinIndex, skinWeight };

  const b = (name: string) => boneMap[name] ?? 0;
  const M = cfg.metrics;
  const shX = M.shoulderPt[0];
  const shY = M.shoulderPt[1];
  const elX = M.elbowPt[0];
  const elY = M.elbowPt[1];
  const wrX = M.wristPt[0];
  const wrY = M.wristPt[1];
  const pmX = M.palmCenter[0];
  const pmY = M.palmCenter[1];

  for (let i = 0; i < vCount; i++) {
    const xMm = pos.getX(i);
    const yMm = pos.getY(i);
    const zMm = pos.getZ(i);
    const sfx = xMm < 0 ? 'L' : 'R';

    const armSide = aBodyRig ? aBodyRig.getX(i) : 0;
    const armW = aBodyRig ? aBodyRig.getY(i) : 0;
    const legSide = aBodyRig ? aBodyRig.getZ(i) : 0;
    const upperLegW = aBodyRig ? aBodyRig.getW(i) : 0;

    const lowerLegW = aFingerRig ? aFingerRig.getX(i) : 0;
    const fingerId = aFingerRig ? aFingerRig.getY(i) : 0;
    const fingerCurlW = aFingerRig ? aFingerRig.getZ(i) : 0;
    const irisTrackW = aFingerRig ? aFingerRig.getW(i) : 0;

    const jawW = aFaceMouthRig ? aFaceMouthRig.getX(i) : 0;
    const upperLipW = aFaceMouthRig ? aFaceMouthRig.getY(i) : 0;
    const lowerLipW = aFaceMouthRig ? aFaceMouthRig.getZ(i) : 0;
    const mouthCornerSide = aFaceMouthRig ? aFaceMouthRig.getW(i) : 0;

    const mouthCavW = aFaceEyeRig ? aFaceEyeRig.getX(i) : 0;
    const upperLidW = aFaceEyeRig ? aFaceEyeRig.getY(i) : 0;
    const lowerLidW = aFaceEyeRig ? aFaceEyeRig.getZ(i) : 0;

    const slots: Array<{ bone: number; weight: number }> = [];
    const addW = (boneIdx: number, w: number) => {
      if (w <= 0.0005) return;
      for (const s of slots) {
        if (s.bone === boneIdx) {
          s.weight += w;
          return;
        }
      }
      slots.push({ bone: boneIdx, weight: w });
    };

    if (layerId === 'headFace') {
      if (irisTrackW > 0.01) {
        addW(b(`eye_${sfx}`), irisTrackW);
        addW(b('head'), Math.max(0, 1 - irisTrackW));
      } else if (upperLidW > 0.01) {
        addW(b(`eyelidUp_${sfx}`), upperLidW);
        addW(b('head'), Math.max(0, 1 - upperLidW));
      } else if (lowerLidW > 0.01) {
        addW(b(`eyelidLo_${sfx}`), lowerLidW);
        addW(b('head'), Math.max(0, 1 - lowerLidW));
      } else if (Math.abs(mouthCornerSide) > 0.01) {
        const cw = clamp01(Math.abs(mouthCornerSide));
        addW(b(`mouthCorner_${mouthCornerSide < 0 ? 'L' : 'R'}`), cw);
        addW(b('head'), Math.max(0, 1 - cw));
      } else if (lowerLipW > 0.01) {
        addW(b('lowerLip'), lowerLipW);
        addW(b('jaw'), Math.max(0, 1 - lowerLipW));
      } else if (upperLipW > 0.01) {
        addW(b('upperLip'), upperLipW);
        addW(b('head'), Math.max(0, 1 - upperLipW));
      } else if (jawW > 0.01 || mouthCavW > 0.01) {
        const jw = clamp01(Math.max(jawW, mouthCavW * 0.72));
        addW(b('jaw'), jw);
        addW(b('head'), Math.max(0, 1 - jw));
      } else {
        // Exact 1:1 skinning parity at neck weld (`Y = cfg.neckWeldY`)
        const headT = smoothstep(cfg.neckWeldY + 2, cfg.headFullY, yMm);
        const chestT =
          smoothstep(cfg.neckWeldY + 8, cfg.neckWeldY - 6, yMm) * 0.14;
        addW(b('head'), headT);
        addW(b('neck'), Math.max(0, 1 - headT - chestT));
        addW(b('chest'), chestT);
      }
    } else if (Math.abs(armSide) > 0.5 && armW > 0.001) {
      const sideTag = armSide < 0 ? 'L' : 'R';
      if (fingerId >= 1 && fingerId <= 5 && fingerCurlW > 0.01) {
        const fname = FINGER_NAMES[Math.round(fingerId) - 1] ?? 'index';
        const t = clamp01(fingerCurlW);
        if (t < 0.34) {
          addW(b(`hand_${sideTag}`), 1 - t / 0.34);
          addW(b(`${fname}1_${sideTag}`), t / 0.34);
        } else if (t < 0.68) {
          const u = (t - 0.34) / 0.34;
          addW(b(`${fname}1_${sideTag}`), 1 - u);
          addW(b(`${fname}2_${sideTag}`), u);
        } else {
          const u = (t - 0.68) / 0.32;
          addW(b(`${fname}2_${sideTag}`), 1 - u);
          addW(b(`${fname}3_${sideTag}`), u);
        }
      } else {
        const ax = Math.abs(xMm);
        const uDx = elX - shX;
        const uDy = elY - shY;
        const uLenSq = uDx * uDx + uDy * uDy || 1;
        // Unclamped axial projection along the 38° A-pose humerus so chest -> clavicle -> upperArm transitions C1-smoothly across the glenoid!
        const sUpperRaw = ((ax - shX) * uDx + (yMm - shY) * uDy) / uLenSq;
        const sUpper = clamp01(sUpperRaw);
        const sFore = projectAlongSegment2D(ax, yMm, elX, elY, wrX, wrY);
        const sPalm = projectAlongSegment2D(ax, yMm, wrX, wrY, pmX, pmY);

        if (sUpperRaw < 0.44) {
          // 1650v-style biomechanical clavicle + deltoid glenoid transition:
          // Smoothly distributes chest -> clavicle -> upperArm over acromion & axilla with ZERO step discontinuity
          const uArm = smoothstep(-0.18, 0.36, sUpperRaw) * armW;
          const clavEnv =
            smoothstep(-0.34, -0.04, sUpperRaw) *
            (1 - smoothstep(0.06, 0.36, sUpperRaw)) *
            smoothstep(cfg.armpitY - 2, cfg.armBlendTopY, yMm);
          const clavW = clavEnv * 0.42 * armW;
          const chestW = Math.max(0, 1 - uArm - clavW);
          addW(b('chest'), chestW);
          addW(b(`clavicle_${sideTag}`), clavW);
          addW(b(`upperArm_${sideTag}`), uArm);
        } else if (sUpper < 0.84) {
          addW(b(`upperArm_${sideTag}`), armW);
          addW(b('chest'), 1 - armW);
        } else if (sFore < 0.18) {
          const u = smoothstep(0.84, 1.0, sUpper) * 0.5 + smoothstep(0.0, 0.18, sFore) * 0.5;
          addW(b(`upperArm_${sideTag}`), 1 - u);
          addW(b(`forearm_${sideTag}`), u);
        } else if (sFore < 0.86) {
          addW(b(`forearm_${sideTag}`), 1.0);
        } else {
          const u = smoothstep(0.86, 1.0, sFore) * 0.5 + smoothstep(0.0, 0.32, sPalm) * 0.5;
          addW(b(`forearm_${sideTag}`), 1 - clamp01(u));
          addW(b(`hand_${sideTag}`), clamp01(u));
        }
      }
    } else if (Math.abs(legSide) > 0.5 && upperLegW > 0.001) {
      const sideTag = legSide < 0 ? 'L' : 'R';
      if (yMm < 58 && zMm > 42) {
        const toeT = smoothstep(54, 20, yMm) * smoothstep(42, 92, zMm);
        addW(b(`foot_${sideTag}`), 1 - toeT);
        addW(b(`toeBase_${sideTag}`), toeT);
      } else if (lowerLegW > 0.01) {
        const ankleT = smoothstep(126, 74, yMm);
        const shinW = lowerLegW * (1 - ankleT);
        const footW = lowerLegW * ankleT;
        const thighW = Math.max(0, upperLegW - lowerLegW);
        const hipsW = Math.max(0, 1 - upperLegW);
        addW(b('hips'), hipsW);
        addW(b(`thigh_${sideTag}`), thighW);
        addW(b(`shin_${sideTag}`), shinW);
        addW(b(`foot_${sideTag}`), footW);
      } else {
        addW(b(`thigh_${sideTag}`), upperLegW);
        addW(b('hips'), Math.max(0, 1 - upperLegW));
      }
    } else {
      if (yMm >= cfg.neckWeldY - 2) {
        const headT = smoothstep(cfg.neckWeldY + 2, cfg.headFullY, yMm);
        const chestT =
          smoothstep(cfg.neckWeldY + 8, cfg.neckWeldY - 6, yMm) * 0.14;
        addW(b('head'), headT);
        addW(b('neck'), Math.max(0, 1 - headT - chestT));
        addW(b('chest'), chestT);
      } else if (yMm >= cfg.neckStartY) {
        const t = smoothstep(cfg.neckStartY + 18, cfg.neckWeldY, yMm);
        const neckW = t * 0.86;
        addW(b('neck'), neckW);
        addW(b('chest'), 1 - neckW);
      } else if (yMm >= cfg.chestMinY) {
        const t = smoothstep(cfg.chestMinY, cfg.neckStartY - 12, yMm);
        const clavTorso =
          yMm > cfg.armpitY + 24 && yMm < cfg.neckWeldY - 16
            ? smoothstep(56, cfg.armCollarW, Math.abs(xMm)) *
              smoothstep(cfg.armpitY + 24, cfg.armBlendTopY, yMm) *
              0.22
            : 0;
        addW(b(`clavicle_${sfx}`), clavTorso);
        addW(b('chest'), Math.max(0, t - clavTorso * 0.5));
        addW(b('spine1'), Math.max(0, 1 - t - clavTorso * 0.5));
      } else if (yMm >= cfg.spine1MinY) {
        const t = smoothstep(cfg.spine1MinY, cfg.chestMinY, yMm);
        addW(b('spine1'), t);
        addW(b('spine'), 1 - t);
      } else if (yMm >= cfg.spineMinY) {
        const t = smoothstep(cfg.spineMinY, cfg.spine1MinY, yMm);
        addW(b('spine'), t);
        addW(b('hips'), 1 - t);
      } else {
        addW(b('hips'), 1.0);
      }
    }

    slots.sort((a, c) => c.weight - a.weight);
    while (slots.length < 4) slots.push({ bone: 0, weight: 0 });
    const sum = slots[0].weight + slots[1].weight + slots[2].weight + slots[3].weight || 1;
    const i4 = i * 4;
    skinIndex[i4] = slots[0].bone;
    skinIndex[i4 + 1] = slots[1].bone;
    skinIndex[i4 + 2] = slots[2].bone;
    skinIndex[i4 + 3] = slots[3].bone;
    skinWeight[i4] = slots[0].weight / sum;
    skinWeight[i4 + 1] = slots[1].weight / sum;
    skinWeight[i4 + 2] = slots[2].weight / sum;
    skinWeight[i4 + 3] = slots[3].weight / sum;
  }

  return { skinIndex, skinWeight };
}

// ============================================================================
// 4. CEL-PAINTERLY ANIME SHADER + CRISP PER-PIXEL SHEET-1 BANDEAU & BRIEFS
// ============================================================================
interface MannequinShaderUniforms {
  uKeyLightDir: { value: THREE.Vector3 };
  uShadowStrength: { value: number };
  uCelMode: { value: number };
  uShowBandeau: { value: number };
  uBioLayer: { value: number };
  uIsMale: { value: number };
  uIsDante: { value: number };
  uIsKira: { value: number };
  uArmLiftL: { value: number };
  uArmLiftR: { value: number };
  uArmTposeL: { value: number };
  uArmTposeR: { value: number };
  uArmThetaL: { value: number };
  uArmThetaR: { value: number };
  uElbowFlexL: { value: number };
  uElbowFlexR: { value: number };
  uQuadLoadL: { value: number };
  uQuadLoadR: { value: number };
  uCalfLoadL: { value: number };
  uCalfLoadR: { value: number };
  uKneeFlexL: { value: number };
  uKneeFlexR: { value: number };
  uHipFlexL: { value: number };
  uHipFlexR: { value: number };
  uFingerCurl: { value: number };
}

function createMannequinCelMaterial(
  layerId: MannequinLayerId,
  variant: MannequinVariant,
): THREE.MeshStandardMaterial {
  const isBody = layerId === 'bodySkin';
  const isHair = layerId === 'blondeHair';
  const isKira = variant === 'kira';
  const isDante = variant === 'dante';
  const isMale = variant === 'male' || isDante;
  const isDarkCloth =
    layerId === 'flipFlops' ||
    (variant === 'female' && layerId === 'gymTop') ||
    (isDante && layerId === 'gymTop');
  const isKiraTealTop = isKira && layerId === 'gymTop';
  const isWhiteCloth = variant === 'male' && layerId === 'gymTop';
  const isSweatpants = layerId === 'sweatpants';
  const isBioActive = isBody || layerId === 'gymTop' || isSweatpants;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: isHair ? (isMale || isKira ? 0.64 : 0.62) : layerId === 'flipFlops' ? 0.72 : 0.94,
    metalness: 0.0,
    envMapIntensity: isHair ? (isMale ? 0.16 : isKira ? 0.22 : 0.24) : 0.10,
    side: THREE.FrontSide,
  });

  const customUniforms: MannequinShaderUniforms = {
    uKeyLightDir: { value: new THREE.Vector3(-0.48, 0.52, 0.71).normalize() },
    uShadowStrength: { value: 1.0 },
    uCelMode: { value: 1.0 },
    uShowBandeau: { value: layerId === 'bodySkin' ? 1.0 : 0.0 },
    uBioLayer: { value: isBioActive ? 1.0 : 0.0 },
    uIsMale: { value: isMale ? 1.0 : 0.0 },
    uIsDante: { value: isDante ? 1.0 : 0.0 },
    uIsKira: { value: isKira ? 1.0 : 0.0 },
    uArmLiftL: { value: 0.0 },
    uArmLiftR: { value: 0.0 },
    uArmTposeL: { value: 0.0 },
    uArmTposeR: { value: 0.0 },
    uArmThetaL: { value: 0.0 },
    uArmThetaR: { value: 0.0 },
    uElbowFlexL: { value: 0.0 },
    uElbowFlexR: { value: 0.0 },
    uQuadLoadL: { value: 0.0 },
    uQuadLoadR: { value: 0.0 },
    uCalfLoadL: { value: 0.0 },
    uCalfLoadR: { value: 0.0 },
    uKneeFlexL: { value: 0.0 },
    uKneeFlexR: { value: 0.0 },
    uHipFlexL: { value: 0.0 },
    uHipFlexR: { value: 0.0 },
    uFingerCurl: { value: 0.0 },
  };
  mat.userData.mannequinUniforms = customUniforms;

  const bodyUnderwearBlock = isMale
    ? `
          if (uShowBandeau > 0.5 && vGroupId < 1.45) {
            float ax = abs(vRestPosMm.x);
            float y = vRestPosMm.y;
            float z = vRestPosMm.z;
            float frontBias = smoothstep(-25.0, 45.0, z);

            // Male athletic boxer-briefs (ZERO chest bandeau -> bare pectoral anatomy visible!)
            float briefTop = ${isDante ? '1028.0' : '994.0'} - 16.0 * frontBias * (1.0 - smoothstep(0.0, 118.0, ax));
            float legCutFront = ${isDante ? '884.0' : '852.0'} + 48.0 * smoothstep(26.0, 154.0, ax);
            float legCutBack = ${isDante ? '888.0' : '856.0'} + 42.0 * smoothstep(38.0, 158.0, ax);
            float briefBot = mix(legCutBack, legCutFront, frontBias);
            float inBriefY = smoothstep(briefBot - 1.8, briefBot + 1.8, y) * (1.0 - smoothstep(briefTop - 1.8, briefTop + 1.8, y));
            float briefMask = inBriefY * (1.0 - smoothstep(166.0, 178.0, ax));
            float briefHem = (
              exp(-pow((y - briefTop) / 2.2, 2.0)) +
              exp(-pow((y - briefBot) / 2.2, 2.0)) * smoothstep(${isDante ? '878.0, 892.0' : '848.0, 862.0'}, y)
            ) * (1.0 - smoothstep(166.0, 178.0, ax));

            fabricMask = clamp(briefMask, 0.0, 1.0);
            hemLine = clamp(briefHem, 0.0, 1.0);
            vec3 briefColLin = ${isDante ? 'vec3(0.14, 0.16, 0.21)' : 'vec3(0.88, 0.90, 0.94)'};
            purePaint = mix(purePaint, briefColLin, fabricMask);
            purePaint *= (1.0 - hemLine * 0.11);
          }
          `
    : `
          if (uShowBandeau > 0.5 && vGroupId < 1.45) {
            float ax = abs(vRestPosMm.x);
            float y = vRestPosMm.y;
            float z = vRestPosMm.z;
            float frontBias = smoothstep(-25.0, 45.0, z);

            // 1. Crisp Vertical Sheet-1 White Bandeau (wraps cleanly around bust & back, strictly off arms!)
            float bandTop = mix(${isKira ? '1268.0, 1286.0' : '1278.0, 1302.0'}, frontBias) - 4.0 * smoothstep(24.0, 118.0, ax);
            float bandBot = mix(${isKira ? '1188.0, 1182.0' : '1198.0, 1192.0'}, frontBias) + 2.0 * smoothstep(55.0, 122.0, ax);
            float inBandY = smoothstep(bandBot - 1.6, bandBot + 1.6, y) * (1.0 - smoothstep(bandTop - 1.6, bandTop + 1.6, y));
            float inBandX = 1.0 - smoothstep(${isKira ? '122.0, 128.0' : '126.0, 132.0'}, ax);
            float bandMask = inBandY * inBandX;
            float bandHem = (
              exp(-pow((y - bandTop) / 2.2, 2.0)) +
              exp(-pow((y - bandBot) / 2.2, 2.0))
            ) * inBandX;

            // 2. Crisp Vertical Sheet-1 White Briefs (clean V-dip athletic cut)
            float briefTop = ${isKira ? '948.0' : '958.0'} - 20.0 * frontBias * (1.0 - smoothstep(0.0, 105.0, ax));
            float legCutFront = ${isKira ? '828.0' : '838.0'} + 90.0 * smoothstep(22.0, 148.0, ax);
            float legCutBack = ${isKira ? '830.0' : '840.0'} + 72.0 * smoothstep(38.0, 155.0, ax);
            float briefBot = mix(legCutBack, legCutFront, frontBias);
            float inBriefY = smoothstep(briefBot - 1.8, briefBot + 1.8, y) * (1.0 - smoothstep(briefTop - 1.8, briefTop + 1.8, y));
            float briefMask = inBriefY * (1.0 - smoothstep(168.0, 178.0, ax));
            float briefHem = (
              exp(-pow((y - briefTop) / 2.2, 2.0)) +
              exp(-pow((y - briefBot) / 2.2, 2.0)) * smoothstep(${isKira ? '826.0, 838.0' : '836.0, 848.0'}, y)
            ) * (1.0 - smoothstep(168.0, 178.0, ax));

            fabricMask = clamp(max(bandMask, briefMask), 0.0, 1.0);
            hemLine = clamp(max(bandHem, briefHem), 0.0, 1.0);
            vec3 whiteClothLin = vec3(0.91, 0.915, 0.945);
            purePaint = mix(purePaint, whiteClothLin, fabricMask);
            purePaint *= (1.0 - hemLine * 0.09);
          }
          `;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKeyLightDir = customUniforms.uKeyLightDir;
    shader.uniforms.uShadowStrength = customUniforms.uShadowStrength;
    shader.uniforms.uCelMode = customUniforms.uCelMode;
    shader.uniforms.uShowBandeau = customUniforms.uShowBandeau;
    shader.uniforms.uBioLayer = customUniforms.uBioLayer;
    shader.uniforms.uIsMale = customUniforms.uIsMale;
    shader.uniforms.uIsDante = customUniforms.uIsDante;
    shader.uniforms.uIsKira = customUniforms.uIsKira;
    shader.uniforms.uArmLiftL = customUniforms.uArmLiftL;
    shader.uniforms.uArmLiftR = customUniforms.uArmLiftR;
    shader.uniforms.uArmTposeL = customUniforms.uArmTposeL;
    shader.uniforms.uArmTposeR = customUniforms.uArmTposeR;
    shader.uniforms.uArmThetaL = customUniforms.uArmThetaL;
    shader.uniforms.uArmThetaR = customUniforms.uArmThetaR;
    shader.uniforms.uElbowFlexL = customUniforms.uElbowFlexL;
    shader.uniforms.uElbowFlexR = customUniforms.uElbowFlexR;
    shader.uniforms.uQuadLoadL = customUniforms.uQuadLoadL;
    shader.uniforms.uQuadLoadR = customUniforms.uQuadLoadR;
    shader.uniforms.uCalfLoadL = customUniforms.uCalfLoadL;
    shader.uniforms.uCalfLoadR = customUniforms.uCalfLoadR;
    shader.uniforms.uKneeFlexL = customUniforms.uKneeFlexL;
    shader.uniforms.uKneeFlexR = customUniforms.uKneeFlexR;
    shader.uniforms.uHipFlexL = customUniforms.uHipFlexL;
    shader.uniforms.uHipFlexR = customUniforms.uHipFlexR;
    shader.uniforms.uFingerCurl = customUniforms.uFingerCurl;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uBioLayer;
        uniform float uIsMale;
        uniform float uIsDante;
        uniform float uIsKira;
        uniform float uArmLiftL;
        uniform float uArmLiftR;
        uniform float uArmTposeL;
        uniform float uArmTposeR;
        uniform float uArmThetaL;
        uniform float uArmThetaR;
        uniform float uElbowFlexL;
        uniform float uElbowFlexR;
        uniform float uQuadLoadL;
        uniform float uQuadLoadR;
        uniform float uCalfLoadL;
        uniform float uCalfLoadR;
        uniform float uKneeFlexL;
        uniform float uKneeFlexR;
        uniform float uHipFlexL;
        uniform float uHipFlexR;
        uniform float uFingerCurl;
        attribute float aVertexAO;
        attribute vec3 aRestPosMm;
        attribute float aGroupId;
        attribute float aShoulderW;
        varying float vVertexAO;
        varying vec3 vRestPosMm;
        varying float vGroupId;
        varying vec3 vWorldNormalM;
        varying vec3 vWorldPosM;

        vec3 evalBiomechanicalOffsetMm(vec3 restMm, float grp) {
          vec3 off = vec3(0.0);
          float sideSign = restMm.x < 0.0 ? -1.0 : 1.0;
          float ax = abs(restMm.x);
          float y = restMm.y;
          float z = restMm.z;
          float isLeft = step(restMm.x, 0.0);

          float armLift = mix(uArmLiftR, uArmLiftL, isLeft);
          float armTpose = mix(uArmTposeR, uArmTposeL, isLeft);
          float armTheta = mix(uArmThetaR, uArmThetaL, isLeft);
          float elbFlex = mix(uElbowFlexR, uElbowFlexL, isLeft);
          float quadLoad = mix(uQuadLoadR, uQuadLoadL, isLeft);
          float calfLoad = mix(uCalfLoadR, uCalfLoadL, isLeft);
          float kneeFlex = mix(uKneeFlexR, uKneeFlexL, isLeft);
          float hipFlex = mix(uHipFlexR, uHipFlexL, isLeft);

          // 1. Exact Analytical LBS Shoulder/Axilla Volume Preservation + Post-LBS Deltoid Fullness (1650v style, 38° open A-pose bind!)
          float shX = mix(mix(mix(158.0, 152.0, uIsKira), 194.0, uIsMale), 196.0, uIsDante);
          float shY = mix(mix(mix(1326.0, 1316.0, uIsKira), 1388.0, uIsMale), 1424.0, uIsDante);
          float axY = mix(mix(mix(1278.0, 1266.0, uIsKira), 1326.0, uIsMale), 1368.0, uIsDante);
          float shW = clamp(aShoulderW, 0.0, 1.0);
          float absTheta = abs(armTheta);
          if (absTheta > 0.02 && grp < 2.5 && y > axY - 68.0 && y < shY + 66.0) {
            vec3 shPivot = vec3(sideSign * shX, shY, -9.0);
            vec3 dPiv = restMm - shPivot;
            float dLen = length(dPiv);
            float dLenEff = grp < 0.5 ? max(0.0, dLen - 6.0) : dLen;
            float shSphere = 1.0 - smoothstep(46.0, 118.0, dLenEff);
            // Exact LBS chordal-collapse inverse factor: 1 / ||(1-w)I + w R(theta)|| - 1 (works for BOTH raising & lowering!)
            float wT = 1.0 - shW;
            float cT = cos(clamp(absTheta, 0.0, 2.20));
            float lbsScale = sqrt(max(0.24, wT * wT + shW * shW + 2.0 * wT * shW * cT));
            float radialBoost = clamp((1.0 / lbsScale) - 1.0, 0.0, 0.72) * shSphere;
            off += vec3(dPiv.x, dPiv.y, dPiv.z * 0.78) * radialBoost;
            if (grp < 0.5 && dLen > 1.0) {
              off += normalize(dPiv) * (shSphere * clamp(absTheta / 1.10, 0.0, 1.0) * 1.8);
            }

            // Inverse-rotated post-LBS deltoid dome rounding + axillary unfold reserve (1650v style!)
            float raiseAmt = clamp(armTheta / 0.92, 0.0, 1.85);
            if (raiseAmt > 0.02) {
              float localAng = armTheta * clamp(shW * 1.12, 0.0, 1.0);
              float invAng = -sideSign * localAng;
              float ci = cos(invAng);
              float si = sin(invAng);
              float deltZone = exp(-pow((y - (shY + 4.0)) / 36.0, 2.0)) *
                               exp(-pow((ax - (shX + 12.0)) / 40.0, 2.0)) * min(1.35, raiseAmt);
              float deltPostX = sideSign * deltZone * mix(2.2, 3.8, uIsMale);
              float deltPostY = deltZone * mix(3.8, 5.6, uIsMale);
              off.x += deltPostX * ci - deltPostY * si;
              off.y += deltPostX * si + deltPostY * ci;

              // Axillary reserve unfolding: expands lat/pectoral fold smoothly under raised arm
              float axWeb = exp(-pow((y - (axY + 4.0)) / 28.0, 2.0)) *
                            exp(-pow((ax - (shX - 8.0)) / 30.0, 2.0)) * min(1.35, raiseAmt);
              float axPostY = -axWeb * mix(1.6, 2.4, uIsMale);
              float axPostX = sideSign * axWeb * mix(1.2, 2.0, uIsMale);
              off.x += axPostX * ci - axPostY * si;
              off.y += axPostX * si + axPostY * ci;
            }
          }

          // 2. Bicep & Elbow Olecranon Flexion Rounding (aligned to 38° open A-pose humerus!)
          if (elbFlex > 0.01 && (grp < 0.5 || (grp > 1.5 && grp < 2.5))) {
            float elX = mix(mix(mix(306.0, 294.0, uIsKira), 358.0, uIsMale), 368.0, uIsDante);
            float elY = mix(mix(mix(1136.0, 1126.0, uIsKira), 1178.0, uIsMale), 1210.0, uIsDante);
            float bicepX = mix(mix(mix(246.0, 236.0, uIsKira), 290.0, uIsMale), 298.0, uIsDante);
            float bicepY = mix(mix(mix(1214.0, 1204.0, uIsKira), 1264.0, uIsMale), 1296.0, uIsDante);
            float bicepDist = length(vec2((ax - bicepX) * 0.9, (y - bicepY) * 0.9));
            float bicepBand = exp(-pow(bicepDist / 52.0, 2.0));
            off.z += bicepBand * elbFlex * mix(3.6, 6.2, uIsMale) * smoothstep(-10.0, 18.0, z);
            float elbowDist = length(vec2(ax - elX, y - elY));
            float elbowBand = exp(-pow(elbowDist / 30.0, 2.0));
            off.z -= elbowBand * elbFlex * 3.4 * smoothstep(-4.0, -24.0, z);
          }

          // 3. Hip/Glute, Walking Quadriceps, Knee Patella & Gastrocnemius Calf Muscle Expansion (1650v gait!)
          if (grp < 0.5 || (grp > 3.5 && grp < 4.5) || (grp > 0.5 && grp < 1.5 && y < 1010.0)) {
            float hipY = mix(mix(885.0, 900.0, uIsMale), 934.0, uIsDante);
            float thighY = mix(mix(mix(685.0, 678.0, uIsKira), 705.0, uIsMale), 735.0, uIsDante);
            float kneeY = mix(mix(mix(482.0, 472.0, uIsKira), 500.0, uIsMale), 520.0, uIsDante);
            float calfY = mix(mix(mix(332.0, 325.0, uIsKira), 348.0, uIsMale), 362.0, uIsDante);

            float hipBand = exp(-pow((y - (hipY - 8.0)) / 42.0, 2.0)) * smoothstep(10.0, 36.0, ax);
            if (hipBand > 0.01 && abs(hipFlex) > 0.02) {
              float ext = max(0.0, hipFlex);
              float flex = max(0.0, -hipFlex);
              float backMask = smoothstep(-10.0, -45.0, z);
              float frontMask = smoothstep(8.0, 42.0, z);
              off.z -= hipBand * backMask * (ext * 6.0 + flex * 2.0);
              off.y += hipBand * backMask * ext * 2.4;
              off.z += hipBand * frontMask * flex * 3.6;
            }

            if (quadLoad > 0.02) {
              float quadBand = exp(-pow((y - thighY) / 88.0, 2.0)) * smoothstep(14.0, 42.0, ax);
              float frontQuad = smoothstep(-16.0, 24.0, z);
              float latQuad = smoothstep(mix(68.0, 78.0, uIsMale), mix(116.0, 134.0, uIsMale), ax);
              float q = quadBand * max(frontQuad, latQuad * 0.72) * quadLoad;
              off.z += q * mix(6.0, 7.8, uIsMale);
              off.x += sideSign * q * mix(3.2, 4.4, uIsMale);
            }

            if (kneeFlex > 0.04) {
              float kBand = exp(-pow((y - kneeY) / 30.0, 2.0)) * smoothstep(20.0, 46.0, ax);
              float patMask = smoothstep(8.0, 38.0, z);
              float popMask = smoothstep(-10.0, -38.0, z);
              off.z += kBand * patMask * sin(clamp(kneeFlex, 0.0, 1.6) * 0.5) * 5.0;
              off.z += kBand * popMask * sin(clamp(kneeFlex, 0.0, 1.6) * 0.5) * 3.0;
            }

            if (calfLoad > 0.02) {
              float calfBand = exp(-pow((y - calfY) / 60.0, 2.0)) * smoothstep(18.0, 42.0, ax);
              float backCalf = smoothstep(-8.0, -38.0, z);
              float c = calfBand * backCalf * calfLoad;
              off.z -= c * mix(5.0, 6.8, uIsMale);
              off.y += c * 2.4;
              off.x += sideSign * c * 2.2;
            }
          }

          // 4. Dorsal Knuckle Rounding During Finger Curl
          if (uFingerCurl > 0.02 && grp > 2.5 && grp < 3.5) {
            float mcpX = mix(mix(mix(468.0, 458.0, uIsKira), 540.0, uIsMale), 554.0, uIsDante);
            float mcpY = mix(mix(mix(938.0, 924.0, uIsKira), 960.0, uIsMale), 987.0, uIsDante);
            float knBand = exp(-pow(length(vec2(ax - mcpX, y - mcpY)) / 24.0, 2.0)) * smoothstep(-4.0, -18.0, z);
            off.z -= knBand * uFingerCurl * 1.8;
          }

          return off;
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vVertexAO = clamp(aVertexAO, 0.68, 1.0);
        vRestPosMm = aRestPosMm;
        vGroupId = aGroupId;
        if (uBioLayer > 0.5) {
          transformed += evalBiomechanicalOffsetMm(aRestPosMm, aGroupId) * 0.001;
        }`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosM = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormalM = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uKeyLightDir;
        uniform float uShadowStrength;
        uniform float uCelMode;
        uniform float uShowBandeau;
        varying float vVertexAO;
        varying vec3 vRestPosMm;
        varying float vGroupId;
        varying vec3 vWorldNormalM;
        varying vec3 vWorldPosM;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        if (uCelMode > 0.5) {
          vec3 Nw = normalize(vWorldNormalM);
          vec3 Lw = normalize(uKeyLightDir);
          vec3 Vw = normalize(cameraPosition - vWorldPosM);
          float ndotl = dot(Nw, Lw);
          float aoTerm = mix(1.0, vVertexAO, 0.62);

          vec3 purePaint = diffuseColor.rgb;
          float fabricMask = 0.0;
          float hemLine = 0.0;

          ${isBody ? bodyUnderwearBlock : ''}

          float celLit = smoothstep(-0.14, 0.18, ndotl + (aoTerm - 0.88) * 0.52);
          float terminator = smoothstep(-0.14, 0.04, ndotl) * (1.0 - smoothstep(0.04, 0.22, ndotl));

          vec3 skinShadowTint = vec3(0.81, 0.67, 0.66);
          vec3 clothShadowTint = vec3(0.76, 0.80, 0.89);
          ${
            isHair
              ? isMale
                ? `vec3 shadowTint = vec3(0.66, 0.54, 0.49);`
                : isKira
                  ? `vec3 shadowTint = vec3(0.68, 0.54, 0.50);`
                  : `vec3 shadowTint = vec3(0.76, 0.62, 0.45);`
              : isDarkCloth
                ? `vec3 shadowTint = vec3(0.62, 0.66, 0.78);`
                : isKiraTealTop
                  ? `vec3 shadowTint = vec3(0.66, 0.78, 0.86);`
                  : isWhiteCloth || isSweatpants
                    ? `vec3 shadowTint = vec3(0.72, 0.76, 0.86);`
                    : `vec3 shadowTint = mix(skinShadowTint, clothShadowTint, fabricMask);`
          }
          float shadowDepth = clamp(uShadowStrength * 0.34, 0.10, 0.52);

          vec3 celShadowCol = purePaint * mix(vec3(1.0), shadowTint, shadowDepth * 1.62);
          vec3 celCol = mix(celShadowCol, purePaint * ${isDarkCloth ? '1.08' : isKiraTealTop ? '1.04' : '1.01'}, celLit);

          vec3 warmTermCol = purePaint * ${
            isHair
              ? isMale
                ? 'vec3(1.02, 0.90, 0.82)'
                : isKira
                  ? 'vec3(1.06, 0.88, 0.78)'
                  : 'vec3(1.08, 0.90, 0.66)'
              : isDarkCloth || isWhiteCloth || isSweatpants || isKiraTealTop
                ? 'vec3(0.94, 0.98, 1.04)'
                : 'mix(vec3(1.05, 0.84, 0.74), vec3(0.95, 0.96, 1.02), fabricMask)'
          };
          celCol = mix(celCol, warmTermCol, terminator * 0.18);

          ${
            isHair
              ? isMale
                ? `
          // Natural matte-silk dark hair sheen without feminine blonde halo band
          vec3 Hw = normalize(Lw + Vw);
          float hairSpec = pow(max(0.0, dot(Nw, Hw)), 16.0);
          celCol += vec3(0.20, 0.15, 0.12) * smoothstep(0.36, 0.70, hairSpec) * 0.22;
          `
                : isKira
                  ? `
          // Rich warm chestnut-espresso satin highlight on Kira's short athletic bob
          vec3 Hw = normalize(Lw + Vw);
          float hairSpec = pow(max(0.0, dot(Nw, Hw)), 18.0);
          float specBand = smoothstep(0.34, 0.66, hairSpec) * smoothstep(-0.18, 0.35, Nw.y);
          celCol += vec3(0.55, 0.38, 0.30) * specBand * 0.30;
          `
                  : `
          // Glossy sunlit blonde anime angel-ring specular highlight
          vec3 Hw = normalize(Lw + Vw);
          float hairSpec = pow(max(0.0, dot(Nw, Hw)), 18.0);
          float specBand = smoothstep(0.32, 0.62, hairSpec) * smoothstep(-0.15, 0.35, Nw.y);
          celCol += vec3(1.0, 0.96, 0.82) * specBand * 0.24;
          `
              : isDarkCloth || isKiraTealTop || (isKira && isSweatpants)
                ? `
          // Crisp athletic performance jersey micro-sheen
          vec3 Hw = normalize(Lw + Vw);
          float jerseySpec = pow(max(0.0, dot(Nw, Hw)), 14.0);
          celCol += ${isKiraTealTop ? 'vec3(0.22, 0.36, 0.38)' : 'vec3(0.24, 0.27, 0.34)'} * jerseySpec * ${isKira ? '0.20' : '0.26'};
          `
                : ''
          }

          float rim = 1.0 - max(0.0, dot(Nw, Vw));
          float rimStep = smoothstep(0.72, 0.90, rim) * smoothstep(-0.35, 0.25, Nw.y);
          celCol += ${isDarkCloth ? 'vec3(0.26, 0.30, 0.40)' : 'purePaint'} * rimStep * ${
            isDarkCloth ? '0.26' : isHair ? (isMale ? '0.10' : '0.16') : isWhiteCloth ? '0.06' : '0.08'
          };

          gl_FragColor = vec4(celCol * mix(1.0, vVertexAO, 0.36), diffuseColor.a);
        } else {
          gl_FragColor.rgb *= mix(1.0, vVertexAO, 0.70);
        }`,
      );
  };

  mat.customProgramCacheKey = () => `morpho_mannequin_cel_v5_${variant}_${layerId}`;
  return mat;
}

// ============================================================================
// 5. LIVE GPU LIGHTING, VISUAL MODES & 60 FPS 80-BONE ANIMATION
// ============================================================================
export function syncMannequinLighting(
  char: MannequinCharacterGPU,
  lightAngleDeg: number,
  shadowStrength: number,
  mode: MannequinVisualMode,
  showBandeau: boolean,
): void {
  const azRad = (lightAngleDeg * Math.PI) / 180;
  const elevRad = (26 * Math.PI) / 180;
  const lx = Math.sin(azRad) * Math.cos(elevRad);
  const ly = Math.sin(elevRad);
  const lz = Math.cos(azRad) * Math.cos(elevRad);
  const celActive = mode === 'pintado' ? 1.0 : 0.0;

  for (const id of ALL_LAYER_IDS) {
    const entry = char.layers[id];
    if (!entry) continue;
    const u = entry.material.userData.mannequinUniforms as
      | MannequinShaderUniforms
      | undefined;
    if (!u) continue;
    u.uKeyLightDir.value.set(lx, ly, lz).normalize();
    u.uShadowStrength.value = shadowStrength;
    u.uCelMode.value = celActive;
    u.uShowBandeau.value = id === 'bodySkin' && showBandeau ? 1.0 : 0.0;
  }
  char.kiraShowroomOutfit?.syncLighting(lightAngleDeg, shadowStrength, mode);
}

export function applyMannequinLayerVisibility(
  char: MannequinCharacterGPU,
  showHair: boolean,
  showOutfit: boolean,
  showBandeau: boolean,
  kiraClothState: ClothingLayerState = KIRA_DEFAULT_CLOTH,
  kiraShortsState: ShortsLayerState = KIRA_DEFAULT_SHORTS,
): void {
  char.layers.blondeHair.mesh.visible = showHair && char.layers.blondeHair.triangleCount > 0;
  char.layers.gymTop.mesh.visible = showOutfit && char.layers.gymTop.triangleCount > 0;
  char.layers.sweatpants.mesh.visible = showOutfit && char.layers.sweatpants.triangleCount > 0;
  char.layers.flipFlops.mesh.visible = showOutfit && char.layers.flipFlops.triangleCount > 0;

  // Lift shod characters by sole thickness (`11.8 mm`) so soles sit flush at `Y = 0`; barefoot Kira stays at `Y = 0.0`!
  const hasFootwear = char.layers.flipFlops.triangleCount > 0;
  char.rootGroup.position.y = showOutfit && hasFootwear ? 0.0118 : 0.0;

  const isWearingTop = char.kiraShowroomOutfit
    ? showOutfit && kiraClothState.enabled
    : showOutfit && char.layers.gymTop.triangleCount > 0;

  // Automatically disable painted bandeau/briefs when real 3D magnetic outfit top is worn!
  const bodyU = char.layers.bodySkin.material.userData.mannequinUniforms as
    | MannequinShaderUniforms
    | undefined;
  if (bodyU) {
    bodyU.uShowBandeau.value = !isWearingTop && showBandeau ? 1.0 : 0.0;
  }
}

export function applyMannequinVisualMode(
  char: MannequinCharacterGPU,
  mode: MannequinVisualMode,
  showWireframe: boolean,
  showBandeau: boolean,
  kiraClothState: ClothingLayerState = KIRA_DEFAULT_CLOTH,
  kiraShortsState: ShortsLayerState = KIRA_DEFAULT_SHORTS,
  showOutfit = true,
): void {
  char.kiraShowroomOutfit?.sync(kiraClothState, kiraShortsState, showOutfit, mode, showWireframe);
  const outfitVisible = char.kiraShowroomOutfit
    ? showOutfit && kiraClothState.enabled
    : (char.layers.gymTop?.mesh.visible ?? false);
  for (const id of ALL_LAYER_IDS) {
    const entry = char.layers[id];
    if (!entry) continue;
    const mat = entry.material;
    mat.wireframe = showWireframe;
    const u = mat.userData.mannequinUniforms as MannequinShaderUniforms | undefined;
    if (u) {
      u.uCelMode.value = mode === 'pintado' ? 1.0 : 0.0;
      u.uShowBandeau.value = id === 'bodySkin' && !outfitVisible && showBandeau ? 1.0 : 0.0;
    }

    if (mode === 'normal') {
      const norm = entry.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
      const col = entry.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      const arr = col.array as Float32Array;
      for (let i = 0; i < norm.count; i++) {
        const i3 = i * 3;
        arr[i3] = norm.getX(i) * 0.5 + 0.5;
        arr[i3 + 1] = norm.getY(i) * 0.5 + 0.5;
        arr[i3 + 2] = norm.getZ(i) * 0.5 + 0.5;
      }
      col.needsUpdate = true;
      mat.emissive.setRGB(0.10, 0.10, 0.10);
      mat.emissiveIntensity = 0.28;
    } else {
      const col = entry.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      (col.array as Float32Array).set(entry.colorSets[mode]);
      col.needsUpdate = true;
      mat.emissive.setRGB(0, 0, 0);
      mat.emissiveIntensity = 0;
    }
  }
}

/**
 * Steps all 80 GPU bones at 60 FPS using the shared Character Generator rig solver
 * (`evaluateUniversalRigPose` from `src/playground/animationEngine.ts`) — zero duplication!
 */
export function stepMannequinRigGPU(
  char: MannequinCharacterGPU,
  action: MannequinActionId,
  expression: MannequinExpressionId,
  overrides: MannequinRigOverrides,
  holdBlink: boolean,
  timeSec: number,
  smooth: MannequinRigSmoothState,
  dt: number,
  kiraClothState: ClothingLayerState = KIRA_DEFAULT_CLOTH,
  kiraOutfitVisible = true,
  paused = false,
): void {
  const { animState, targetPose, smoothPose } = smooth;
  animState.expression = expression;
  animState.action =
    action === 'tpose' || action === 'arms' ? 'idle' : action;

  const autoBlink = paused ? 0 : advanceNaturalBlink(animState, dt);
  if (action === 'arms' && !paused) {
    smooth.armsClock += dt;
  } else if (action !== 'arms') {
    smooth.armsClock = 0;
  }

  evaluateUniversalRigPose(
    {
      action,
      expression,
      time: timeSec,
      speaking: animState.speaking,
      speechEnergy: animState.speechEnergy,
      autoBlink,
      overrides,
      armsClock: smooth.armsClock,
    },
    targetPose,
  );

  // Smooth exponential pose transition (zero allocation, keeps cartwheel 360° continuous)
  const k = smooth.blendInitialized ? Math.min(1, dt * 11.5) : 1.0;
  smooth.blendInitialized = true;
  const sm = (cur: number, nxt: number) => cur + (nxt - cur) * k;

  smoothPose.breath = targetPose.breath;
  smoothPose.rootX = sm(smoothPose.rootX, targetPose.rootX);
  smoothPose.rootY = sm(smoothPose.rootY, targetPose.rootY);
  smoothPose.rootZ = sm(smoothPose.rootZ, targetPose.rootZ);
  smoothPose.rootRotZ = action === 'cartwheel' ? targetPose.rootRotZ : sm(smoothPose.rootRotZ, targetPose.rootRotZ);
  smoothPose.rootRotY = sm(smoothPose.rootRotY, targetPose.rootRotY);
  smoothPose.hipsPitch = sm(smoothPose.hipsPitch, targetPose.hipsPitch);
  smoothPose.hipsRoll = sm(smoothPose.hipsRoll, targetPose.hipsRoll);
  smoothPose.hipsYaw = sm(smoothPose.hipsYaw, targetPose.hipsYaw);
  smoothPose.spinePitch = sm(smoothPose.spinePitch, targetPose.spinePitch);
  smoothPose.spineYaw = sm(smoothPose.spineYaw, targetPose.spineYaw);
  smoothPose.spineRoll = sm(smoothPose.spineRoll, targetPose.spineRoll);
  smoothPose.chestPitch = sm(smoothPose.chestPitch, targetPose.chestPitch);
  smoothPose.chestYaw = sm(smoothPose.chestYaw, targetPose.chestYaw);
  smoothPose.neckPitch = sm(smoothPose.neckPitch, targetPose.neckPitch);
  smoothPose.neckYaw = sm(smoothPose.neckYaw, targetPose.neckYaw);
  smoothPose.headPitch = sm(smoothPose.headPitch, targetPose.headPitch);
  smoothPose.headYaw = sm(smoothPose.headYaw, targetPose.headYaw);
  smoothPose.headRoll = sm(smoothPose.headRoll, targetPose.headRoll);
  smoothPose.armUpL = sm(smoothPose.armUpL, targetPose.armUpL);
  smoothPose.armUpR = sm(smoothPose.armUpR, targetPose.armUpR);
  smoothPose.armFwdL = sm(smoothPose.armFwdL, targetPose.armFwdL);
  smoothPose.armFwdR = sm(smoothPose.armFwdR, targetPose.armFwdR);
  smoothPose.armTwistL = sm(smoothPose.armTwistL, targetPose.armTwistL);
  smoothPose.armTwistR = sm(smoothPose.armTwistR, targetPose.armTwistR);
  smoothPose.elbowL = sm(smoothPose.elbowL, targetPose.elbowL);
  smoothPose.elbowR = sm(smoothPose.elbowR, targetPose.elbowR);
  smoothPose.wristFlexL = sm(smoothPose.wristFlexL, targetPose.wristFlexL);
  smoothPose.wristFlexR = sm(smoothPose.wristFlexR, targetPose.wristFlexR);
  smoothPose.armsLiftT = sm(smoothPose.armsLiftT, targetPose.armsLiftT);
  smoothPose.thighPitchL = sm(smoothPose.thighPitchL, targetPose.thighPitchL);
  smoothPose.thighPitchR = sm(smoothPose.thighPitchR, targetPose.thighPitchR);
  smoothPose.thighRollL = sm(smoothPose.thighRollL, targetPose.thighRollL);
  smoothPose.thighRollR = sm(smoothPose.thighRollR, targetPose.thighRollR);
  smoothPose.kneeL = sm(smoothPose.kneeL, targetPose.kneeL);
  smoothPose.kneeR = sm(smoothPose.kneeR, targetPose.kneeR);
  smoothPose.ankleL = sm(smoothPose.ankleL, targetPose.ankleL);
  smoothPose.ankleR = sm(smoothPose.ankleR, targetPose.ankleR);
  smoothPose.toeCurl = sm(smoothPose.toeCurl, targetPose.toeCurl);
  smoothPose.eyeYaw = sm(smoothPose.eyeYaw, targetPose.eyeYaw);
  smoothPose.eyePitch = sm(smoothPose.eyePitch, targetPose.eyePitch);
  smoothPose.totalBlink = Math.max(holdBlink ? 1.0 : 0.0, sm(smoothPose.totalBlink, targetPose.totalBlink));
  smoothPose.jawAngle = sm(smoothPose.jawAngle, targetPose.jawAngle);
  smoothPose.talkJaw = sm(smoothPose.talkJaw, targetPose.talkJaw);
  smoothPose.smileWeight = sm(smoothPose.smileWeight, targetPose.smileWeight);
  smoothPose.surprisedLift = sm(smoothPose.surprisedLift, targetPose.surprisedLift);
  smoothPose.fingerSpread = sm(smoothPose.fingerSpread, targetPose.fingerSpread);
  for (let f = 0; f < 5; f++) {
    smoothPose.fingerCurls[f] = sm(smoothPose.fingerCurls[f], targetPose.fingerCurls[f]);
  }
  smoothPose.cartwheelInv = sm(smoothPose.cartwheelInv, targetPose.cartwheelInv);
  smoothPose.hairWalkSway = sm(smoothPose.hairWalkSway, targetPose.hairWalkSway);
  smoothPose.hairWalkLift = sm(smoothPose.hairWalkLift, targetPose.hairWalkLift);
  smoothPose.hairTalkSway = sm(smoothPose.hairTalkSway, targetPose.hairTalkSway);

  const p = smoothPose;
  const { bones, boneIndexByName, restTransforms } = char;

  for (let i = 0; i < bones.length; i++) {
    bones[i].position.copy(restTransforms[i].pos);
    bones[i].quaternion.copy(restTransforms[i].quat);
  }

  const rotBone = (name: string, rx: number, ry: number, rz: number) => {
    const idx = boneIndexByName[name];
    if (idx === undefined) return;
    _tmpEuler.set(rx, ry, rz, 'XYZ');
    _tmpQuat.setFromEuler(_tmpEuler);
    bones[idx].quaternion.multiply(_tmpQuat);
  };

  const posBone = (name: string, dx: number, dy: number, dz: number) => {
    const idx = boneIndexByName[name];
    if (idx === undefined) return;
    bones[idx].position.x += dx;
    bones[idx].position.y += dy;
    bones[idx].position.z += dz;
  };

  // 1. Root / Hips / Spine / Chest / Neck / Head (combines action + manual overrides)
  const isTpose = action === 'tpose';
  const dampHead = isTpose ? 0.35 : 1.0;
  posBone('hips', p.rootX, p.rootY, p.rootZ);
  rotBone('root', 0, p.rootRotY, 0);
  rotBone('hips', p.hipsPitch, p.hipsYaw, p.hipsRoll + p.rootRotZ);
  rotBone('spine', p.spinePitch + overrides.spineBend * 0.45, p.spineYaw + overrides.spineTwist * 0.45, p.spineRoll);
  rotBone('spine1', overrides.spineBend * 0.30, overrides.spineTwist * 0.30, 0);
  rotBone('chest', p.chestPitch + overrides.spineBend * 0.15, p.chestYaw + overrides.spineTwist * 0.15, 0);
  rotBone(
    'neck',
    p.neckPitch + overrides.neckBend,
    p.neckYaw + overrides.headYaw * 0.28,
    overrides.headRoll * 0.25,
  );
  rotBone(
    'head',
    p.headPitch * dampHead + overrides.headPitch,
    p.headYaw * dampHead + overrides.headYaw * 0.72,
    p.headRoll * dampHead + overrides.headRoll * 0.75,
  );

  // 2. Eye Gaze, Blinking & Surprised Upper Eyelids (X < 0 => Left!)
  const wBlink = clamp01(p.totalBlink);
  const glanceX = p.eyeYaw * 0.011 * (1 - wBlink * 0.85);
  const glanceY = p.eyePitch * 0.009 * (1 - wBlink * 0.85);
  posBone('eye_L', glanceX, glanceY, 0);
  posBone('eye_R', glanceX, glanceY, 0);

  const surpLidUp = p.surprisedLift * 0.0022 * (1 - wBlink);
  const duchenneLo = Math.max(0, p.smileWeight - 0.15) * 0.0012 * (1 - wBlink);
  if (wBlink > 0.001 || surpLidUp > 0.0001 || duchenneLo > 0.0001) {
    const eB = wBlink * wBlink * (3 - 2 * wBlink);
    posBone('eyelidUp_L', 0, -char.blinkTravelUpM * eB + surpLidUp, 0.0024 * eB);
    posBone('eyelidUp_R', 0, -char.blinkTravelUpM * eB + surpLidUp, 0.0024 * eB);
    rotBone('eyelidUp_L', 0.13 * eB, 0, 0.04 * eB);
    rotBone('eyelidUp_R', 0.13 * eB, 0, -0.04 * eB);
    posBone('eyelidLo_L', 0, char.blinkTravelLoM * eB + duchenneLo, 0.0008 * eB);
    posBone('eyelidLo_R', 0, char.blinkTravelLoM * eB + duchenneLo, 0.0008 * eB);
  }

  // 3. 3D Facial Expressions & Speech Lip-Sync (Smile, Happy, Surprised, Neutral, Talk)
  const openFrac = clamp(p.jawAngle / 0.34, 0, 1.35);
  const sW = p.smileWeight;
  if (openFrac > 0.001) {
    rotBone('jaw', p.jawAngle, 0, 0);
    posBone('jaw', 0, -0.0035 * openFrac, -0.0015 * openFrac);
    posBone('lowerLip', 0, -0.0054 * openFrac, 0.0012 * openFrac);
    posBone('upperLip', 0, 0.0024 * openFrac + Math.max(0, sW) * 0.0008, 0.0008 * openFrac);
  } else if (sW > 0.01) {
    posBone('upperLip', 0, 0.0008 * sW, 0.0003 * sW);
  }
  if (Math.abs(sW) > 0.01) {
    // Positive smileWeight -> wide lifted corners; negative (surprised 'O') -> narrow slightly
    const latPull = sW >= 0 ? sW * 0.0036 : sW * 0.0044;
    const vertPull = sW >= 0 ? sW * 0.0032 : sW * 0.0024;
    const zPull = sW >= 0 ? -sW * 0.0014 : 0.0010;
    posBone('mouthCorner_L', -latPull, vertPull, zPull);
    posBone('mouthCorner_R', latPull, vertPull, zPull);
  }

  // 4. Arms, Clavicles, Forearms & Wrists (MorphoMannequin X < 0 => 'L', 38° A-pose bind)
  const clavZL = -p.armUpL * 0.14;
  const clavZR = p.armUpR * 0.14;
  const armZL = -p.armUpL * 1.05;
  const armZR = p.armUpR * 1.05;
  rotBone('clavicle_L', 0, 0.04 * Math.max(0, p.armUpL), clavZL);
  rotBone('clavicle_R', 0, -0.04 * Math.max(0, p.armUpR), clavZR);
  rotBone('upperArm_L', -p.armFwdL, 0, armZL);
  rotBone('upperArm_R', -p.armFwdR, 0, armZR);
  rotBone('forearm_L', -p.elbowL, p.armTwistL, -0.08 * Math.max(0, p.armsLiftT));
  rotBone('forearm_R', -p.elbowR, p.armTwistR, 0.08 * Math.max(0, p.armsLiftT));
  rotBone('hand_L', 0, 0, p.wristFlexL);
  rotBone('hand_R', 0, 0, -p.wristFlexR);

  // 5. 30 Individual Finger Bones (5 Fingers × 3 Phalanges × 2 Hands + Spread)
  const spreadDirs = [1.0, 0.48, 0.0, -0.45, -0.92];
  const spreadDelta = (p.fingerSpread - 0.45) * 0.24;
  let maxFingerCurl = 0;
  for (let f = 0; f < 5; f++) {
    if (p.fingerCurls[f] > maxFingerCurl) maxFingerCurl = p.fingerCurls[f];
  }
  const extraArmCurl = action === 'arms' ? 0.12 + 0.24 * p.armsLiftT : 0;
  const fingerCurlBio = clamp01(maxFingerCurl + extraArmCurl);

  for (const sfx of ['L', 'R'] as const) {
    const s = sfx === 'L' ? 1 : -1;
    for (let f = 0; f < 5; f++) {
      const fname = FINGER_NAMES[f];
      const k = fname === 'thumb' ? 0.72 : 1.0;
      const curl = clamp01(p.fingerCurls[f] + extraArmCurl * 0.65);
      const sp = spreadDirs[f] * spreadDelta;
      if (char.variant === 'kira') {
        if (fname === 'thumb') {
          rotBone(`${fname}1_${sfx}`, -0.32 * curl, s * sp * 0.4, s * curl * 0.56 * k);
          rotBone(`${fname}2_${sfx}`, -0.42 * curl, 0, s * curl * 0.72 * k);
          rotBone(`${fname}3_${sfx}`, -0.34 * curl, 0, s * curl * 0.58 * k);
        } else {
          rotBone(`${fname}1_${sfx}`, 0, s * sp, s * curl * 0.88 * k);
          rotBone(`${fname}2_${sfx}`, 0, 0, s * curl * 1.05 * k);
          rotBone(`${fname}3_${sfx}`, 0, 0, s * curl * 0.82 * k);
        }
      } else {
        rotBone(`${fname}1_${sfx}`, curl * 0.78 * k, s * sp, s * curl * 0.48 * k);
        rotBone(`${fname}2_${sfx}`, curl * 0.96 * k, 0, s * curl * 0.64 * k);
        rotBone(`${fname}3_${sfx}`, curl * 0.78 * k, 0, s * curl * 0.48 * k);
      }
    }
  }

  // 6. Legs, Knees, Ankles & 10 Individual Toe Bones
  rotBone('thigh_L', -p.thighPitchL, 0, -p.thighRollL - (action === 'walk' ? 0.03 : 0));
  rotBone('thigh_R', -p.thighPitchR, 0, -p.thighRollR + (action === 'walk' ? 0.03 : 0));
  rotBone('shin_L', p.kneeL, 0, 0);
  rotBone('shin_R', p.kneeR, 0, 0);
  rotBone('foot_L', p.ankleL, 0, 0);
  rotBone('foot_R', p.ankleR, 0, 0);

  const toeGaitL = action === 'walk' ? -Math.max(0, -Math.sin(timeSec * 5.0)) * 0.28 : 0;
  const toeGaitR = action === 'walk' ? -Math.max(0, -Math.sin(timeSec * 5.0 + Math.PI)) * 0.28 : 0;
  rotBone('toeBase_L', toeGaitL + p.toeCurl * 0.35, 0, 0);
  rotBone('toeBase_R', toeGaitR + p.toeCurl * 0.35, 0, 0);
  if (Math.abs(p.toeCurl) > 0.001) {
    for (const sfx of ['L', 'R'] as const) {
      for (let t = 1; t <= 5; t++) {
        rotBone(`toe${t}_${sfx}`, p.toeCurl * 0.65, 0, 0);
      }
    }
  }

  // 7. Natural Hair Follow-Through
  const hairLift = p.hairWalkLift + p.armsLiftT * 0.04;
  const hairSway = p.hairWalkSway + p.hairTalkSway;
  rotBone('hairBack_mid', -p.breath * 0.010 + hairLift, 0, hairSway);
  rotBone('hairBack_tip', -p.breath * 0.012 + hairLift * 1.15, 0, hairSway * 1.25);

  // 8. Sync Biomechanical GPU Shader Uniforms (deltoid/axilla LBS compensation + gait muscle pump)
  const armThetaL = p.armUpL * 1.05 + Math.abs(clavZL) * 0.72;
  const armThetaR = p.armUpR * 1.05 + Math.abs(clavZR) * 0.72;
  const armLiftL = clamp01(p.armUpL / 1.55);
  const armLiftR = clamp01(p.armUpR / 1.55);
  const isWalking = action === 'walk' ? 1.0 : 0.0;
  const wPh = timeSec * 5.0;
  const sL = Math.sin(wPh);
  const sR = Math.sin(wPh + Math.PI);
  const cL = Math.cos(wPh);
  const cR = Math.cos(wPh + Math.PI);
  const quadLoadL = isWalking * clamp01(0.68 * Math.max(0, sL) + 0.48 * Math.max(0, -cL) + 0.36 * Math.max(0, -sL));
  const quadLoadR = isWalking * clamp01(0.68 * Math.max(0, sR) + 0.48 * Math.max(0, -cR) + 0.36 * Math.max(0, -sR));
  const calfLoadL = isWalking * clamp01(0.95 * Math.max(0, -cL) + 0.34 * Math.max(0, sL));
  const calfLoadR = isWalking * clamp01(0.95 * Math.max(0, -cR) + 0.34 * Math.max(0, sR));

  for (let li = 0; li < ALL_LAYER_IDS.length; li++) {
    const entry = char.layers[ALL_LAYER_IDS[li]];
    if (!entry) continue;
    const u = entry.material.userData.mannequinUniforms as MannequinShaderUniforms | undefined;
    if (!u || u.uBioLayer.value < 0.5) continue;
    u.uArmLiftL.value = armLiftL;
    u.uArmLiftR.value = armLiftR;
    u.uArmTposeL.value = isTpose ? 1.0 : 0.0;
    u.uArmTposeR.value = isTpose ? 1.0 : 0.0;
    u.uArmThetaL.value = armThetaL;
    u.uArmThetaR.value = armThetaR;
    u.uElbowFlexL.value = clamp01(p.elbowL);
    u.uElbowFlexR.value = clamp01(p.elbowR);
    u.uQuadLoadL.value = quadLoadL;
    u.uQuadLoadR.value = quadLoadR;
    u.uCalfLoadL.value = calfLoadL;
    u.uCalfLoadR.value = calfLoadR;
    u.uKneeFlexL.value = Math.max(0, p.kneeL);
    u.uKneeFlexR.value = Math.max(0, p.kneeR);
    u.uHipFlexL.value = -p.thighPitchL;
    u.uHipFlexR.value = -p.thighPitchR;
    u.uFingerCurl.value = fingerCurlBio;
  }

  bones[0].updateMatrixWorld(true);
  const walkW = action === 'walk' ? 1.0 : action === 'dance' ? 0.65 : 0.0;
  char.kiraShowroomOutfit?.stepFrame(timeSec, walkW, kiraClothState, kiraOutfitVisible);
}

// ============================================================================
// 6. MASTER ASSEMBLER — MORPHOSPRAY V2 PURE MANNEQUIN (60 FPS GPU SKINNED)
// ============================================================================
export function buildMorphoMannequinGPU(
  variant: MannequinVariant = 'female',
): MannequinCharacterGPU {
  const cfg = getVariantSkinCfg(variant);
  const boneLayout =
    variant === 'kira'
      ? buildKiraBoneLayout()
      : variant === 'dante'
        ? buildDanteBoneLayout()
        : variant === 'male'
          ? buildMaleBoneLayout()
          : buildMannequinBoneLayout();
  const { bones, boneIndexByName, restTransforms } = buildMannequinSkeleton80(boneLayout);
  const skeleton = new THREE.Skeleton(bones);

  const zoneHead = hexLin('#fb7185');

  // ── LAYER 1: SCULPTED 2-MANIFOLD HEAD & FACE (`headFace`) ──
  const headRes =
    variant === 'kira'
      ? buildKiraHeadAndFaceCage()
      : variant === 'dante'
        ? buildDanteHeadAndFaceCage()
        : variant === 'male'
          ? buildMaleHeadAndFaceCage()
          : buildMannequinHeadAndFaceCage({
              inkBrow: '#8a6436',
              inkCrease: '#9a6856',
              pupil: '#0c182c',
              pupilRim: '#153462',
              irisTopDark: '#1b4886',
              irisMid: '#317ad0',
              irisBright: '#6cb7f5',
              irisGlow: '#bce6ff',
              lipUpper: '#e28884',
              lipLower: '#f4bab3',
            });
  const headGeomMm = headRes.geometry;
  const hPos = headGeomMm.getAttribute('position') as THREE.BufferAttribute;
  const hCol = headGeomMm.getAttribute('color') as THREE.BufferAttribute;
  const hEye = headGeomMm.getAttribute('aFaceEyeRig') as THREE.BufferAttribute;
  const hCount = hPos.count;

  const headDog = new Float32Array(hCount * 3);
  const headZone = new Float32Array(hCount * 3);
  const headGroupArr = new Float32Array(hCount);

  for (let i = 0; i < hCount; i++) {
    const i3 = i * 3;
    const r = hCol.getX(i);
    const g = hCol.getY(i);
    const b = hCol.getZ(i);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const ink = lum < 0.14 ? 0.08 : 0.94;
    headDog[i3] = ink;
    headDog[i3 + 1] = ink * 0.98;
    headDog[i3 + 2] = ink * 0.96;

    const ao = hEye ? clamp(hEye.getW(i), 0.72, 1.0) : 0.96;
    headZone[i3] = zoneHead[0] * ao;
    headZone[i3 + 1] = zoneHead[1] * ao;
    headZone[i3 + 2] = zoneHead[2] * ao;
    headGroupArr[i] = 0;
  }
  headGeomMm.setAttribute('aGroupId', new THREE.Float32BufferAttribute(headGroupArr, 1));

  // ── LAYER 2: SCULPTED 2-MANIFOLD BODY (`bodySkin`) ──
  const bodyTris =
    variant === 'kira'
      ? buildKiraBodyCage()
      : variant === 'dante'
        ? buildDanteBodyCage()
        : variant === 'male'
          ? buildMaleBodyCage()
          : buildMannequinBodyCage();
  const bodyBuilt = compileMannequinBodyTris(bodyTris, boneLayout, cfg);

  // Compute body skin weights once so the showroom magnetic garments inherit exact 1:1 GPU skinning!
  const bodySkinWeights = computeMannequinSkinWeightsMm(
    bodyBuilt.geometry,
    'bodySkin',
    boneIndexByName,
    cfg,
  );
  const headSkinWeights = computeMannequinSkinWeightsMm(
    headGeomMm,
    'headFace',
    boneIndexByName,
    cfg,
  );

  // ── LAYERS 3–6: SHOWROOM MAGNETIC CLOTHING, FOOTWEAR & SCULPTED 3D HAIR ──
  const kiraShowroomOutfit =
    variant === 'kira'
      ? new KiraShowroomOutfitController(
          bodyBuilt.geometry,
          bodySkinWeights.skinIndex,
          bodySkinWeights.skinWeight,
          boneIndexByName,
          skeleton,
        )
      : undefined;

  const gymTopBuilt =
    variant === 'kira'
      ? buildKiraBarefootEmptyLayer()
      : variant === 'dante'
        ? buildDanteMagneticStreetTank(
            bodyBuilt.geometry,
            bodySkinWeights.skinIndex,
            bodySkinWeights.skinWeight,
          )
        : variant === 'male'
          ? buildMaleMagneticWhiteTShirt(
              bodyBuilt.geometry,
              bodySkinWeights.skinIndex,
              bodySkinWeights.skinWeight,
            )
          : buildMagneticGymTop(
              bodyBuilt.geometry,
              bodySkinWeights.skinIndex,
              bodySkinWeights.skinWeight,
              boneIndexByName,
            );
  const sweatpantsBuilt =
    variant === 'kira'
      ? buildKiraBarefootEmptyLayer()
      : variant === 'dante'
        ? buildDanteMagneticCargoShorts(
            bodyBuilt.geometry,
            bodySkinWeights.skinIndex,
            bodySkinWeights.skinWeight,
            boneIndexByName,
          )
        : variant === 'male'
          ? buildMaleMagneticSweatpants(
              bodyBuilt.geometry,
              bodySkinWeights.skinIndex,
              bodySkinWeights.skinWeight,
              boneIndexByName,
            )
          : buildMagneticSweatpants(
              bodyBuilt.geometry,
              bodySkinWeights.skinIndex,
              bodySkinWeights.skinWeight,
              boneIndexByName,
            );
  const flipFlopsBuilt =
    variant === 'kira'
      ? buildKiraBarefootEmptyLayer()
      : variant === 'dante'
        ? buildDanteStreetSneakers3D(boneIndexByName)
        : variant === 'male'
          ? buildMaleFlipFlops3D(boneIndexByName)
          : buildFlipFlops3D(boneIndexByName);
  const blondeHairBuilt =
    variant === 'kira'
      ? buildKiraShortHair3D(
          headGeomMm,
          headSkinWeights.skinIndex,
          headSkinWeights.skinWeight,
          boneIndexByName,
        )
      : variant === 'dante'
        ? buildDanteSweptLocsHair3D(
            headGeomMm,
            headSkinWeights.skinIndex,
            headSkinWeights.skinWeight,
            boneIndexByName,
          )
        : variant === 'male'
          ? buildMaleTexturedHair3D(
              headGeomMm,
              headSkinWeights.skinIndex,
              headSkinWeights.skinWeight,
              boneIndexByName,
            )
          : buildLongBlondeHair3D(
              headGeomMm,
              headSkinWeights.skinIndex,
              headSkinWeights.skinWeight,
              boneIndexByName,
            );

  // Measure watertight neck weld coincidence at `Y = cfg.neckWeldY`
  const bPos = bodyBuilt.geometry.getAttribute('position') as THREE.BufferAttribute;
  const bodyCollarPts: Vec3[] = [];
  for (let i = 0; i < bPos.count; i++) {
    if (Math.abs(bPos.getY(i) - cfg.neckWeldY) < 0.35) {
      bodyCollarPts.push([bPos.getX(i), bPos.getY(i), bPos.getZ(i)]);
    }
  }
  let neckWeldMaxGapMm = 0;
  for (let i = 0; i < hCount; i++) {
    if (Math.abs(hPos.getY(i) - cfg.neckWeldY) < 0.35) {
      const hx = hPos.getX(i);
      const hy = hPos.getY(i);
      const hz = hPos.getZ(i);
      let best = 1e9;
      for (let j = 0; j < bodyCollarPts.length; j++) {
        const bp = bodyCollarPts[j];
        const d = Math.hypot(hx - bp[0], hy - bp[1], hz - bp[2]);
        if (d < best) best = d;
      }
      if (best > neckWeldMaxGapMm) neckWeldMaxGapMm = best;
    }
  }

  const rootGroup = new THREE.Group();
  rootGroup.name =
    variant === 'kira'
      ? 'KiraFitV3_Root'
      : variant === 'dante'
        ? 'DanteUrbanoV2_Root'
        : variant === 'male'
          ? 'MorphoMaleV2_Root'
          : 'MorphoSprayV2_Mannequin_Root';
  rootGroup.add(bones[0]);

  const layers = {} as Record<MannequinLayerId, MannequinLayerEntry>;
  let totalVertices = 0;
  let totalTriangles = 0;

  const mountLayer = (
    id: MannequinLayerId,
    srcGeom: THREE.BufferGeometry,
    dogColors: Float32Array,
    zoneColors: Float32Array,
    preSkin?: { skinIndex: Uint16Array; skinWeight: Float32Array },
  ) => {
    const pos = srcGeom.getAttribute('position') as THREE.BufferAttribute;
    const norm = srcGeom.getAttribute('normal') as THREE.BufferAttribute;
    const col = srcGeom.getAttribute('color') as THREE.BufferAttribute;
    const eyeAttr = srcGeom.getAttribute('aFaceEyeRig') as THREE.BufferAttribute | undefined;
    const aoSrcAttr = srcGeom.getAttribute('aVertexAO') as THREE.BufferAttribute | undefined;
    const grpAttr = srcGeom.getAttribute('aGroupId') as THREE.BufferAttribute | undefined;

    const sIdxArr = preSkin
      ? preSkin.skinIndex
      : new Uint16Array((srcGeom.getAttribute('skinIndex') as THREE.BufferAttribute).array as ArrayLike<number>);
    const sWArr = preSkin
      ? preSkin.skinWeight
      : new Float32Array((srcGeom.getAttribute('skinWeight') as THREE.BufferAttribute).array as ArrayLike<number>);

    const vCount = pos.count;
    const restPosMm = new Float32Array(pos.array as Float32Array);
    const scaledPos = new Float32Array(vCount * 3);
    const paintedCols = new Float32Array(col.array as Float32Array);
    const clayCols = new Float32Array(vCount * 3);
    const aoArr = new Float32Array(vCount);
    const groupIds = grpAttr ? new Float32Array(grpAttr.array as Float32Array) : new Float32Array(vCount);
    const shoulderWArr = new Float32Array(vCount);
    const uArmLIdx = boneIndexByName['upperArm_L'] ?? -1;
    const uArmRIdx = boneIndexByName['upperArm_R'] ?? -1;
    const clavLIdx = boneIndexByName['clavicle_L'] ?? -1;
    const clavRIdx = boneIndexByName['clavicle_R'] ?? -1;

    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      scaledPos[i3] = pos.getX(i) * WORLD_SCALE;
      scaledPos[i3 + 1] = pos.getY(i) * WORLD_SCALE;
      scaledPos[i3 + 2] = pos.getZ(i) * WORLD_SCALE;
      const aoRaw = aoSrcAttr ? aoSrcAttr.getX(i) : eyeAttr ? eyeAttr.getW(i) : 0.95;
      const ao = clamp(aoRaw || 0.95, 0.65, 1.0);
      aoArr[i] = ao;
      clayCols[i3] = 0.75 * ao;
      clayCols[i3 + 1] = 0.67 * ao;
      clayCols[i3 + 2] = 0.61 * ao;

      let shW = 0;
      const i4 = i * 4;
      for (let k = 0; k < 4; k++) {
        const bi = sIdxArr[i4 + k];
        const w = sWArr[i4 + k];
        if (bi === uArmLIdx || bi === uArmRIdx) shW += w;
        else if (bi === clavLIdx || bi === clavRIdx) shW += w * 0.48;
      }
      shoulderWArr[i] = clamp01(shW);
    }

    const skinnedGeom = new THREE.BufferGeometry();
    skinnedGeom.setAttribute('position', new THREE.Float32BufferAttribute(scaledPos, 3));
    skinnedGeom.setAttribute('aRestPosMm', new THREE.Float32BufferAttribute(restPosMm, 3));
    skinnedGeom.setAttribute('aGroupId', new THREE.Float32BufferAttribute(groupIds, 1));
    skinnedGeom.setAttribute('aShoulderW', new THREE.Float32BufferAttribute(shoulderWArr, 1));
    skinnedGeom.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(new Float32Array(norm.array as Float32Array), 3),
    );
    skinnedGeom.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(new Float32Array(paintedCols), 3),
    );
    skinnedGeom.setAttribute('aVertexAO', new THREE.Float32BufferAttribute(aoArr, 1));
    skinnedGeom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdxArr, 4));
    skinnedGeom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWArr, 4));
    const srcIndex = srcGeom.getIndex();
    if (srcIndex) skinnedGeom.setIndex(srcIndex.clone());
    skinnedGeom.computeBoundingBox();
    skinnedGeom.computeBoundingSphere();

    const material = createMannequinCelMaterial(id, variant);
    const triCount = srcIndex ? srcIndex.count / 3 : vCount / 3;
    const mesh = new THREE.SkinnedMesh(skinnedGeom, material);
    mesh.name = `MorphoMannequinV2_${variant}_${id}`;
    mesh.castShadow = vCount > 0;
    mesh.receiveShadow = vCount > 0;
    mesh.visible = vCount > 0;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    rootGroup.add(mesh);

    totalVertices += vCount;
    totalTriangles += Math.round(triCount);

    layers[id] = {
      id,
      mesh,
      material,
      colorSets: {
        pintado: paintedCols,
        argila: clayCols,
        zonas: zoneColors,
        dog: dogColors,
      },
      vertexCount: vCount,
      triangleCount: Math.round(triCount),
    };

    srcGeom.dispose();
  };

  mountLayer('headFace', headGeomMm, headDog, headZone, headSkinWeights);
  mountLayer('bodySkin', bodyBuilt.geometry, bodyBuilt.dogColors, bodyBuilt.zoneColors, bodySkinWeights);

  const accessoryList: Array<[MannequinLayerId, CompiledAccessoryLayer]> = [
    ['gymTop', gymTopBuilt],
    ['sweatpants', sweatpantsBuilt],
    ['flipFlops', flipFlopsBuilt],
    ['blondeHair', blondeHairBuilt],
  ];
  for (const [id, acc] of accessoryList) {
    mountLayer(id, acc.geometry, acc.dogColors, acc.zoneColors);
  }

  if (kiraShowroomOutfit) {
    kiraShowroomOutfit.sync(KIRA_DEFAULT_CLOTH, KIRA_DEFAULT_SHORTS, true, 'pintado', false);
    rootGroup.add(kiraShowroomOutfit.group);
    totalTriangles += kiraShowroomOutfit.triangleCount;
  }

  const dispose = () => {
    kiraShowroomOutfit?.dispose();
    for (const id of ALL_LAYER_IDS) {
      if (!layers[id]) continue;
      layers[id].mesh.geometry.dispose();
      layers[id].material.dispose();
    }
  };

  return {
    variant,
    blinkTravelUpM: cfg.blinkTravelUpM,
    blinkTravelLoM: cfg.blinkTravelLoM,
    rootGroup,
    skeleton,
    bones,
    boneIndexByName,
    restTransforms,
    layers,
    kiraShowroomOutfit,
    audit: {
      headNonManifold: headRes.nonManifoldEdges,
      headOpenEdges: headRes.openEdges,
      neckWeldMaxGapMm,
      boneCount: bones.length,
      totalVertices,
      totalTriangles,
    },
    dispose,
  };
}

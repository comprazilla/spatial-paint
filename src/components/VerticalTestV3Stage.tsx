import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from '../engine/webglDetect';
import { X } from 'lucide-react';
import {
  buildVerticalTestV3LandmarkerData,
  VERT_CX_BACK,
  VERT_CX_SIDE,
  VERT_SHEET_H,
  VERT_SHEET_W,
  VERT_SIDE_SCALE,
  vertFaceZoomX,
  vertFaceZoomY,
  vertFrontX,
  vertFrontY,
  vertSideY,
  type VerticalTestLandmarkerData,
  type VerticalTestLandmarkFilter,
} from '../engine/verticalTestV3Landmarker';
import {
  buildVerticalTestV3Painted3D,
  clearVerticalTestV3Cache,
  type VerticalTestV3PaintedMesh,
} from '../engine/verticalTestV3PaintedCurved3D';
import type {
  ArticulatedVertTestV3Vertex3D,
  CurvedFlowVertTestV3Triangle3D,
} from '../engine/verticalTestV3True3DHeadBuilder';
import type {
  UnifiedActionId,
  UnifiedCameraAngle,
  UnifiedFocusId,
  UnifiedLightingState,
  UnifiedRigState,
  UnifiedStageHandle,
  UnifiedStyleMode,
} from './unifiedEngineTypes';

export const VERTICAL_TEST_SHEET_URL =
  '/assets/aistudio/12a5333c-1686-4cc0-825b-de625234c780_b3db1601.jpeg';

export type VerticalTestTracingPanel =
  | 'pose1_front'
  | 'face_zoom'
  | 'pose2_side'
  | 'pose3_back';

const FOCUS_BOXES: Record<
  UnifiedFocusId,
  { tx: number; ty: number; tz: number; dist: number }
> = {
  full: { tx: 0, ty: 610, tz: 0, dist: 2740 },
  face: { tx: 0, ty: 1094, tz: 14, dist: 420 },
  hands: { tx: 185, ty: 605, tz: 10, dist: 380 },
  feet: { tx: 0, ty: 155, tz: 18, dist: 680 },
};

const ANGLE_PRESETS: Record<
  UnifiedCameraAngle,
  { yaw: number; pitch: number }
> = {
  front: { yaw: 0, pitch: 0.02 },
  threeQuarter: { yaw: 0.54, pitch: 0.04 },
  // Na folha vertical, a Pose 2 (90°) olha para a esquerda -> camera em +X (yaw = +PI/2)
  profile: { yaw: Math.PI * 0.5, pitch: 0.02 },
  back: { yaw: Math.PI, pitch: 0.03 },
};

function actionToUniformId(action: UnifiedActionId): number {
  switch (action) {
    case 'walk':
      return 1.0;
    case 'jump':
      return 2.0;
    case 'sit':
      return 3.0;
    case 'clapFront':
      return 4.0;
    case 'armsUp':
      return 5.0;
    default:
      return 0.0;
  }
}

export interface VerticalTestV3StageProps {
  darkBg: boolean;
  styleMode: UnifiedStyleMode;
  lighting: UnifiedLightingState;
  rig: UnifiedRigState;
  showHair: boolean;
  showOutfit: boolean;
  showWireframe: boolean;
  autoRotate: boolean;
  landmarkFilter: VerticalTestLandmarkFilter;
  tracingMode: 'behind' | 'overlay' | 'off';
  tracingOpacity: number;
  tracingPanel: VerticalTestTracingPanel;
  pixelArtMode: boolean;
  pixelResHeight: number;
  showRefCard: boolean;
  onCloseRefCard?: () => void;
  onTriangleCountChange?: (count: number) => void;
  stageRef?: React.Ref<UnifiedStageHandle>;
}

/**
 * Constroi o plano de Papel Vegetal 1:1 para os 4 paineis da folha vertical 896x1200:
 *  - `pose1_front`: Vista Frontal 0° (esquerda)
 *  - `face_zoom`: Close do Rosto 0° (topo-centro)
 *  - `pose2_side`: Perfil Lateral 90° olhando para esquerda (abaixo-centro)
 *  - `pose3_back`: Costas 180° (abaixo-direita)
 * Usa BufferGeometry crua de 4 vertices.
 */
function buildVerticalTestTracingQuad(panel: VerticalTestTracingPanel): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();

  let positions: Float32Array;
  let uvs: Float32Array;
  let normals: Float32Array;

  if (panel === 'pose1_front') {
    const pxL = 26;
    const pxR = 448;
    const pyTop = 64;
    const pyBot = 1178;
    const xL = vertFrontX(pxL);
    const xR = vertFrontX(pxR);
    const yBot = vertFrontY(pyBot);
    const yTop = vertFrontY(pyTop);
    const uL = pxL / VERT_SHEET_W;
    const uR = pxR / VERT_SHEET_W;
    const vBot = 1 - pyBot / VERT_SHEET_H;
    const vTop = 1 - pyTop / VERT_SHEET_H;
    positions = new Float32Array([
      xL, yBot, 0,
      xR, yBot, 0,
      xR, yTop, 0,
      xL, yTop, 0,
    ]);
    uvs = new Float32Array([uL, vBot, uR, vBot, uR, vTop, uL, vTop]);
    normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  } else if (panel === 'face_zoom') {
    const pxL = 450;
    const pxR = 662;
    const pyTop = 94;
    const pyBot = 352;
    const xL = vertFaceZoomX(pxL);
    const xR = vertFaceZoomX(pxR);
    const yBot = vertFaceZoomY(pyBot);
    const yTop = vertFaceZoomY(pyTop);
    const uL = pxL / VERT_SHEET_W;
    const uR = pxR / VERT_SHEET_W;
    const vBot = 1 - pyBot / VERT_SHEET_H;
    const vTop = 1 - pyTop / VERT_SHEET_H;
    positions = new Float32Array([
      xL, yBot, 0,
      xR, yBot, 0,
      xR, yTop, 0,
      xL, yTop, 0,
    ]);
    uvs = new Float32Array([uL, vBot, uR, vBot, uR, vTop, uL, vTop]);
    normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  } else if (panel === 'pose2_side') {
    // Camera em +X olhando para -X: esquerda da tela = +Z (onde o nariz aponta), direita = -Z (costas)
    const pxL = 468;
    const pxR = 618;
    const pyTop = 456;
    const pyBot = 1170;
    const zL = (VERT_CX_SIDE - pxL) * VERT_SIDE_SCALE;
    const zR = (VERT_CX_SIDE - pxR) * VERT_SIDE_SCALE;
    const yBot = vertSideY(pyBot);
    const yTop = vertSideY(pyTop);
    const uL = pxL / VERT_SHEET_W;
    const uR = pxR / VERT_SHEET_W;
    const vBot = 1 - pyBot / VERT_SHEET_H;
    const vTop = 1 - pyTop / VERT_SHEET_H;
    positions = new Float32Array([
      0, yBot, zL,
      0, yBot, zR,
      0, yTop, zR,
      0, yTop, zL,
    ]);
    uvs = new Float32Array([uL, vBot, uR, vBot, uR, vTop, uL, vTop]);
    normals = new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
  } else {
    // Costas 180°: camera em -Z olhando para +Z (esquerda = +X, direita = -X)
    const pxL = 636;
    const pxR = 876;
    const pyTop = 456;
    const pyBot = 1170;
    const xLeft = -(pxL - VERT_CX_BACK) * VERT_SIDE_SCALE;
    const xRight = -(pxR - VERT_CX_BACK) * VERT_SIDE_SCALE;
    const yBot = vertSideY(pyBot);
    const yTop = vertSideY(pyTop);
    const uL = pxL / VERT_SHEET_W;
    const uR = pxR / VERT_SHEET_W;
    const vBot = 1 - pyBot / VERT_SHEET_H;
    const vTop = 1 - pyTop / VERT_SHEET_H;
    positions = new Float32Array([
      xLeft, yBot, 0,
      xRight, yBot, 0,
      xRight, yTop, 0,
      xLeft, yTop, 0,
    ]);
    uvs = new Float32Array([uL, vBot, uR, vBot, uR, vTop, uL, vTop]);
    normals = new Float32Array([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]);
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
  return geo;
}

/**
 * Constroi geometria crua de diamantes 3D (octaedros 8-tris manuais)
 * e linhas de contorno/esqueleto para os 250+ Landmarks.
 */
function buildLandmarkerOverlayGeometries(
  data: VerticalTestLandmarkerData,
  filter: VerticalTestLandmarkFilter
): {
  diamondGeo: THREE.BufferGeometry;
  lineGeo: THREE.BufferGeometry;
} {
  const activePts =
    filter === 'off'
      ? []
      : filter === 'all'
        ? data.points
        : data.points.filter((p) => p.group === filter);
  const activeSegs =
    filter === 'off'
      ? []
      : filter === 'all'
        ? data.segments
        : data.segments.filter((s) => s.group === filter);

  const dPos = new Float32Array(activePts.length * 24 * 3);
  const dCol = new Float32Array(activePts.length * 24 * 3);
  const tmpColor = new THREE.Color();

  const faces: Array<[number, number, number]> = [
    [0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2],
    [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5],
  ];

  let dp = 0;
  let dc = 0;
  for (let i = 0; i < activePts.length; i++) {
    const pt = activePts[i];
    const [cx, cy, cz] = pt.pos;
    // Pontos mais finos e precisos no Close do Rosto (para nao poluir olho/boca!)
    const r = pt.group === 'faceZoom' ? 2.4 : 5.4;
    tmpColor.set(pt.color);

    const corners: Array<[number, number, number]> = [
      [cx, cy + r, cz],
      [cx, cy - r, cz],
      [cx + r, cy, cz],
      [cx - r, cy, cz],
      [cx, cy, cz + r],
      [cx, cy, cz - r],
    ];

    for (let f = 0; f < 8; f++) {
      const [ia, ib, ic] = faces[f];
      const shade = f < 4 ? 1.0 : 0.78;
      const triPts = [corners[ia], corners[ib], corners[ic]];
      for (let k = 0; k < 3; k++) {
        dPos[dp++] = triPts[k][0];
        dPos[dp++] = triPts[k][1];
        dPos[dp++] = triPts[k][2];
        dCol[dc++] = tmpColor.r * shade;
        dCol[dc++] = tmpColor.g * shade;
        dCol[dc++] = tmpColor.b * shade;
      }
    }
  }

  const diamondGeo = new THREE.BufferGeometry();
  diamondGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  diamondGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  diamondGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 620, 0), 1800);

  const lPos = new Float32Array(activeSegs.length * 2 * 3);
  const lCol = new Float32Array(activeSegs.length * 2 * 3);
  let lp = 0;
  let lc = 0;
  for (let i = 0; i < activeSegs.length; i++) {
    const seg = activeSegs[i];
    tmpColor.set(seg.color);
    lPos[lp++] = seg.a[0];
    lPos[lp++] = seg.a[1];
    lPos[lp++] = seg.a[2];
    lPos[lp++] = seg.b[0];
    lPos[lp++] = seg.b[1];
    lPos[lp++] = seg.b[2];
    lCol[lc++] = tmpColor.r;
    lCol[lc++] = tmpColor.g;
    lCol[lc++] = tmpColor.b;
    lCol[lc++] = tmpColor.r;
    lCol[lc++] = tmpColor.g;
    lCol[lc++] = tmpColor.b;
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lCol, 3));
  lineGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 620, 0), 1800);

  return { diamondGeo, lineGeo };
}

/**
 * GLSL GPU Vertex Skinning V3 — Repouso em A-Pose Natural (896x1200 Teste Vertical):
 *  - Pescoço/Cabeça: (0, 982, -2)
 *  - Ombros A-Pose: (|X|=90, Y=936, Z=2) — repouso = A-Pose, uArmPose levanta ate V/Y-Pose
 *  - 5 Dedos individuais: Rodrigues em torno de aFingerPivot / aFingerAxis
 *  - Quadril: Y=625, Joelho: Y=387
 */
const VERT_TEST_GPU_V3_SKINNING_DECLS = /* glsl */ `
  attribute vec4 aMeta;        // x: zoneId, y: visKind (0=skin,1=hair,2=outfit), z: recessZ, w: mouthCavityDepth
  attribute vec4 aRigA;        // x: headRotW, y: armSide*armW, z: legSide*legW, w: shinW
  attribute vec4 aRigB;        // x: jawW, y: upperLipW, z: lowerLipW, w: eyelidW
  attribute vec4 aRigC;        // x: mouthCornerSide, y: lowerLidW, z: eyeGazeW, w: clothDrapeW
  attribute vec2 aRigD;        // x: hairSwayW, y: browW
  attribute vec4 aFingerPivot; // xyz: knucklePivot, w: phalanxW * fScale
  attribute vec3 aFingerAxis;  // normalized curlAxis

  uniform float uAction;       // 0=idle, 1=walk, 2=jump, 3=sit, 4=clapFront, 5=armsUp
  uniform float uActionTime;
  uniform float uArmPose;      // 0 = A-Pose (Folha Vertical), 1 = V/Y-Pose
  uniform float uFingerCurl;
  uniform float uSmile;
  uniform float uMouthOpen;
  uniform float uBlink;
  uniform float uEyeGazeX;
  uniform float uHeadYaw;
  uniform float uHeadPitch;
  uniform float uShowHair;
  uniform float uShowOutfit;

  vec2 rot2(vec2 v, float ang) {
    float c = cos(ang);
    float s = sin(ang);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  void evalVertTestGpuV3Skin(
    vec3 restPos,
    vec3 restNorm,
    out vec3 outPos,
    out vec3 outNorm,
    out bool hidden
  ) {
    hidden = false;
    if (aMeta.y > 0.5 && aMeta.y < 1.5 && uShowHair < 0.5) {
      hidden = true;
      outPos = restPos;
      outNorm = restNorm;
      return;
    }
    if (aMeta.y > 1.5 && uShowOutfit < 0.5) {
      hidden = true;
      outPos = restPos;
      outNorm = restNorm;
      return;
    }

    vec3 p = restPos;
    vec3 n = restNorm;
    float t = uActionTime;

    // 1. Boca 3D verdadeira, sorriso, sobrancelhas e palpebra inferior
    float smileAmt = clamp(uSmile, -0.5, 1.0);
    float posSmile = max(0.0, smileAmt);
    if (uMouthOpen > 0.001 || abs(smileAmt) > 0.001) {
      p.y += uMouthOpen * 1.6 * aRigB.y;
      p.z += uMouthOpen * 0.6 * aRigB.y;
      p.y -= uMouthOpen * (7.2 * aRigB.x + 1.8 * aRigB.z);
      p.z -= uMouthOpen * 1.8 * aRigB.x;
      if (abs(aRigC.x) > 0.5) {
        p.x += aRigC.x * smileAmt * 2.8;
        p.y += smileAmt * 2.4;
      }
      if (aMeta.w > 0.001) {
        p.z -= (1.0 - uMouthOpen) * 1.5;
      }
      p.y += posSmile * 2.4 * aRigC.y;
      p.z += posSmile * 0.45 * aRigC.y;
      p.y += smileAmt * 1.6 * aRigD.y;
    }

    // 2. Piscar 3D nas palpebras superiores e cilios
    if (uBlink > 0.001 && aRigB.w > 0.001) {
      p.y -= uBlink * 9.8 * aRigB.w;
      p.z += sin(uBlink * 3.14159265) * 0.9 * aRigB.w;
    }

    // 3. Olhar "Follow-Me" dentro da orbita concava
    if (aRigC.z > 0.001 && abs(uEyeGazeX) > 0.001) {
      float lx = clamp(uEyeGazeX, -1.0, 1.0);
      p.x += lx * 3.2 * aRigC.z;
      p.z -= lx * lx * 0.75 * aRigC.z;
    }

    // 4. Pescoco / Cabeca (Yaw & Pitch, pivo Y=982)
    float headW = aRigA.x;
    if (headW > 0.001 && (abs(uHeadYaw) > 0.001 || abs(uHeadPitch) > 0.001)) {
      float pitch = uHeadPitch * headW;
      float yaw = uHeadYaw * headW;
      vec2 yz = vec2(p.y - 982.0, p.z + 2.0);
      if (abs(pitch) > 0.001) {
        yz = rot2(yz, pitch);
        n.yz = rot2(n.yz, pitch);
      }
      float dx = p.x;
      float dz = yz.y;
      if (abs(yaw) > 0.001) {
        float cy = cos(yaw);
        float sy = sin(yaw);
        float nx = dx * cy + dz * sy;
        float nz = -dx * sy + dz * cy;
        dx = nx;
        dz = nz;
        float nnx = n.x * cy + n.z * sy;
        float nnz = -n.x * sy + n.z * cy;
        n.x = nnx;
        n.z = nnz;
      }
      p = vec3(dx, 982.0 + yz.x, -2.0 + dz);
    }

    // 5. Dobrar 5 Dedos Individuais (Rodrigues na GPU)
    if (abs(uFingerCurl) > 0.001 && aFingerPivot.w > 0.001) {
      float ang = uFingerCurl * 1.18 * aFingerPivot.w;
      if (abs(ang) > 0.001) {
        vec3 r = p - aFingerPivot.xyz;
        vec3 u = aFingerAxis;
        float cA = cos(ang);
        float sA = sin(ang);
        p = aFingerPivot.xyz + r * cA + cross(u, r) * sA + u * dot(u, r) * (1.0 - cA);
        n = n * cA + cross(u, n) * sA + u * dot(u, n) * (1.0 - cA);
      }
    }

    // 6. Bracos (Repouso = A-Pose! uArmPose levanta ate Y/V-Pose, pivo ombro |X|=90, Y=936)
    float armSigned = aRigA.y;
    float armW = abs(armSigned);
    if (armW > 0.001) {
      float armSide = armSigned >= 0.0 ? 1.0 : -1.0;
      float shX = armSide * 90.0;
      float abduc = armSide * uArmPose * 1.48 * armW;
      float pitchFwd = 0.0;
      float inward = 0.0;

      if (uAction > 4.5) {
        // armsUp: levanta para Pose Y
        float pulse = 0.5 + 0.5 * sin(t * 2.8);
        abduc = armSide * (1.42 + 0.14 * pulse) * armW;
        pitchFwd = 0.08 * armW;
      } else if (uAction > 3.5) {
        // clapFront: maos unidas a frente do peito
        float blend = 0.85 + 0.15 * sin(t * 3.4);
        abduc = armSide * 0.28 * blend * armW;
        pitchFwd = 1.08 * blend * armW;
        inward = -armSide * 74.0 * blend * armW;
      } else if (uAction > 2.5) {
        // sit: bracos relaxados um pouco a frente
        abduc = armSide * 0.12 * armW;
        pitchFwd = 0.36 * armW;
      } else if (uAction > 1.5) {
        // jump: impulso com bracos levantando
        float lift = max(0.0, sin(t * 3.6));
        abduc = armSide * (0.28 + 1.18 * lift) * armW;
        pitchFwd = 0.22 * lift * armW;
      } else if (uAction > 0.5) {
        // walk: balanco natural dos bracos em A-Pose
        float walkSwing = sin(t * 4.2) * 0.36;
        abduc = armSide * uArmPose * 0.35 * armW;
        pitchFwd = (armSide > 0.0 ? -walkSwing : walkSwing) * armW;
      }

      if (abs(abduc) > 0.001) {
        vec2 xy = rot2(vec2(p.x - shX, p.y - 936.0), abduc);
        p.x = shX + xy.x;
        p.y = 936.0 + xy.y;
        n.xy = rot2(n.xy, abduc);
      }
      if (abs(pitchFwd) > 0.001) {
        vec2 yz = rot2(vec2(p.y - 936.0, p.z - 2.0), pitchFwd);
        p.y = 936.0 + yz.x;
        p.z = 2.0 + yz.y;
        n.yz = rot2(n.yz, pitchFwd);
      }
      if (abs(inward) > 0.001) {
        p.x += inward;
        p.z += abs(inward) * 0.35;
      }
    }

    // 7. Pernas, Quadris (Y=625), Joelhos (Y=387), Saia Plissada e Cabelo Dinamico
    float legSigned = aRigA.z;
    float legW = abs(legSigned);
    float legSide = legSigned >= 0.0 ? 1.0 : -1.0;
    float shinW = aRigA.w;
    float drapeW = aRigC.w;
    float hairW = aRigD.x;
    float pelvisOffsetY = 0.0;

    if (uAction > 0.5 && uAction < 1.5) {
      float phase = t * 4.2;
      pelvisOffsetY = abs(cos(phase)) * 10.0 - 5.0;
      if (legW > 0.001) {
        float legPhase = legSide > 0.0 ? phase : phase + 3.14159265;
        float hipAng = sin(legPhase) * 0.38 * legW;
        float kneeAng = -max(0.0, -cos(legPhase)) * 0.58 * shinW;
        if (abs(kneeAng) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 387.0, p.z - 4.0), kneeAng);
          p.y = 387.0 + yz.x;
          p.z = 4.0 + yz.y;
          n.yz = rot2(n.yz, kneeAng);
        }
        if (abs(hipAng) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 625.0, p.z + 2.0), hipAng);
          p.y = 625.0 + yz.x;
          p.z = -2.0 + yz.y;
          n.yz = rot2(n.yz, hipAng);
        }
      }
      if (hairW > 0.001) {
        p.x += sin(phase) * 5.0 * hairW;
        p.z -= (2.5 + abs(sin(phase)) * 4.5) * hairW;
      }
      if (drapeW > 0.001) {
        p.z += sin(phase + p.x * 0.03) * 4.5 * drapeW;
      }
    } else if (uAction > 1.5 && uAction < 2.5) {
      float s = sin(t * 3.6);
      float flight = max(0.0, s);
      float crouch = max(0.0, -s);
      pelvisOffsetY = flight * 105.0 - crouch * 38.0;
      if (legW > 0.001) {
        float kneeBend = (-crouch * 0.62 - flight * 0.25) * shinW;
        float hipBend = (crouch * 0.42 + flight * 0.16) * legW;
        if (abs(kneeBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 387.0, p.z - 4.0), kneeBend);
          p.y = 387.0 + yz.x;
          p.z = 4.0 + yz.y;
          n.yz = rot2(n.yz, kneeBend);
        }
        if (abs(hipBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 625.0, p.z + 2.0), hipBend);
          p.y = 625.0 + yz.x;
          p.z = -2.0 + yz.y;
          n.yz = rot2(n.yz, hipBend);
        }
      }
      if (hairW > 0.001) {
        p.y += flight * 10.0 * hairW;
        p.z -= flight * 14.0 * hairW;
      }
    } else if (uAction > 2.5 && uAction < 3.5) {
      pelvisOffsetY = -138.0;
      if (legW > 0.001) {
        float kneeBend = -1.32 * shinW;
        float hipBend = 1.34 * legW;
        if (abs(kneeBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 387.0, p.z - 4.0), kneeBend);
          p.y = 387.0 + yz.x;
          p.z = 4.0 + yz.y;
          n.yz = rot2(n.yz, kneeBend);
        }
        if (abs(hipBend) > 0.001) {
          vec2 yz = rot2(vec2(p.y - 625.0, p.z + 2.0), hipBend);
          p.y = 625.0 + yz.x;
          p.z = -2.0 + yz.y;
          n.yz = rot2(n.yz, hipBend);
        }
      }
    } else if (hairW > 0.001 && uAction > 4.5) {
      p.x += sin(t * 2.4) * 3.5 * hairW;
    }

    p.y += pelvisOffsetY;

    if (uShowOutfit > 0.5 && aMeta.z < 0.999) {
      p.z *= aMeta.z;
    }

    outPos = p;
    outNorm = normalize(n);
  }
`;

const VERT_TEST_PAINTED_V3_VERTEX_SHADER = /* glsl */ `
  attribute vec3 color;
  ${VERT_TEST_GPU_V3_SKINNING_DECLS}

  varying vec3 vColor;
  varying float vZoneId;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 skinnedPos;
    vec3 skinnedNorm;
    bool hidden;
    evalVertTestGpuV3Skin(position, normal, skinnedPos, skinnedNorm, hidden);
    if (hidden) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vColor = vec3(0.0);
      vZoneId = 0.0;
      vWorldNormal = vec3(0.0, 1.0, 0.0);
      vWorldPos = vec3(0.0);
      return;
    }
    vColor = color;
    vZoneId = aMeta.x;
    vec4 worldPos = modelMatrix * vec4(skinnedPos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * skinnedNorm);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const VERT_TEST_WIRE_V3_VERTEX_SHADER = /* glsl */ `
  ${VERT_TEST_GPU_V3_SKINNING_DECLS}

  void main() {
    vec3 skinnedPos;
    vec3 skinnedNorm;
    bool hidden;
    evalVertTestGpuV3Skin(position, normal, skinnedPos, skinnedNorm, hidden);
    if (hidden) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec4 worldPos = modelMatrix * vec4(skinnedPos + skinnedNorm * 0.28, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const VERT_TEST_WIRE_V3_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uWireColor;
  uniform float uWireOpacity;
  void main() {
    gl_FragColor = vec4(uWireColor, uWireOpacity);
  }
`;

const VERT_TEST_PAINTED_V3_FRAGMENT_SHADER = /* glsl */ `
  uniform float uPaintStrength;
  uniform float uDarkBg;
  uniform float uStyleMode; // 0 = Pintado V3, 1 = Argila, 2 = Zonas, 3 = Normal
  uniform float uShadowStrength;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;

  varying vec3 vColor;
  varying float vZoneId;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float brushNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  vec3 zonePalette(float z) {
    if (z < 0.5) return vec3(0.96, 0.64, 0.50); // Cabeca/Rosto
    if (z < 1.5) return vec3(0.78, 0.80, 0.86); // Cabelo Prata Bob
    if (z < 2.5) return vec3(0.20, 0.72, 0.78); // Top Branco/Teal/Ouro
    if (z < 3.5) return vec3(0.14, 0.48, 0.52); // Saia Plissada
    if (z < 4.5) return vec3(0.95, 0.75, 0.25); // Bracos & 5 Dedos
    if (z < 5.5) return vec3(0.40, 0.42, 0.52); // Pernas & Meias 7/8
    return vec3(0.55, 0.36, 0.26);              // Botas Couro Marrom
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    if (!gl_FrontFacing) {
      N = -N;
    }

    float ndl = dot(N, normalize(uKeyDir));
    float wrapLight = clamp((ndl + 0.52) / 1.52, 0.0, 1.0);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float shadowAmt = clamp((1.0 - smoothstep(0.10, 0.90, wrapLight)) * uShadowStrength, 0.0, 1.0);

    if (uStyleMode > 2.5) {
      vec3 normCol = normalize(N) * 0.5 + 0.5;
      gl_FragColor = vec4(normCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (uStyleMode > 1.5) {
      vec3 zCol = zonePalette(vZoneId);
      float zShade = mix(1.08, 0.48, shadowAmt);
      float rimZ = pow(1.0 - ndv, 3.0) * 0.18;
      gl_FragColor = vec4(zCol * zShade + vec3(rimZ), 1.0);
      #include <colorspace_fragment>
      return;
    }

    if (uStyleMode > 0.5) {
      vec3 clayBase = vec3(0.79, 0.74, 0.69);
      float clayShade = mix(1.12, 0.38, shadowAmt);
      float clayTerm = exp(-pow((ndl - 0.05) / 0.30, 2.0)) * uShadowStrength;
      vec3 clayCol = clayBase * clayShade + vec3(0.06, 0.025, 0.012) * clayTerm;
      float clayRim = pow(1.0 - ndv, 3.2) * 0.22;
      clayCol += vec3(0.95, 0.92, 0.88) * clayRim;
      gl_FragColor = vec4(clayCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
    float isDarkInk = 1.0 - smoothstep(0.015, 0.085, luma);

    vec2 strokeCoord = vec2(vWorldPos.x * 0.05 + vWorldPos.z * 0.04, vWorldPos.y * 0.012);
    float bristle = brushNoise(strokeCoord * 2.0) * 0.65 + brushNoise(strokeCoord * 5.2 + 11.3) * 0.35;
    float subtleGrain = (bristle - 0.5) * 0.022 * uPaintStrength * (1.0 - isDarkInk);

    float curveShade = mix(1.06, 0.74, shadowAmt);
    float terminator = exp(-pow((ndl - 0.06) / 0.32, 2.0)) * (1.0 - isDarkInk) * uShadowStrength;
    vec3 warmTint = vec3(1.05, 0.94, 0.91);

    float fresnel = pow(1.0 - ndv, 2.8);
    float rimMask = fresnel * clamp(dot(N, normalize(uRimDir)) * 0.5 + 0.55, 0.0, 1.0) * (1.0 - isDarkInk);
    vec3 rimCol = uDarkBg > 0.5 ? vec3(0.84, 0.92, 1.0) : vec3(1.0, 0.97, 0.95);

    float edgeInk = pow(1.0 - ndv, 4.4) * 0.15 * uPaintStrength;

    vec3 col = vColor;
    col *= mix(1.0, curveShade, uPaintStrength * (1.0 - isDarkInk * 0.88));
    col = mix(col, col * warmTint, clamp(terminator * 0.22, 0.0, 0.38) * uPaintStrength);
    col += vec3(subtleGrain);
    col = mix(col, col + rimCol * 0.14, rimMask * uPaintStrength);
    col *= (1.0 - edgeInk);

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

const SHADOW_DISK_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHADOW_DISK_FRAGMENT = /* glsl */ `
  uniform float uDarkBg;
  uniform float uShadowStrength;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - 0.5) * 2.0);
    float a = smoothstep(1.0, 0.15, d) * (uDarkBg > 0.5 ? 0.36 : 0.18) * clamp(uShadowStrength, 0.3, 1.6);
    gl_FragColor = vec4(0.08, 0.08, 0.14, a);
  }
`;

const PIXEL_POST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const PIXEL_POST_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexelSize;
  uniform vec3 uBgColor;
  varying vec2 vUv;

  vec3 quantize16(vec3 c) {
    return floor(c * 24.0 + 0.5) / 24.0;
  }

  void main() {
    vec4 center = texture2D(tDiffuse, vUv);
    if (center.a < 0.05) {
      float aL = texture2D(tDiffuse, vUv + vec2(-uTexelSize.x, 0.0)).a;
      float aR = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).a;
      float aU = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).a;
      float aD = texture2D(tDiffuse, vUv + vec2(0.0, -uTexelSize.y)).a;
      if (max(max(aL, aR), max(aU, aD)) > 0.35) {
        gl_FragColor = vec4(0.10, 0.12, 0.16, 1.0);
        return;
      }
      gl_FragColor = vec4(uBgColor, 1.0);
      return;
    }
    gl_FragColor = vec4(quantize16(center.rgb), 1.0);
  }
`;

function classifyVertTestZoneId(tr: CurvedFlowVertTestV3Triangle3D): number {
  switch (tr.layer) {
    case 'headFace':
    case 'eyes':
      return 0.0;
    case 'hair':
      return 1.0;
    case 'topOutfit':
      return 2.0;
    case 'skirtOutfit':
      return 3.0;
    case 'stockings':
      return 5.0;
    case 'boots':
      return 6.0;
    default: {
      const my = (tr.a.rest[1] + tr.b.rest[1] + tr.c.rest[1]) / 3;
      const mx = Math.abs((tr.a.rest[0] + tr.b.rest[0] + tr.c.rest[0]) / 3);
      if (my >= 975 && mx < 70) return 0.0;
      if (mx >= 84 && my >= 550 && my <= 960) return 4.0;
      return 5.0;
    }
  }
}

function writeVertTestVertexSkinAttrs(
  v: ArticulatedVertTestV3Vertex3D,
  nx: number,
  ny: number,
  nz: number,
  cr: number,
  cg: number,
  cb: number,
  zoneId: number,
  visKind: number,
  vIdx: number,
  posArr: Float32Array,
  normArr: Float32Array,
  colArr: Float32Array,
  metaArr: Float32Array,
  rigAArr: Float32Array,
  rigBArr: Float32Array,
  rigCArr: Float32Array,
  rigDArr: Float32Array,
  fingerPivotArr: Float32Array,
  fingerAxisArr: Float32Array
): void {
  const i2 = vIdx * 2;
  const i3 = vIdx * 3;
  const i4 = vIdx * 4;

  posArr[i3] = v.rest[0];
  posArr[i3 + 1] = v.rest[1];
  posArr[i3 + 2] = v.rest[2];

  normArr[i3] = nx;
  normArr[i3 + 1] = ny;
  normArr[i3 + 2] = nz;

  colArr[i3] = cr;
  colArr[i3 + 1] = cg;
  colArr[i3 + 2] = cb;

  metaArr[i4] = zoneId;
  metaArr[i4 + 1] = visKind;
  metaArr[i4 + 2] = visKind === 0 ? (v.skinRecessZ ?? 1.0) : 1.0;
  metaArr[i4 + 3] = v.mouthCavityDepth ?? 0;

  rigAArr[i4] = v.headRotWeight ?? 0;
  rigAArr[i4 + 1] = (v.armSide ?? 0) * (v.armWeight ?? 0);
  rigAArr[i4 + 2] = (v.legSide ?? 0) * (v.legWeight ?? 0);
  rigAArr[i4 + 3] = v.shinWeight ?? 0;

  rigBArr[i4] = v.jawWeight ?? 0;
  rigBArr[i4 + 1] = v.upperLipWeight ?? 0;
  rigBArr[i4 + 2] = v.lowerLipWeight ?? 0;
  rigBArr[i4 + 3] = v.eyelidWeight ?? 0;

  rigCArr[i4] = v.mouthCornerSide ?? 0;
  rigCArr[i4 + 1] = v.lowerLidWeight ?? 0;
  rigCArr[i4 + 2] = v.eyeGazeWeight ?? 0;
  rigCArr[i4 + 3] = v.clothDrapeWeight ?? 0;

  rigDArr[i2] = v.hairSwayWeight ?? 0;
  rigDArr[i2 + 1] = v.browWeight ?? 0;

  if (v.phalanxWeight && v.knucklePivot && v.curlAxis) {
    const fScale = v.fingerIdx === 0 ? 0.72 : 0.92 + (v.fingerIdx ?? 1) * 0.05;
    fingerPivotArr[i4] = v.knucklePivot[0];
    fingerPivotArr[i4 + 1] = v.knucklePivot[1];
    fingerPivotArr[i4 + 2] = v.knucklePivot[2];
    fingerPivotArr[i4 + 3] = v.phalanxWeight * fScale;

    const ax = v.curlAxis[0];
    const ay = v.curlAxis[1];
    const az = v.curlAxis[2];
    const al = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
    fingerAxisArr[i3] = ax / al;
    fingerAxisArr[i3 + 1] = ay / al;
    fingerAxisArr[i3 + 2] = az / al;
  }
}

function buildStaticVertTestGpuV3Geometries(v3Mesh: VerticalTestV3PaintedMesh): {
  geo: THREE.BufferGeometry;
  wireGeo: THREE.BufferGeometry;
  counts: { skin: number; hair: number; outfit: number; total: number };
} {
  const tris = v3Mesh.triangles;
  const triCount = tris.length;
  const vCount = triCount * 3;

  const posArr = new Float32Array(vCount * 3);
  const normArr = new Float32Array(vCount * 3);
  const colArr = new Float32Array(vCount * 3);
  const metaArr = new Float32Array(vCount * 4);
  const rigAArr = new Float32Array(vCount * 4);
  const rigBArr = new Float32Array(vCount * 4);
  const rigCArr = new Float32Array(vCount * 4);
  const rigDArr = new Float32Array(vCount * 2);
  const fingerPivotArr = new Float32Array(vCount * 4);
  const fingerAxisArr = new Float32Array(vCount * 3);

  let baseTriCount = 0;
  let skinCount = 0;
  let hairCount = 0;
  let outfitCount = 0;

  for (let i = 0; i < triCount; i++) {
    const tr = tris[i];
    if (tr.role === 'base') baseTriCount++;
    const isHair = tr.layer === 'hair';
    const isOutfit =
      tr.layer === 'topOutfit' ||
      tr.layer === 'skirtOutfit' ||
      tr.layer === 'stockings' ||
      tr.layer === 'boots';
    const visKind = isHair ? 1 : isOutfit ? 2 : 0;
    if (visKind === 1) hairCount++;
    else if (visKind === 2) outfitCount++;
    else skinCount++;

    const ax = tr.a.rest[0], ay = tr.a.rest[1], az = tr.a.rest[2];
    const bx = tr.b.rest[0], by = tr.b.rest[1], bz = tr.b.rest[2];
    const cx = tr.c.rest[0], cy = tr.c.rest[1], cz = tr.c.rest[2];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const [cr, cg, cb] = tr.colorLin;
    const zoneId = classifyVertTestZoneId(tr);
    const baseV = i * 3;
    writeVertTestVertexSkinAttrs(
      tr.a, nx, ny, nz, cr, cg, cb, zoneId, visKind, baseV,
      posArr, normArr, colArr, metaArr, rigAArr, rigBArr, rigCArr, rigDArr, fingerPivotArr, fingerAxisArr
    );
    writeVertTestVertexSkinAttrs(
      tr.b, nx, ny, nz, cr, cg, cb, zoneId, visKind, baseV + 1,
      posArr, normArr, colArr, metaArr, rigAArr, rigBArr, rigCArr, rigDArr, fingerPivotArr, fingerAxisArr
    );
    writeVertTestVertexSkinAttrs(
      tr.c, nx, ny, nz, cr, cg, cb, zoneId, visKind, baseV + 2,
      posArr, normArr, colArr, metaArr, rigAArr, rigBArr, rigCArr, rigDArr, fingerPivotArr, fingerAxisArr
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(metaArr, 4));
  geo.setAttribute('aRigA', new THREE.BufferAttribute(rigAArr, 4));
  geo.setAttribute('aRigB', new THREE.BufferAttribute(rigBArr, 4));
  geo.setAttribute('aRigC', new THREE.BufferAttribute(rigCArr, 4));
  geo.setAttribute('aRigD', new THREE.BufferAttribute(rigDArr, 2));
  geo.setAttribute('aFingerPivot', new THREE.BufferAttribute(fingerPivotArr, 4));
  geo.setAttribute('aFingerAxis', new THREE.BufferAttribute(fingerAxisArr, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 610, 0), 1800);

  const wireIndices = new Uint32Array(baseTriCount * 6);
  let wi = 0;
  for (let i = 0; i < triCount; i++) {
    if (tris[i].role !== 'base') continue;
    const b = i * 3;
    wireIndices[wi++] = b;
    wireIndices[wi++] = b + 1;
    wireIndices[wi++] = b + 1;
    wireIndices[wi++] = b + 2;
    wireIndices[wi++] = b + 2;
    wireIndices[wi++] = b;
  }

  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', geo.getAttribute('position'));
  wireGeo.setAttribute('normal', geo.getAttribute('normal'));
  wireGeo.setAttribute('aMeta', geo.getAttribute('aMeta'));
  wireGeo.setAttribute('aRigA', geo.getAttribute('aRigA'));
  wireGeo.setAttribute('aRigB', geo.getAttribute('aRigB'));
  wireGeo.setAttribute('aRigC', geo.getAttribute('aRigC'));
  wireGeo.setAttribute('aRigD', geo.getAttribute('aRigD'));
  wireGeo.setAttribute('aFingerPivot', geo.getAttribute('aFingerPivot'));
  wireGeo.setAttribute('aFingerAxis', geo.getAttribute('aFingerAxis'));
  wireGeo.setIndex(new THREE.BufferAttribute(wireIndices, 1));
  wireGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 610, 0), 1800);

  return {
    geo,
    wireGeo,
    counts: { skin: skinCount, hair: hairCount, outfit: outfitCount, total: triCount },
  };
}

function buildRawFloorShadowQuad(halfSize: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const s = halfSize;
  geo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([-s, 0, -s, s, 0, -s, s, 0, s, -s, 0, s]),
      3
    )
  );
  geo.setAttribute(
    'uv',
    new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
  );
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 0, 3, 2]), 1));
  return geo;
}

export const VerticalTestV3Stage: React.FC<VerticalTestV3StageProps> = ({
  darkBg,
  styleMode,
  lighting,
  rig,
  showHair,
  showOutfit,
  showWireframe,
  autoRotate,
  landmarkFilter,
  tracingMode,
  tracingOpacity,
  tracingPanel,
  pixelArtMode,
  pixelResHeight,
  showRefCard,
  onCloseRefCard,
  onTriangleCountChange,
  stageRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const renderNowRef = useRef<(() => void) | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const v3ShellMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const v3WireMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const wireLinesRef = useRef<THREE.LineSegments | null>(null);
  const shadowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const tracingMeshRef = useRef<THREE.Mesh | null>(null);
  const tracingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const tracingGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const lmDiamondMeshRef = useRef<THREE.Mesh | null>(null);
  const lmLineMeshRef = useRef<THREE.LineSegments | null>(null);
  const lmDiamondGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const lmLineGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const triCountsRef = useRef({ skin: 0, hair: 0, outfit: 0, total: 0 });
  const onTriangleCountChangeRef = useRef(onTriangleCountChange);
  onTriangleCountChangeRef.current = onTriangleCountChange;

  const v3PaintedMesh = useMemo(() => buildVerticalTestV3Painted3D(), []);
  const landmarkerData = useMemo(() => buildVerticalTestV3LandmarkerData(), []);
  useEffect(() => () => clearVerticalTestV3Cache(), []);

  const orbitRef = useRef({
    yaw: 0.0,
    pitch: 0.02,
    dist: 2740,
    tx: 0,
    ty: 610,
    tz: 0,
    targetYaw: 0.0,
    targetPitch: 0.02,
    targetDist: 2740,
    targetTx: 0,
    targetTy: 610,
    targetTz: 0,
    autoRotate: false,
    dirty: true,
  });

  const liveStateRef = useRef({
    rig,
    showHair,
    showOutfit,
    darkBg,
    pixelArtMode,
    pixelResHeight,
  });
  liveStateRef.current = {
    rig,
    showHair,
    showOutfit,
    darkBg,
    pixelArtMode,
    pixelResHeight,
  };

  useEffect(() => {
    orbitRef.current.autoRotate = autoRotate;
    if (autoRotate) orbitRef.current.dirty = true;
  }, [autoRotate]);

  useImperativeHandle(
    stageRef,
    () => ({
      selectAngle: (angle) => {
        const p = ANGLE_PRESETS[angle];
        orbitRef.current.targetYaw = p.yaw;
        orbitRef.current.targetPitch = p.pitch;
        orbitRef.current.dirty = true;
      },
      selectFocus: (focus) => {
        const f = FOCUS_BOXES[focus];
        orbitRef.current.targetTx = f.tx;
        orbitRef.current.targetTy = f.ty;
        orbitRef.current.targetTz = f.tz;
        orbitRef.current.targetDist = f.dist;
        orbitRef.current.dirty = true;
      },
      zoomBy: (factor) => {
        orbitRef.current.targetDist = Math.max(
          220,
          Math.min(3900, orbitRef.current.targetDist * factor)
        );
        orbitRef.current.dirty = true;
      },
      resetCamera: () => {
        const f = FOCUS_BOXES.full;
        orbitRef.current.targetYaw = 0.0;
        orbitRef.current.targetPitch = 0.02;
        orbitRef.current.targetDist = f.dist;
        orbitRef.current.targetTx = f.tx;
        orbitRef.current.targetTy = f.ty;
        orbitRef.current.targetTz = f.tz;
        orbitRef.current.dirty = true;
      },
      exportPng: () => {
        renderNowRef.current?.();
        const canvas = canvasElRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = `teste-vertical-v3-${styleMode}-${rig.action}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
      },
    }),
    [styleMode, rig.action]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const bgColor = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    scene.background = bgColor;
    scene.fog = new THREE.Fog(bgColor, 3600, 7600);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      28,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      15,
      10000
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = detectSoftwareWebGL(renderer.getContext());
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const root = new THREE.Group();
    scene.add(root);

    const { geo, wireGeo, counts } = buildStaticVertTestGpuV3Geometries(v3PaintedMesh);
    triCountsRef.current = counts;
    onTriangleCountChangeRef.current?.(
      counts.skin + (showHair ? counts.hair : 0) + (showOutfit ? counts.outfit : 0)
    );

    const sharedSkinUniforms = {
      uAction: { value: actionToUniformId(rig.action) },
      uActionTime: { value: rig.poseScrub * Math.PI * 2 },
      uArmPose: { value: rig.armPose },
      uFingerCurl: { value: rig.fingerCurl },
      uSmile: { value: rig.smile },
      uMouthOpen: { value: rig.mouthOpen },
      uBlink: { value: rig.blink },
      uEyeGazeX: { value: rig.eyeGazeX },
      uHeadYaw: { value: rig.headYaw },
      uHeadPitch: { value: rig.headPitch },
      uShowHair: { value: showHair ? 1.0 : 0.0 },
      uShowOutfit: { value: showOutfit ? 1.0 : 0.0 },
    };

    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const v3ShellMat = new THREE.ShaderMaterial({
      vertexShader: VERT_TEST_PAINTED_V3_VERTEX_SHADER,
      fragmentShader: VERT_TEST_PAINTED_V3_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      uniforms: {
        ...sharedSkinUniforms,
        uPaintStrength: { value: 1.0 },
        uDarkBg: { value: darkBg ? 1.0 : 0.0 },
        uStyleMode: { value: 0.0 },
        uShadowStrength: { value: lighting.shadowStrength },
        uKeyDir: {
          value: new THREE.Vector3(Math.sin(rad) * 0.85, 0.50, Math.cos(rad) * 0.72).normalize(),
        },
        uRimDir: {
          value: new THREE.Vector3(-Math.sin(rad) * 0.75, 0.35, -Math.cos(rad) * 0.72).normalize(),
        },
      },
    });
    v3ShellMatRef.current = v3ShellMat;

    const v3WireMat = new THREE.ShaderMaterial({
      vertexShader: VERT_TEST_WIRE_V3_VERTEX_SHADER,
      fragmentShader: VERT_TEST_WIRE_V3_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...sharedSkinUniforms,
        uWireColor: { value: new THREE.Color(darkBg ? 0x38bdf8 : 0x1e293b) },
        uWireOpacity: { value: darkBg ? 0.52 : 0.58 },
      },
    });
    v3WireMatRef.current = v3WireMat;

    const mesh = new THREE.Mesh(geo, v3ShellMat);
    mesh.frustumCulled = false;
    const wireLines = new THREE.LineSegments(wireGeo, v3WireMat);
    wireLines.frustumCulled = false;
    wireLines.visible = showWireframe;
    wireLinesRef.current = wireLines;
    root.add(mesh);
    root.add(wireLines);

    const shadowGeo = buildRawFloorShadowQuad(240);
    const shadowMat = new THREE.ShaderMaterial({
      vertexShader: SHADOW_DISK_VERTEX,
      fragmentShader: SHADOW_DISK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uDarkBg: { value: darkBg ? 1.0 : 0.0 },
        uShadowStrength: { value: lighting.shadowStrength },
      },
    });
    shadowMatRef.current = shadowMat;
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.set(0, -1.5, 10);
    root.add(shadowPlane);

    // Papel Vegetal 1:1 para os 4 paineis da folha vertical 896x1200
    const texLoader = new THREE.TextureLoader();
    const refTex = texLoader.load(VERTICAL_TEST_SHEET_URL, () => {
      orbitRef.current.dirty = true;
    });
    refTex.colorSpace = THREE.SRGBColorSpace;
    refTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const tracingGeo = buildVerticalTestTracingQuad(tracingPanel);
    tracingGeoRef.current = tracingGeo;
    const tracingMat = new THREE.MeshBasicMaterial({
      map: refTex,
      transparent: true,
      opacity: tracingOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    tracingMatRef.current = tracingMat;

    const tracingMesh = new THREE.Mesh(tracingGeo, tracingMat);
    const applyTracingPlacement = (
      mode: 'behind' | 'overlay' | 'off',
      panel: VerticalTestTracingPanel
    ) => {
      tracingMesh.visible = mode !== 'off';
      tracingMat.depthTest = mode !== 'overlay';
      tracingMesh.renderOrder = mode === 'overlay' ? 20 : 0;
      if (panel === 'pose1_front') {
        tracingMesh.position.set(0, 0, mode === 'overlay' ? 140 : -220);
      } else if (panel === 'face_zoom') {
        tracingMesh.position.set(0, 0, mode === 'overlay' ? 120 : -150);
      } else if (panel === 'pose2_side') {
        // Camera em +X: sobre = +220, atras = -220
        tracingMesh.position.set(mode === 'overlay' ? 220 : -220, 0, 0);
      } else {
        // Costas 180°: camera em -Z -> sobre = -220, atras = +220
        tracingMesh.position.set(0, 0, mode === 'overlay' ? -220 : 220);
      }
    };
    applyTracingPlacement(tracingMode, tracingPanel);
    tracingMeshRef.current = tracingMesh;
    root.add(tracingMesh);

    // Landmarker 3D Overlay (254+ pontos densos com Close do Rosto 118+ pts)
    const { diamondGeo, lineGeo } = buildLandmarkerOverlayGeometries(
      landmarkerData,
      landmarkFilter
    );
    lmDiamondGeoRef.current = diamondGeo;
    lmLineGeoRef.current = lineGeo;

    const lmDiamondMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.94,
    });
    const lmLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.78,
    });

    const lmDiamondMesh = new THREE.Mesh(diamondGeo, lmDiamondMat);
    lmDiamondMesh.renderOrder = 31;
    lmDiamondMesh.frustumCulled = false;
    lmDiamondMesh.visible = landmarkFilter !== 'off';
    lmDiamondMeshRef.current = lmDiamondMesh;

    const lmLineMesh = new THREE.LineSegments(lineGeo, lmLineMat);
    lmLineMesh.renderOrder = 30;
    lmLineMesh.frustumCulled = false;
    lmLineMesh.visible = landmarkFilter !== 'off';
    lmLineMeshRef.current = lmLineMesh;

    root.add(lmLineMesh);
    root.add(lmDiamondMesh);

    // Dual-Pass 16-bit Pixel Art Post-Processing (Fullscreen Clip Triangle)
    const postScene = new THREE.Scene();
    const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fsTriGeo = new THREE.BufferGeometry();
    fsTriGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    const postUniforms = {
      tDiffuse: { value: null as THREE.Texture | null },
      uTexelSize: { value: new THREE.Vector2(1 / 160, 1 / 160) },
      uBgColor: { value: new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8') },
    };
    const postMat = new THREE.ShaderMaterial({
      vertexShader: PIXEL_POST_VERT,
      fragmentShader: PIXEL_POST_FRAG,
      uniforms: postUniforms,
      depthTest: false,
      depthWrite: false,
    });
    const postMesh = new THREE.Mesh(fsTriGeo, postMat);
    postMesh.frustumCulled = false;
    postScene.add(postMesh);

    let pixelRT: THREE.WebGLRenderTarget | null = null;
    let lastRtW = 0;
    let lastRtH = 0;

    const ensurePixelRT = (rw: number, rh: number) => {
      if (pixelRT && lastRtW === rw && lastRtH === rh) return pixelRT;
      if (pixelRT) pixelRT.dispose();
      pixelRT = new THREE.WebGLRenderTarget(rw, rh, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
      });
      lastRtW = rw;
      lastRtH = rh;
      postUniforms.tDiffuse.value = pixelRT.texture;
      postUniforms.uTexelSize.value.set(1 / rw, 1 / rh);
      return pixelRT;
    };

    let dragging = false;
    let panning = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      panning = e.button === 2 || e.shiftKey;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      const o = orbitRef.current;
      if (panning) {
        const scale = o.targetDist * 0.00095;
        const cosY = Math.cos(o.targetYaw);
        const sinY = Math.sin(o.targetYaw);
        o.targetTx -= dx * scale * cosY;
        o.targetTz += dx * scale * sinY;
        o.targetTy += dy * scale;
      } else {
        o.targetYaw -= dx * 0.0075;
        o.targetPitch = Math.max(-0.85, Math.min(0.85, o.targetPitch + dy * 0.0065));
      }
      o.dirty = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      panning = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const o = orbitRef.current;
      o.targetDist = Math.max(220, Math.min(3900, o.targetDist * (1 + e.deltaY * 0.0011)));
      o.dirty = true;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    domEl.addEventListener('contextmenu', onContextMenu);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      orbitRef.current.dirty = true;
    });
    ro.observe(container);

    const bgLightColor = new THREE.Color('#f4f0e8');
    const bgDarkColor = new THREE.Color('#0b1220');

    const syncCameraAndRender = () => {
      const o = orbitRef.current;
      const lp = liveStateRef.current;
      const cosP = Math.cos(o.pitch);
      const sinP = Math.sin(o.pitch);
      const cosY = Math.cos(o.yaw);
      const sinY = Math.sin(o.yaw);
      camera.position.set(
        o.tx + o.dist * cosP * sinY,
        o.ty + o.dist * sinP,
        o.tz + o.dist * cosP * cosY
      );
      camera.lookAt(o.tx, o.ty, o.tz);

      if (lp.pixelArtMode) {
        const aspect = Math.max(0.3, camera.aspect);
        const rh = Math.max(64, Math.min(256, Math.round(lp.pixelResHeight)));
        const rw = Math.max(64, Math.round(rh * aspect));
        const rt = ensurePixelRT(rw, rh);
        const prevShadowVis = shadowPlane.visible;
        const prevTracingVis = tracingMesh.visible;
        const prevBg = scene.background;
        shadowPlane.visible = false;
        tracingMesh.visible = false;
        scene.background = null;

        renderer.setRenderTarget(rt);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);

        const activeBg = lp.darkBg ? bgDarkColor : bgLightColor;
        postUniforms.uBgColor.value.copy(activeBg);
        renderer.setRenderTarget(null);
        renderer.setClearColor(activeBg, 1);
        renderer.clear();
        renderer.render(postScene, postCam);

        scene.background = prevBg;
        shadowPlane.visible = prevShadowVis;
        tracingMesh.visible = prevTracingVis;
      } else {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      }
    };
    renderNowRef.current = syncCameraAndRender;

    let rafId = 0;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      const o = orbitRef.current;
      const lp = liveStateRef.current;

      if (o.autoRotate && !dragging) {
        o.targetYaw += 0.0055;
        o.dirty = true;
      }

      const isAnimatedAction =
        !lp.rig.paused &&
        (lp.rig.action === 'walk' ||
          lp.rig.action === 'jump' ||
          lp.rig.action === 'armsUp' ||
          lp.rig.action === 'clapFront' ||
          lp.rig.expression === 'falando');

      if (isAnimatedAction) {
        const tSec = nowMs * 0.001;
        sharedSkinUniforms.uActionTime.value = tSec;
        sharedSkinUniforms.uMouthOpen.value =
          lp.rig.expression === 'falando'
            ? 0.25 +
              0.42 * Math.max(0, Math.sin(tSec * 10.5)) +
              0.24 * Math.max(0, Math.sin(tSec * 17.3 + 0.9))
            : lp.rig.mouthOpen;
        o.dirty = true;
      }

      const dYaw = o.targetYaw - o.yaw;
      const dPitch = o.targetPitch - o.pitch;
      const dDist = o.targetDist - o.dist;
      const dTx = o.targetTx - o.tx;
      const dTy = o.targetTy - o.ty;
      const dTz = o.targetTz - o.tz;

      const moving =
        Math.abs(dYaw) > 1e-4 ||
        Math.abs(dPitch) > 1e-4 ||
        Math.abs(dDist) > 0.05 ||
        Math.abs(dTx) > 0.02 ||
        Math.abs(dTy) > 0.02 ||
        Math.abs(dTz) > 0.02;

      if (!moving && !o.dirty) return;

      const damp = 0.22;
      o.yaw += dYaw * damp;
      o.pitch += dPitch * damp;
      o.dist += dDist * damp;
      o.tx += dTx * damp;
      o.ty += dTy * damp;
      o.tz += dTz * damp;
      o.dirty = moving;

      syncCameraAndRender();
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      renderNowRef.current = null;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('contextmenu', onContextMenu);
      geo.dispose();
      wireGeo.dispose();
      v3ShellMat.dispose();
      v3WireMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      tracingGeoRef.current?.dispose();
      tracingMat.dispose();
      refTex.dispose();
      lmDiamondGeoRef.current?.dispose();
      lmLineGeoRef.current?.dispose();
      lmDiamondMat.dispose();
      lmLineMat.dispose();
      fsTriGeo.dispose();
      postMat.dispose();
      if (pixelRT) pixelRT.dispose();
      envRT.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      v3ShellMatRef.current = null;
      v3WireMatRef.current = null;
      shadowMatRef.current = null;
      wireLinesRef.current = null;
      tracingMeshRef.current = null;
      tracingGeoRef.current = null;
      tracingMatRef.current = null;
      lmDiamondMeshRef.current = null;
      lmLineMeshRef.current = null;
      lmDiamondGeoRef.current = null;
      lmLineGeoRef.current = null;
      canvasElRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v3PaintedMesh]);

  // Tema, acabamento e iluminacao
  useEffect(() => {
    const bgColor = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    if (sceneRef.current) {
      sceneRef.current.background = bgColor;
      sceneRef.current.fog = new THREE.Fog(bgColor, 3600, 7600);
    }
    const rad = (lighting.lightAngleDeg * Math.PI) / 180;
    const kx = Math.sin(rad) * 0.85;
    const ky = 0.50;
    const kz = Math.cos(rad) * 0.72;
    if (v3ShellMatRef.current) {
      v3ShellMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      v3ShellMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
      v3ShellMatRef.current.uniforms.uKeyDir.value.set(kx, ky, kz).normalize();
      v3ShellMatRef.current.uniforms.uRimDir.value.set(-kx, 0.35, -kz).normalize();
      const modeVal =
        styleMode === 'normal'
          ? 3.0
          : styleMode === 'zonas'
            ? 2.0
            : styleMode === 'argila'
              ? 1.0
              : 0.0;
      v3ShellMatRef.current.uniforms.uStyleMode.value = modeVal;
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
      shadowMatRef.current.uniforms.uShadowStrength.value = lighting.shadowStrength;
    }
    if (v3WireMatRef.current) {
      v3WireMatRef.current.uniforms.uWireColor.value.setHex(darkBg ? 0x38bdf8 : 0x1e293b);
      v3WireMatRef.current.uniforms.uWireOpacity.value = darkBg ? 0.52 : 0.58;
    }
    orbitRef.current.dirty = true;
  }, [darkBg, styleMode, lighting.lightAngleDeg, lighting.shadowStrength, pixelArtMode, pixelResHeight]);

  useEffect(() => {
    if (wireLinesRef.current) {
      wireLinesRef.current.visible = showWireframe;
    }
    orbitRef.current.dirty = true;
  }, [showWireframe]);

  // Papel Vegetal 1:1 (4 Paineis da Folha Vertical)
  useEffect(() => {
    const mesh = tracingMeshRef.current;
    const mat = tracingMatRef.current;
    if (!mesh || !mat) return;
    mesh.visible = tracingMode !== 'off';
    mat.opacity = tracingOpacity;
    mat.depthTest = tracingMode !== 'overlay';
    mesh.renderOrder = tracingMode === 'overlay' ? 20 : 0;
    if (tracingPanel === 'pose1_front') {
      mesh.position.set(0, 0, tracingMode === 'overlay' ? 140 : -220);
    } else if (tracingPanel === 'face_zoom') {
      mesh.position.set(0, 0, tracingMode === 'overlay' ? 120 : -150);
    } else if (tracingPanel === 'pose2_side') {
      mesh.position.set(tracingMode === 'overlay' ? 220 : -220, 0, 0);
    } else {
      mesh.position.set(0, 0, tracingMode === 'overlay' ? -220 : 220);
    }
    orbitRef.current.dirty = true;
  }, [tracingMode, tracingOpacity, tracingPanel]);

  useEffect(() => {
    const mesh = tracingMeshRef.current;
    if (!mesh) return;
    const oldGeo = tracingGeoRef.current;
    const newGeo = buildVerticalTestTracingQuad(tracingPanel);
    mesh.geometry = newGeo;
    tracingGeoRef.current = newGeo;
    oldGeo?.dispose();
    orbitRef.current.dirty = true;
  }, [tracingPanel]);

  // Filtro de Landmarker (Close Rosto 118+ / Pose 1 / Pose 2 / Pose 3 / Todos 254+ / Off)
  useEffect(() => {
    const dMesh = lmDiamondMeshRef.current;
    const lMesh = lmLineMeshRef.current;
    if (!dMesh || !lMesh) return;
    const { diamondGeo, lineGeo } = buildLandmarkerOverlayGeometries(
      landmarkerData,
      landmarkFilter
    );
    const oldD = lmDiamondGeoRef.current;
    const oldL = lmLineGeoRef.current;
    dMesh.geometry = diamondGeo;
    lMesh.geometry = lineGeo;
    lmDiamondGeoRef.current = diamondGeo;
    lmLineGeoRef.current = lineGeo;
    oldD?.dispose();
    oldL?.dispose();
    const vis = landmarkFilter !== 'off';
    dMesh.visible = vis;
    lMesh.visible = vis;
    orbitRef.current.dirty = true;
  }, [landmarkerData, landmarkFilter]);

  useEffect(() => {
    const mat = v3ShellMatRef.current;
    if (mat) {
      mat.uniforms.uAction.value = actionToUniformId(rig.action);
      if (rig.paused || rig.action === 'idle' || rig.action === 'sit') {
        mat.uniforms.uActionTime.value = rig.poseScrub * Math.PI * 2;
      }
      mat.uniforms.uArmPose.value = rig.armPose;
      mat.uniforms.uFingerCurl.value = rig.fingerCurl;
      mat.uniforms.uSmile.value = rig.smile;
      mat.uniforms.uMouthOpen.value = rig.mouthOpen;
      mat.uniforms.uBlink.value = rig.blink;
      mat.uniforms.uEyeGazeX.value = rig.eyeGazeX;
      mat.uniforms.uHeadYaw.value = rig.headYaw;
      mat.uniforms.uHeadPitch.value = rig.headPitch;
      mat.uniforms.uShowHair.value = showHair ? 1.0 : 0.0;
      mat.uniforms.uShowOutfit.value = showOutfit ? 1.0 : 0.0;
      const c = triCountsRef.current;
      onTriangleCountChangeRef.current?.(
        c.skin + (showHair ? c.hair : 0) + (showOutfit ? c.outfit : 0)
      );
      orbitRef.current.dirty = true;
    }
  }, [rig, showHair, showOutfit]);

  return (
    <div className="relative w-full h-full select-none overflow-hidden">
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
      />

      {showRefCard && (
        <div
          className={`absolute top-16 left-3 z-20 w-[216px] rounded-xl border overflow-hidden shadow-xl transition-colors ${
            darkBg
              ? 'bg-slate-900/95 border-slate-700 text-slate-100'
              : 'bg-white/95 border-stone-300 text-slate-800'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-500/20 text-[10.5px] font-semibold">
            <span>Folha Elisa 3:4 (896×1200)</span>
            {onCloseRefCard && (
              <button
                type="button"
                onClick={onCloseRefCard}
                className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer"
                title="Fechar referência"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <img
            src={VERTICAL_TEST_SHEET_URL}
            alt="Character Design Sheet Elisa 896x1200"
            className="w-full h-auto block object-contain bg-[#141e2d]"
          />
        </div>
      )}
    </div>
  );
};

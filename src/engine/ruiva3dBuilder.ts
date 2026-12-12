import * as THREE from 'three';
import {
  RUIVA_3D_PALETTE,
  getRuiva3DHairPoly,
} from './ruiva3dLandmarker';
import {
  Pt2,
  RgbLin,
  dedupePoly,
  fastSignedDist,
  sampleCatmullRom,
  triangulateContinuousPolygon,
} from './mayaOilBrushPainting';

export type Ruiva3DLayerId =
  | 'headFace'
  | 'bodySkin'
  | 'topOutfit'
  | 'bottomOutfit'
  | 'hair';

export interface Ruiva3DBuildResult {
  geometry: THREE.BufferGeometry;
  layerMeshes: Record<Ruiva3DLayerId, THREE.BufferGeometry>;
  stats: {
    vertices: number;
    triangles: number;
    layerTriangles: Record<Ruiva3DLayerId, number>;
  };
}

interface VertexPushAcc {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
  bodyRig: number[];
  fingerRig: number[];
  faceMouthRig: number[];
  faceEyeRig: number[];
  vertexCount: number;
}

function hexToRgbLin(hex: string): RgbLin {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const toLin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [toLin(r), toLin(g), toLin(b)];
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createLayerAcc(): VertexPushAcc {
  return {
    positions: [],
    normals: [],
    colors: [],
    indices: [],
    bodyRig: [],
    fingerRig: [],
    faceMouthRig: [],
    faceEyeRig: [],
    vertexCount: 0,
  };
}

export function buildRuiva3DProceduralModel(): Ruiva3DBuildResult {
  const layers: Record<Ruiva3DLayerId, VertexPushAcc> = {
    headFace: createLayerAcc(),
    bodySkin: createLayerAcc(),
    topOutfit: createLayerAcc(),
    bottomOutfit: createLayerAcc(),
    hair: createLayerAcc(),
  };

  const skinLin = hexToRgbLin(RUIVA_3D_PALETTE.skinBase);
  const skinShadowLin = hexToRgbLin(RUIVA_3D_PALETTE.skinShadow);
  const hairLin = hexToRgbLin(RUIVA_3D_PALETTE.hairBase);
  const hairHighLin = hexToRgbLin(RUIVA_3D_PALETTE.hairHighlight);
  const outfitLin = hexToRgbLin(RUIVA_3D_PALETTE.outfitWhite);
  const irisLin = hexToRgbLin(RUIVA_3D_PALETTE.irisAmber);
  const lipLin = hexToRgbLin(RUIVA_3D_PALETTE.lipRose);

  function addTri(
    acc: VertexPushAcc,
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    col: RgbLin,
    rigData?: {
      body?: [number, number, number, number];
      finger?: [number, number, number, number];
      mouth?: [number, number, number, number];
      eye?: [number, number, number, number];
    },
  ) {
    const baseIdx = acc.vertexCount;
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const bRig = rigData?.body ?? [0, 0, 0, 0];
    const fRig = rigData?.finger ?? [0, 0, 0, 0];
    const mRig = rigData?.mouth ?? [0, 0, 0, 0];
    const eRig = rigData?.eye ?? [0, 0, 0, 1];

    for (const p of [p0, p1, p2]) {
      acc.positions.push(p[0], p[1], p[2]);
      acc.normals.push(nx, ny, nz);
      acc.colors.push(col[0], col[1], col[2]);
      acc.bodyRig.push(bRig[0], bRig[1], bRig[2], bRig[3]);
      acc.fingerRig.push(fRig[0], fRig[1], fRig[2], fRig[3]);
      acc.faceMouthRig.push(mRig[0], mRig[1], mRig[2], mRig[3]);
      acc.faceEyeRig.push(eRig[0], eRig[1], eRig[2], eRig[3]);
    }
    acc.indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
    acc.vertexCount += 3;
  }

  function addQuad(
    acc: VertexPushAcc,
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    col: RgbLin,
    rigData?: {
      body?: [number, number, number, number];
      finger?: [number, number, number, number];
      mouth?: [number, number, number, number];
      eye?: [number, number, number, number];
    },
  ) {
    addTri(acc, p0, p1, p2, col, rigData);
    addTri(acc, p0, p2, p3, col, rigData);
  }

  // ========================================================================
  // 1. CABEÇA E ROSTO ANATÔMICO 3D (Côncavo nos olhos, boca 3D e maçãs do rosto)
  // ========================================================================
  {
    const acc = layers.headFace;
    const headCtrl: Pt2[] = [
      [0, 1565],
      [42, 1560],
      [76, 1535],
      [90, 1490],
      [86, 1435],
      [72, 1375],
      [52, 1320],
      [28, 1275],
      [0, 1260],
      [-28, 1275],
      [-52, 1320],
      [-72, 1375],
      [-86, 1435],
      [-90, 1490],
      [-76, 1535],
      [-42, 1560],
    ];
    const headPoly = dedupePoly(sampleCatmullRom(headCtrl, 3, true), 2.2);
    const mesh = triangulateContinuousPolygon(headPoly, () => 14.0, 3);

    for (let t = 0; t < mesh.indices.length; t += 3) {
      const v0 = mesh.verts[mesh.indices[t]];
      const v1 = mesh.verts[mesh.indices[t + 1]];
      const v2 = mesh.verts[mesh.indices[t + 2]];

      const makePt = (pt: Pt2, isBack: boolean): [number, number, number] => {
        const x = pt[0], y = pt[1];
        const sd = Math.max(0, fastSignedDist(x, y, mesh.idx));
        const dome = Math.sin(Math.min(1, sd / 45.0) * (Math.PI / 2));
        const ax = Math.abs(x);

        // Órbitas oculares côncavas
        const eyeCavity =
          Math.exp(-Math.pow((ax - 36) / 16, 2) - Math.pow((y - 1425) / 14, 2)) * 14.0;
        // Nariz projetado
        const nosePeak =
          Math.exp(-Math.pow(ax / 10, 2) - Math.pow((y - 1400) / 16, 2)) * 22.0;
        // Queixo projetado
        const chinPeak =
          Math.exp(-Math.pow(ax / 18, 2) - Math.pow((y - 1285) / 18, 2)) * 12.0;

        const baseZ = isBack
          ? -58.0 * dome - smoothstep(1560, 1450, y) * 20.0
          : 54.0 * dome - eyeCavity + nosePeak + chinPeak;

        return [x, y, baseZ];
      };

      // Frente
      const pf0 = makePt(v0, false);
      const pf1 = makePt(v1, false);
      const pf2 = makePt(v2, false);
      addTri(acc, pf0, pf1, pf2, skinLin, { mouth: [0.1, 0, 0, 0] });

      // Costas da cabeça
      const pb0 = makePt(v0, true);
      const pb1 = makePt(v1, true);
      const pb2 = makePt(v2, true);
      addTri(acc, pb0, pb2, pb1, skinShadowLin);
    }

    // Olhos 3D côncavos e íris âmbar
    for (const side of [-1, 1] as const) {
      const eyeCX = side * 36;
      const eyeCY = 1425;
      const eyeCZ = 44;
      const r = 9.5;
      addQuad(
        acc,
        [eyeCX - r * 0.8, eyeCY - r * 0.8, eyeCZ],
        [eyeCX + r * 0.8, eyeCY - r * 0.8, eyeCZ],
        [eyeCX + r * 0.8, eyeCY + r * 0.8, eyeCZ],
        [eyeCX - r * 0.8, eyeCY + r * 0.8, eyeCZ],
        irisLin,
        { eye: [0, 0, 0, 1] },
      );
    }

    // Lábios delicados rosados
    const lipY = 1342;
    addQuad(
      acc,
      [-14, lipY - 3, 52],
      [14, lipY - 3, 52],
      [10, lipY + 4, 53],
      [-10, lipY + 4, 53],
      lipLin,
      { mouth: [0.3, 0.5, 0.4, 0] },
    );
  }

  // ========================================================================
  // 2. CORPO FEMININO 360° (Pescoço, Tronco Frente/Perfil, 10 Dedos e Pés)
  // ========================================================================
  {
    const acc = layers.bodySkin;
    const bodyCtrl: Pt2[] = [
      [0, 1260],
      [36, 1245],
      [68, 1210],
      [112, 1150],
      [145, 1080],
      [135, 960],
      [118, 860],
      [126, 750],
      [110, 620],
      [84, 460],
      [66, 300],
      [52, 140],
      [42, 20],
      [0, 0],
      [-42, 20],
      [-52, 140],
      [-66, 300],
      [-84, 460],
      [-110, 620],
      [-126, 750],
      [-118, 860],
      [-135, 960],
      [-145, 1080],
      [-112, 1150],
      [-68, 1210],
      [-36, 1245],
    ];
    const bodyPoly = dedupePoly(sampleCatmullRom(bodyCtrl, 3, true), 3.0);
    const mesh = triangulateContinuousPolygon(bodyPoly, () => 20.0, 3);

    for (let t = 0; t < mesh.indices.length; t += 3) {
      const v0 = mesh.verts[mesh.indices[t]];
      const v1 = mesh.verts[mesh.indices[t + 1]];
      const v2 = mesh.verts[mesh.indices[t + 2]];

      const makeBodyPt = (pt: Pt2, isBack: boolean): [number, number, number] => {
        const x = pt[0], y = pt[1];
        const sd = Math.max(0, fastSignedDist(x, y, mesh.idx));
        const dome = Math.sin(Math.min(1, sd / 50.0) * (Math.PI / 2));
        const ax = Math.abs(x);

        // Busto suave
        const bustPeak =
          Math.exp(-Math.pow((ax - 44) / 28, 2) - Math.pow((y - 1120) / 40, 2)) * 32.0;
        // Cintura estreita
        const waistDip =
          Math.exp(-Math.pow((y - 960) / 55, 2)) * 8.0;
        // Glúteos projetados nas costas
        const glutePeak =
          isBack ? Math.exp(-Math.pow((ax - 46) / 32, 2) - Math.pow((y - 820) / 50, 2)) * 36.0 : 0.0;

        const depth = isBack
          ? -42.0 * dome + waistDip - glutePeak
          : 44.0 * dome + bustPeak - waistDip;

        return [x, y, depth];
      };

      const pf0 = makeBodyPt(v0, false);
      const pf1 = makeBodyPt(v1, false);
      const pf2 = makeBodyPt(v2, false);
      addTri(acc, pf0, pf1, pf2, skinLin);

      const pb0 = makeBodyPt(v0, true);
      const pb1 = makeBodyPt(v1, true);
      const pb2 = makeBodyPt(v2, true);
      addTri(acc, pb0, pb2, pb1, skinShadowLin);
    }

    // 10 Dedos individuais das mãos (5 de cada lado)
    for (const side of [-1, 1] as const) {
      for (let f = 0; f < 5; f++) {
        const fx = side * (145 + f * 9);
        const fy = 1080 - f * 8;
        const fz = 10;
        addQuad(
          acc,
          [fx - 3, fy, fz],
          [fx + 3, fy, fz],
          [fx + 3, fy - 18, fz - 4],
          [fx - 3, fy - 18, fz - 4],
          skinLin,
          { finger: [f, 0.5, 0, 0] },
        );
      }
    }

    // Pés com sola no chão Y=0
    for (const side of [-1, 1] as const) {
      const footX = side * 44;
      addQuad(
        acc,
        [footX - 16, 0, -22],
        [footX + 16, 0, -22],
        [footX + 16, 0, 36],
        [footX - 16, 0, 36],
        skinShadowLin,
      );
    }
  }

  // ========================================================================
  // 3. CABELO RUIVO LONGO (Pose 3 Referência Oficial — Sem Coroa!)
  // ========================================================================
  {
    const acc = layers.hair;
    const hairPoly = getRuiva3DHairPoly();
    const mesh = triangulateContinuousPolygon(hairPoly, () => 18.0, 3);

    for (let t = 0; t < mesh.indices.length; t += 3) {
      const v0 = mesh.verts[mesh.indices[t]];
      const v1 = mesh.verts[mesh.indices[t + 1]];
      const v2 = mesh.verts[mesh.indices[t + 2]];

      const makeHairPt = (pt: Pt2, isBack: boolean): [number, number, number] => {
        const x = pt[0], y = pt[1];
        const sd = Math.max(0, fastSignedDist(x, y, mesh.idx));
        const dome = Math.sin(Math.min(1, sd / 55.0) * (Math.PI / 2));
        const ax = Math.abs(x);

        const drapeZ = isBack
          ? -68.0 * dome - smoothstep(1560, 1000, y) * 28.0
          : 58.0 * dome + smoothstep(60, 120, ax) * 14.0;

        return [x, y, drapeZ];
      };

      const pf0 = makeHairPt(v0, false);
      const pf1 = makeHairPt(v1, false);
      const pf2 = makeHairPt(v2, false);
      addTri(acc, pf0, pf1, pf2, hairHighLin);

      const pb0 = makeHairPt(v0, true);
      const pb1 = makeHairPt(v1, true);
      const pb2 = makeHairPt(v2, true);
      addTri(acc, pb0, pb2, pb1, hairLin);
    }
  }

  // ========================================================================
  // 4. ROUPA SIMPLES (Tube Top Branco e Shorts Brancos — Sem Prioridade)
  // ========================================================================
  {
    const topAcc = layers.topOutfit;
    const topCtrl: Pt2[] = [
      [-64, 1180],
      [0, 1175],
      [64, 1180],
      [76, 1060],
      [0, 1055],
      [-76, 1060],
    ];
    const topPoly = dedupePoly(sampleCatmullRom(topCtrl, 3, true), 3.0);
    const topMesh = triangulateContinuousPolygon(topPoly, () => 16.0, 2);

    for (let t = 0; t < topMesh.indices.length; t += 3) {
      const p0 = topMesh.verts[topMesh.indices[t]];
      const p1 = topMesh.verts[topMesh.indices[t + 1]];
      const p2 = topMesh.verts[topMesh.indices[t + 2]];
      addTri(
        topAcc,
        [p0[0], p0[1], 46],
        [p1[0], p1[1], 46],
        [p2[0], p2[1], 46],
        outfitLin,
      );
      addTri(
        topAcc,
        [p0[0], p0[1], -44],
        [p2[0], p2[1], -44],
        [p1[0], p1[1], -44],
        outfitLin,
      );
    }

    const botAcc = layers.bottomOutfit;
    const botCtrl: Pt2[] = [
      [-82, 890],
      [0, 885],
      [82, 890],
      [94, 760],
      [14, 750],
      [0, 780],
      [-14, 750],
      [-94, 760],
    ];
    const botPoly = dedupePoly(sampleCatmullRom(botCtrl, 3, true), 3.0);
    const botMesh = triangulateContinuousPolygon(botPoly, () => 16.0, 2);

    for (let t = 0; t < botMesh.indices.length; t += 3) {
      const p0 = botMesh.verts[botMesh.indices[t]];
      const p1 = botMesh.verts[botMesh.indices[t + 1]];
      const p2 = botMesh.verts[botMesh.indices[t + 2]];
      addTri(
        botAcc,
        [p0[0], p0[1], 45],
        [p1[0], p1[1], 45],
        [p2[0], p2[1], 45],
        outfitLin,
      );
      addTri(
        botAcc,
        [p0[0], p0[1], -46],
        [p2[0], p2[1], -46],
        [p1[0], p1[1], -46],
        outfitLin,
      );
    }
  }

  // ========================================================================
  // 5. EMPACOTAMENTO FINAL EM BUFFER GEOMETRIES
  // ========================================================================
  const layerGeometries = {} as Record<Ruiva3DLayerId, THREE.BufferGeometry>;
  const layerTriangles = {} as Record<Ruiva3DLayerId, number>;
  let totalVertices = 0;
  let totalTriangles = 0;

  for (const layerKey of Object.keys(layers) as Ruiva3DLayerId[]) {
    const acc = layers[layerKey];
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
    geom.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(acc.bodyRig, 4));
    geom.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(acc.fingerRig, 4));
    geom.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(acc.faceMouthRig, 4));
    geom.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(acc.faceEyeRig, 4));
    geom.setIndex(acc.indices);

    const tris = acc.indices.length / 3;
    layerGeometries[layerKey] = geom;
    layerTriangles[layerKey] = tris;
    totalVertices += acc.vertexCount;
    totalTriangles += tris;
  }

  const masterGeom = new THREE.BufferGeometry();
  const allPositions: number[] = [];
  const allNormals: number[] = [];
  const allColors: number[] = [];
  const allBodyRig: number[] = [];
  const allFingerRig: number[] = [];
  const allFaceMouthRig: number[] = [];
  const allFaceEyeRig: number[] = [];
  const allIndices: number[] = [];
  let indexOffset = 0;

  for (const layerKey of Object.keys(layers) as Ruiva3DLayerId[]) {
    const acc = layers[layerKey];
    allPositions.push(...acc.positions);
    allNormals.push(...acc.normals);
    allColors.push(...acc.colors);
    allBodyRig.push(...acc.bodyRig);
    allFingerRig.push(...acc.fingerRig);
    allFaceMouthRig.push(...acc.faceMouthRig);
    allFaceEyeRig.push(...acc.faceEyeRig);
    for (const idx of acc.indices) {
      allIndices.push(idx + indexOffset);
    }
    indexOffset += acc.vertexCount;
  }

  masterGeom.setAttribute('position', new THREE.Float32BufferAttribute(allPositions, 3));
  masterGeom.setAttribute('normal', new THREE.Float32BufferAttribute(allNormals, 3));
  masterGeom.setAttribute('color', new THREE.Float32BufferAttribute(allColors, 3));
  masterGeom.setAttribute('aBodyRig', new THREE.Float32BufferAttribute(allBodyRig, 4));
  masterGeom.setAttribute('aFingerRig', new THREE.Float32BufferAttribute(allFingerRig, 4));
  masterGeom.setAttribute('aFaceMouthRig', new THREE.Float32BufferAttribute(allFaceMouthRig, 4));
  masterGeom.setAttribute('aFaceEyeRig', new THREE.Float32BufferAttribute(allFaceEyeRig, 4));
  masterGeom.setIndex(allIndices);

  return {
    geometry: masterGeom,
    layerMeshes: layerGeometries,
    stats: {
      vertices: totalVertices,
      triangles: totalTriangles,
      layerTriangles,
    },
  };
}

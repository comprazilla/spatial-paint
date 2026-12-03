export interface PackedMeshJSON {
  sourceFile?: string;
  format?: string;
  mirrored?: boolean;
  scale?: number;
  vertexCount?: number;
  triangleCount?: number;
  v: number[];
  f: number[];
}

export interface Vertex3D {
  x: number;
  y: number;
  z: number;
  sym: boolean;
}

export interface FacePoly {
  v: number[];
  block: string;
}

export interface RawMesh {
  verts: Vertex3D[];
  faces: FacePoly[];
}

export type Vec3 = [number, number, number];

export interface FingerRigMeta {
  /** 0: thumb, 1: index, 2: middle, 3: ring, 4: pinky */
  id: number;
  /** MCP knuckle pivot in rest pose */
  mcp: Vec3;
  /** PIP middle joint pivot in rest pose */
  pip: Vec3;
  /** DIP distal joint pivot in rest pose */
  dip: Vec3;
  /** Fingertip in rest pose */
  tip: Vec3;
  /** Finger forward unit axis (base -> tip) */
  axisFwd: Vec3;
  /** Finger flexion rotation axis (curl inward toward palm) */
  axisFlex: Vec3;
  /** Finger palmar inward normal */
  axisPalm: Vec3;
  /** Splay angle direction (-1..+1 relative to middle finger) */
  splayDir: number;
  /** Length from MCP to tip */
  length: number;
}

export interface HandSideRig {
  side: 1 | -1;
  shoulder: Vec3;
  elbow: Vec3;
  wrist: Vec3;
  palm: Vec3;
  forearmAxis: Vec3;
  armAxis: Vec3;
  elbowAxis: Vec3;
  handFwd: Vec3;
  handLat: Vec3;
  palmIn: Vec3;
  fingers: FingerRigMeta[];
  valid: boolean;
}

export interface LegSideRig {
  side: 1 | -1;
  hip: Vec3;
  knee: Vec3;
  ankle: Vec3;
  toeBallY: number;
  toeBallZInner: number;
  toeBallZSlope: number;
}

export interface SurfaceAnchor {
  fi: number;
  v0?: number;
  v1?: number;
  v2?: number;
  w0: number;
  w1: number;
  w2: number;
}

export interface FaceSideEyeRig {
  side: 1 | -1;
  /** Ordered closed boundary loop around eye opening */
  ring: number[];
  /** Ordered vertices from inner corner -> upper lid -> outer corner */
  upperArc: number[];
  /** Ordered vertices from inner corner -> lower lid -> outer corner */
  lowerArc: number[];
  innerIdx: number;
  outerIdx: number;
  /** Legacy anchored brow ridge vertex indices (inner -> arch -> tail) */
  browAnchors: number[];
  /** Smooth 9-point barycentric 3D surface curve along anatomical brow ridge */
  browSurfaceCurve: SurfaceAnchor[];
  centerRest: Vec3;
}

export interface FreckleAnchor {
  fi: number;
  w0: number;
  w1: number;
  w2: number;
  r: number;
  a: number;
}

export interface FaceRigMeta {
  valid: boolean;
  eyeL: FaceSideEyeRig | null;
  eyeR: FaceSideEyeRig | null;
  /** Ordered closed boundary loop around mouth opening */
  mouthRing: number[];
  /** Ordered vertices from -X corner -> upper lip -> +X corner */
  mouthUpperArc: number[];
  /** Ordered vertices from -X corner -> lower lip -> +X corner */
  mouthLowerArc: number[];
  /** Ordered outer vermilion border of upper lip (-X -> Cupid's bow -> +X) */
  upperLipOuter: number[];
  /** Ordered outer vermilion border of lower lip (-X -> center -> +X) */
  lowerLipOuter: number[];
  mouthCenterRest: Vec3;
  /** Ordered midline vertices from nasal radix (between eyes) down to nose tip */
  noseBridge: number[];
  noseTipIdx: number;
  nostrilLIdx: number;
  nostrilRIdx: number;
  subnasaleIdx: number;
  chinCleftIdx: number;
  /** Barycentric 3D-anchored freckles across nose bridge and cheekbones */
  freckles: FreckleAnchor[];
  /** Per-face tag: 0 = skin, 1 = upper lip, 2 = lower lip, 3 = eyelid rim */
  lipFaceTag: Uint8Array;
  /** Per-vertex upper eyelid blink weight (0..1) */
  upperLidWeight: Float32Array;
  /** Per-vertex lower eyelid Duchenne squint weight (0..1) */
  lowerLidWeight: Float32Array;
  /** Per-vertex anatomical lower jaw hinge weight (0..1) */
  jawWeight: Float32Array;
}

export interface BodyAndHandRig {
  /** -1 = -X arm, 0 = torso/legs/head, +1 = +X arm */
  armSide: Int8Array;
  /** Smooth shoulder-to-arm weight (0..1) */
  armWeight: Float32Array;
  /** Smooth elbow-to-hand weight (0..1) */
  forearmWeight: Float32Array;
  /** Smooth forearm twist factor from elbow (0) to wrist (1) */
  forearmTwist: Float32Array;
  /** Smooth wrist-to-hand weight (0..1) */
  wristWeight: Float32Array;
  /** -1 = -X leg, 0 = not leg, +1 = +X leg (strictly 0 on arms & hands) */
  legSide: Int8Array;
  /** Smooth hip-to-thigh LBS weight (0..1), strictly 0 on arms & hands */
  legWeight: Float32Array;
  /** Smooth knee-to-shin LBS weight (0..1), strictly 0 on arms & hands */
  shinWeight: Float32Array;
  /** Smooth ankle-to-foot LBS weight (0..1), strictly 0 on arms & hands */
  ankleWeight: Float32Array;
  /** Smooth MTP ball-to-toes LBS weight (0..1), strictly 0 on arms & hands */
  toeWeight: Float32Array;
  /** Patella front sign (0..1) for smooth knee cap volume preservation */
  kneeFrontSign: Float32Array;
  /** Per-vertex finger ID: -1 none, 0 thumb, 1 index, 2 middle, 3 ring, 4 pinky */
  fingerId: Int8Array;
  /** Secondary finger ID for smooth inter-finger webbing blend (-1 if none) */
  fingerId2: Int8Array;
  /** Primary finger influence weight (0..1) */
  fingerWeight: Float32Array;
  /** Secondary finger webbing blend weight (0..0.5) */
  fingerWeight2: Float32Array;
  /** Normalized progress along finger from MCP (0) to Tip (1) */
  fingerT: Float32Array;
  /** Per-vertex palm/dorsal sign (+1 palmar, -1 dorsal) for knuckle volume preservation */
  dorsalSign: Float32Array;
  /** Side rigs for +X (left anatomical) and -X (right anatomical) arms & hands */
  posX: HandSideRig;
  negX: HandSideRig;
  /** Side rigs for +X and -X legs & feet */
  legPosX: LegSideRig;
  legNegX: LegSideRig;
  /** Facial loops, eyelid/jaw weights, brow anchors, and lip tags */
  face: FaceRigMeta;
  /** Per-face anatomical fingernail tag: 0 = skin, 1 = cuticle/nail-bed rim, 2 = nail plate */
  nailFaceTag: Uint8Array;
  /** Precomputed shoulder/axilla/scapula seam vertices for zero-alloc pose-space surface rebuild */
  shoulderSeamVerts: Int32Array;
  /** Per-seam-vertex blend weight (0..1, peak across shoulder/axilla/deltoid crease) */
  shoulderSeamWeight: Float32Array;
  /** CSR offset array into shoulderSeamNbrs (length = shoulderSeamVerts.length + 1) */
  shoulderSeamNbrOffset: Int32Array;
  /** Flat 1-ring neighbor vertex indices for each seam vertex */
  shoulderSeamNbrs: Int32Array;
  /** Topology audit stats for the hand region */
  handStats: HandTopologyStats;
}

export interface HandTopologyStats {
  handVertices: number;
  handFaces: number;
  nonManifoldEdges: number;
  openBoundaryEdges: number;
  fingersRigged: number;
  refined: boolean;
}

export interface MeshShell {
  verts: Vertex3D[];
  faces: FacePoly[];
  restX: Float32Array;
  restY: Float32Array;
  restZ: Float32Array;
  /** Immutable rest smooth vertex normals (length = V * 3) for Layer 1 skin-shell & Layer 2 cloth offsets */
  restNorms: Float32Array;
  /** Flat vertex normals: length = V * 3 */
  vNorms: Float32Array;
  /** Flat face normals: length = F * 3 */
  fNorms: Float32Array;
  /** Flat smooth face normals: length = F * 3 */
  fSmoothNorm: Float32Array;
  /** Flat face centers: length = F * 3 */
  fCenters: Float32Array;
  /** Per-face anatomical cavity/crease AO (0 = flat/convex, 1 = deep crease) */
  fCavity: Float32Array;
  /** Per-vertex real-time micro-rebuild intensity (0..1) for visual inspection */
  vRebuildHeat: Float32Array;
  /** Projected 2D screen coordinates & depth */
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  /** Precomputed topological body + face + 5-finger hand rig */
  rig: BodyAndHandRig;
}

export interface MeshAnalysisReport {
  sourceName: string;
  halfVertices: number;
  halfTriangles: number;
  fullVertices: number;
  fullFaces: number;
  symmetryVertices: number;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    width: number;
    height: number;
    depth: number;
  };
  zones: {
    headAndFace: number;
    torsoAndBust: number;
    armsAndHands: number;
    pelvisAndLegs: number;
    feetAndToes: number;
  };
  handStats: HandTopologyStats;
}

export type LayoutMode = 'single' | 'sheet';
export type PaletteKey = 'paper' | 'fortiche' | 'zaun';
export type ActionType =
  | 'idle'
  | 'walk'
  | 'sit'
  | 'jump'
  | 'jump2'
  | 'lie'
  | 'lie2'
  | 'armT'
  | 'clapFront'
  | 'armsUp'
  | 'heartHead'
  | 'armSeq'
  | 'jumpingJack';
export type CameraPresetId = 'front' | 'threeq' | 'profile' | 'back' | 'top' | 'bottom';
export type CameraFocusId = 'body' | 'handR' | 'handL' | 'knees' | 'feet' | 'face';
export type HandPresetId = 'relaxada' | 'aberta' | 'punho' | 'apontar' | 'pinca' | 'personalizada';
export type FaceExpressionId =
  | 'neutra'
  | 'sorriso'
  | 'alegre'
  | 'foco'
  | 'surpresa'
  | 'personalizada';
export type MeshQualityMode = 'handRefined' | 'raw1650' | 'subCC';

export interface MorphState {
  head: number;
  shoulders: number;
  bust: number;
  waist: number;
  hips: number;
  thighs: number;
}

export interface HandPoseState {
  preset: HandPresetId;
  thumb: number;
  index: number;
  middle: number;
  ring: number;
  pinky: number;
  spread: number;
  wristFlex: number;
  wristTwist: number;
  animate: boolean;
}

export type SkinStyleId = 'fortiche' | 'humana' | 'anime' | 'pbr';
export type SkinToneId = 'clara' | 'dourada' | 'oliva' | 'bronze' | 'ebano';
export type EyeColorId = 'safira' | 'esmeralda' | 'ambar' | 'violeta' | 'castanho';

export interface SkinLayerState {
  style: SkinStyleId;
  /** Subcutaneous cushion / skin thickness along rest normals (0..1) */
  thickness: number;
  skinTone: SkinToneId;
  eyeColor: EyeColorId;
  freckles: boolean;
}

export type ClothingColorId = 'linho' | 'carvao' | 'terracota' | 'azul' | 'rosa';
export type NecklineStyleId = 'redondo' | 'v' | 'quadrado' | 'alto';

export interface ClothingLayerState {
  enabled: boolean;
  color: ClothingColorId;
  /** Fabric looseness & airy waist/hem drape (0 = fitted, 1 = breezy loose) */
  looseness: number;
  /** Optional breeze intensity when idle/moving (0 = calm breathing only when idle) */
  breeze: number;
  /** Neckline cut driven along magnetic upper-bust & collarbone anchors */
  necklineStyle: NecklineStyleId;
  /** Continuous neckline depth (0 = modest high, 1 = deep plunge) */
  necklineDepth: number;
  /** Visualize magnetic surface-anchor points on shoulders, upper bust, back & armholes */
  showMagneticPins: boolean;
}

export type ShortsColorId = 'jeans' | 'jeansClaro' | 'preto' | 'caqui' | 'vinho';

export interface ShortsLayerState {
  enabled: boolean;
  color: ShortsColorId;
  /** Short length along thighs (0 = hotpants, 0.36 = casual short shorts, 1 = mid-thigh) */
  length: number;
  /** Waistband rise (0 = low-rise, 0.62 = mid-high rise, 1 = high-waisted) */
  rise: number;
  /** Thigh & hem relaxation (0 = fitted, 0.35 = natural casual, 1 = relaxed flare) */
  fit: number;
}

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

export interface FacePoseState {
  preset: FaceExpressionId;
  smile: number;
  mouthOpen: number;
  brow: number;
  blink: number;
  headYaw: number;
  autoBlink: boolean;
}

export interface StudioPalette {
  label: string;
  pLit: [number, number, number];
  pMid: [number, number, number];
  pTerm: [number, number, number];
  pShd: [number, number, number];
  pDeep: [number, number, number];
  pBounce: [number, number, number];
  lipUp: [number, number, number];
  lipLo: [number, number, number];
  brow: string;
  lidInk: string;
  sclera: string;
  iris: [string, string, string];
  ink: string;
  rim: string;
  paper: boolean;
}

export interface CameraBasis {
  rx: [number, number, number];
  uy: [number, number, number];
  fz: [number, number, number];
  eye: [number, number, number];
  dist: number;
  focal: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  cx: number;
  cy: number;
}

export interface SheetSpec {
  id: CameraPresetId;
  label: string;
  yaw: number;
  pitch: number;
  dist: number;
  targetY: number;
}

export type IsolationPart =
  | 'full'
  | 'head'
  | 'hands'
  | 'handR'
  | 'handL'
  | 'arms'
  | 'legs'
  | 'feet';


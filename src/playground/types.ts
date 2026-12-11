import type * as THREE from 'three';

export type CharacterGender = 'female' | 'male';
export type CharacterStyle = 'pixar' | 'anime' | 'stylized' | 'realistic';

export type TopGarmentId = 'tubeTop' | 'croppedTank' | 'tshirt' | 'jacket' | 'none';
export type BottomGarmentId = 'denimShorts' | 'joggers' | 'skirt' | 'none';
export type ShoeStyleId = 'sneakers' | 'darkSneakers' | 'barefoot';
export type HairStyleId = 'elianaLong' | 'animeBob' | 'bob' | 'shortAthletic' | 'ponytail' | 'none';
export type AccessoryId = 'royalCrown' | 'none';

export type ActionId = 'refPose' | 'idle' | 'walk' | 'dance' | 'cartwheel' | 'talk';
export type ExpressionId = 'smile' | 'neutral' | 'happy' | 'surprised' | 'blink';
export type CameraPresetId = 'full' | 'face' | 'threeQuarter' | 'side' | 'back' | 'hand';
export type CompareViewMode = 'solo' | 'vsRef' | 'vsPrev3D';

export interface CharacterWardrobe {
  top: TopGarmentId;
  topColor: string;
  topTrimWhite?: boolean;
  bottom: BottomGarmentId;
  bottomColor: string;
  shoes: ShoeStyleId;
  shoeColor: string;
  shoeAccent: string;
  hair: HairStyleId;
  hairColor: string;
  hairHighlight: string;
  accessory: AccessoryId;
}

export interface CharacterDNA {
  id: string;
  name: string;
  gender: CharacterGender;
  style: CharacterStyle;
  /** Target standing height in meters (e.g., 1.64 female Pixar, 1.80 male) */
  height: number;
  /** Head proportion multiplier (1.0 realistic, ~1.26 Pixar stylized) */
  headScale: number;
  /** Shoulder breadth multiplier */
  shoulderWidth: number;
  /** Waist slimness multiplier (<1 slimmer, >1 thicker) */
  waistWidth: number;
  /** Hip curvature multiplier */
  hipWidth: number;
  /** Bust prominence (0 male flat pectorals, 0.7..1.0 female) */
  bustVolume: number;
  /** Leg length factor */
  legLength: number;
  /** Default reference pose arm raise (radians, e.g. +0.46 for V-pose, -0.95 for A-pose) */
  refArmElevation: number;
  /** Skin & facial palette */
  skinColor: string;
  blushColor: string;
  lipColor: string;
  irisColor: string;
  browColor: string;
  freckles: boolean;
  /** Optional front, side, back & 4th-pose reference image URLs used to capture geometry & palette */
  referenceImageUrl?: string;
  referenceSideImageUrl?: string;
  referenceBackImageUrl?: string;
  referencePose4ImageUrl?: string;
  /** When true, runs strictly the Front-Pose Capture + 1 3D Pencil tool test (no rig, no facial expressions) */
  frontTestOnly?: boolean;
  /** When true, uses Caminho A (Wrap3D): adapts the real 80-bone articulated anatomical mesh to the 3-view datasheet (Bald Front + Bald Side + Finished) */
  useWrap3DArticulated?: boolean;
  wardrobe: CharacterWardrobe;
}

export interface CapturedViewGrid {
  w: number;
  h: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rgba: Uint8ClampedArray;
  isBg: Uint8Array;
  distToBg: Float32Array;
  sourceImg?: HTMLImageElement;
  bgRgb?: [number, number, number];
}

export interface CapturedContourLoop {
  points: Array<[number, number]>;
  isHole: boolean;
}

export interface CapturedFingerLandmark {
  id: number; // 0=thumb .. 4=pinky
  mcp: [number, number]; // normalized image space (0..1)
  pip: [number, number];
  dip: [number, number];
  tip: [number, number];
}

export interface CapturedImageLandmarks {
  centerX: number; // 0..1
  fgMinY: number; // 0..1
  fgMaxY: number; // 0..1
  fgMinX: number;
  fgMaxX: number;
  crownY: number; // top of head/hair
  faceBounds: { minX: number; maxX: number; minY: number; maxY: number };
  neckY: number;
  eyeL: [number, number];
  eyeR: [number, number];
  eyeRadiusNorm: number;
  noseTip: [number, number];
  mouthCenter: [number, number];
  mouthWidthNorm: number;
  chinY: number;
  crotchY: number;
  pelvisY: number;
  waistY: number;
  bustY: number;
  shoulderL: [number, number];
  shoulderR: [number, number];
  elbowL: [number, number];
  elbowR: [number, number];
  wristL: [number, number];
  wristR: [number, number];
  fingersL: CapturedFingerLandmark[];
  fingersR: CapturedFingerLandmark[];
  hipL: [number, number];
  hipR: [number, number];
  kneeL: [number, number];
  kneeR: [number, number];
  ankleL: [number, number];
  ankleR: [number, number];
  footBoundsL: { minX: number; maxX: number; minY: number; maxY: number };
  footBoundsR: { minX: number; maxX: number; minY: number; maxY: number };
  hasCrownAccessory: boolean;
  crownBounds?: { minX: number; maxX: number; minY: number; maxY: number };
  /** 5 normalized widths along arm (shoulder, upper, elbow, forearm, wrist) / fgH */
  armRadiiL?: number[];
  armRadiiR?: number[];
  /** Vertical outfit & skin zone transitions (v=0 floor .. v=1 crown) */
  outfitZones?: {
    topStartV: number;
    topEndV: number;
    bottomStartV: number;
    bottomEndV: number;
    shoeStartV: number;
    hasBareMidriff: boolean;
    isStraplessTop: boolean;
    hasShoes: boolean;
    topTrimLight: boolean;
  };
  /** Hair 3D silhouette & bangs envelope (v=0 floor .. v=1 crown) */
  hairProfile?: {
    hasHair: boolean;
    topV: number;
    bottomV: number;
    leftOff24: number[];
    rightOff24: number[];
    bangsBottomV16: number[];
    sideLockLeftBottomV: number;
    sideLockRightBottomV: number;
  };
}

export interface Captured3ViewProfiles {
  /** 48 vertical bands from feet (0) to crown (47): normalized half-width (halfW / totalH) of central torso/head/legs */
  frontHalfWidth48: number[];
  /** 48 vertical bands from feet (0) to crown (47): signed left/right torso+leg contour offsets from centerX / totalH */
  torsoLeftOff48?: number[];
  torsoRightOff48?: number[];
  legLeftOuterOff24?: number[];
  legLeftInnerOff24?: number[];
  legRightOuterOff24?: number[];
  legRightInnerOff24?: number[];
  /** True when lower garment is a continuous skirt/dress without central leg gap in upper thigh */
  isSkirtLower?: boolean;
  /** 48 vertical bands from feet (0) to crown (47): normalized front-to-back depth span from side view (or monocular estimate) */
  sideDepthSpan48?: number[];
  /** Normalized front protrusion offset per band from side view */
  sideFrontOffset48?: number[];
  /** True if 3-view orthographic side profile was captured */
  hasSideView: boolean;
  /** True if back orthographic view was captured */
  hasBackView: boolean;
  /** True if 4th reference pose view was captured */
  hasPose4View?: boolean;
}

export interface ReferenceCaptureResult {
  imageUrl: string;
  sideImageUrl?: string;
  backImageUrl?: string;
  pose4ImageUrl?: string;
  poseCount: number;
  width: number;
  height: number;
  /** Data URL of the extracted foreground silhouette mask (BiRefNet-style dichotomous matte) */
  maskPreviewUrl: string;
  /** Data URL of the Difference-of-Gaussians (DoG) structural contour map */
  dogPreviewUrl: string;
  /** Data URL of the Depth-Anything-style relative depth map (Inferno colormap) */
  depthPreviewUrl: string;
  /** Auto-classified artistic style from line-art DoG density & chroma flatness */
  detectedStyle: CharacterStyle;
  /** Measured 48-band multi-view silhouette profiles driving real 3D deformation */
  profiles: Captured3ViewProfiles;
  /** Detected foreground bounding box normalized 0..1 */
  bbox: { minX: number; maxX: number; minY: number; maxY: number };
  /** Detected arm pose (true if arms raised above shoulder line in V-pose) */
  armsRaisedVPose: boolean;
  /** Estimated head-to-body ratio */
  headHeightRatio: number;
  /** Sampled real hex palette from the reference pixels */
  palette: {
    background: string;
    skin: string;
    blush: string;
    lip: string;
    hair: string;
    hairHighlight: string;
    iris: string;
    top: string;
    bottom: string;
    shoe: string;
    shoeAccent: string;
  };
  /** Width profile normalized to total height at 10 anatomical bands */
  widthProfile: number[];
  /** Full-resolution view buffers (Front, Side, Back, Pose 4) for 100% reference-driven 3D painting & depth */
  views: {
    front: CapturedViewGrid;
    side?: CapturedViewGrid;
    back?: CapturedViewGrid;
    pose4?: CapturedViewGrid;
  };
  /** Extracted closed silhouette & segmented masks/landmarks for zero-mold procedural 3D building */
  geometryData: {
    bodyOutfitMask: Uint8Array;
    skinBodyMask?: Uint8Array;
    hairMask?: Uint8Array;
    hairFrontMask: Uint8Array;
    hairBackMask: Uint8Array;
    accessoryMask: Uint8Array;
    faceMask: Uint8Array;
    topMask: Uint8Array;
    bottomMask: Uint8Array;
    /** Normalized 0..1 Difference-of-Gaussians edge intensity per front pixel */
    dogField?: Float32Array;
    /** Normalized 0..1 pure Euclidean Distance Transform (geometry depth without luminance conflict) */
    edtField?: Float32Array;
    /** Normalized 0..1 raw combined EDT + luminance depth map (for conflict comparison) */
    depthField?: Float32Array;
    landmarks: CapturedImageLandmarks;
  };
  /** Optional captured Dressed Front panel (Panel 3 of a 3-view datasheet) for separated hair/top/shorts */
  dressedCapture?: ReferenceCaptureResult;
}

export interface ManualRigOverrides {
  headYaw: number;
  headPitch: number;
  headRoll: number;
  neckBend: number;
  eyeYaw: number;
  eyePitch: number;
  blink: number;
  smile: number;
  mouthOpen: number;
  spineBend: number;
  spineTwist: number;
  armRaiseL: number;
  armRaiseR: number;
  elbowBendL: number;
  elbowBendR: number;
  wristFlex: number;
  /** Individual 5-finger curl (0 = open, 1 = curled) */
  thumbCurl: number;
  indexCurl: number;
  middleCurl: number;
  ringCurl: number;
  pinkyCurl: number;
  fingerSpread: number;
  kneeBendL: number;
  kneeBendR: number;
  ankleFlex: number;
  toeCurl: number;
}

export interface RenderPipelineSettings {
  miniDlssEnabled: boolean;
  dlssScale: number; // 0.67..1.0
  dlssSharpness: number; // 0..1
  miniRtEnabled: boolean;
  aoStrength: number; // 0..1.5
  giStrength: number; // 0..1.0
  exposure: number; // 0.85..1.35
  showSkeleton: boolean;
  showWireframe: boolean;
}

export interface MeasuredCharacterLandmarks {
  scale: number;
  floorY: number;
  totalHeight: number;
  pelvisY: number;
  waistY: number;
  bustY: number;
  shoulderY: number;
  neckBaseY: number;
  headCenterY: number;
  crownY: number;
  eyeL: [number, number, number];
  eyeR: [number, number, number];
  eyeRadius: number;
  noseTip: [number, number, number];
  mouthCenter: [number, number, number];
  mouthWidth: number;
  chinPos: [number, number, number];
  browL: Array<[number, number, number]>;
  browR: Array<[number, number, number]>;
  upperEyeArcL: Array<[number, number, number]>;
  upperEyeArcR: Array<[number, number, number]>;
  lowerEyeArcL: Array<[number, number, number]>;
  lowerEyeArcR: Array<[number, number, number]>;
  shoulderL: [number, number, number];
  shoulderR: [number, number, number];
  elbowL: [number, number, number];
  elbowR: [number, number, number];
  wristL: [number, number, number];
  wristR: [number, number, number];
  hipL: [number, number, number];
  hipR: [number, number, number];
  kneeL: [number, number, number];
  kneeR: [number, number, number];
  ankleL: [number, number, number];
  ankleR: [number, number, number];
  footBoundsL: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  footBoundsR: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  headBounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
  restPoseInfo?: {
    isReferenceProcedural: boolean;
    armAngleL: number;
    armAngleR: number;
  };
}

export interface BuiltPlaygroundCharacter {
  rootGroup: THREE.Group;
  bodyMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bones: Map<string, THREE.Bone>;
  restBoneQuats: Map<string, THREE.Quaternion>;
  restBonePos: Map<string, THREE.Vector3>;
  skeletonHelper: THREE.SkeletonHelper;
  landmarks: MeasuredCharacterLandmarks;
  wardrobeMeshes: THREE.Object3D[];
  faceParts: {
    eyeLGroup: THREE.Group;
    eyeRGroup: THREE.Group;
    upperLashL: THREE.Object3D;
    upperLashR: THREE.Object3D;
    browL: THREE.Object3D;
    browR: THREE.Object3D;
    teethUpper: THREE.Object3D;
    teethLower: THREE.Object3D;
    tongue: THREE.Object3D;
  };
  stats: {
    boneCount: number;
    bodyVertices: number;
    bodyTriangles: number;
    totalTriangles: number;
  };
  dispose: () => void;
}

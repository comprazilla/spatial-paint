export type EngineStageId =
  | 'morphoSprayV2'
  | 'ruiva3d'
  | 'soraPintura3dV13'
  | 'soraPintura3dV3'
  | 'soraPintura3dV2'
  | 'indigoV2'
  | 'soraPintura3dV12'
  | 'soraPintura3dV11'
  | 'soraPintura3d'
  | 'verticalTest'
  | 'eliana'
  | 'eliana3dTeste'
  | 'basketball'
  | 'sora'
  | 'maya'
  | 'indigo'
  | 'engine0';

export type EngineWorkflowStep = 'construcao' | 'expressoes_poses' | 'cabelo_outfit';

export type UnifiedStyleMode = 'pintado' | 'argila' | 'zonas' | 'normal';

export type UnifiedExpressionPreset = 'serio' | 'sorrir' | 'falando' | 'piscar';

export type UnifiedActionId = 'idle' | 'walk' | 'jump' | 'sit' | 'clapFront' | 'armsUp';

export type UnifiedCameraAngle = 'front' | 'threeQuarter' | 'profile' | 'back';

export type UnifiedFocusId = 'full' | 'face' | 'hands' | 'feet';

export interface UnifiedRigState {
  expression: UnifiedExpressionPreset;
  action: UnifiedActionId;
  paused: boolean;
  /** 0..1 manual pose scrub phase (usable when paused or sliding pose) */
  poseScrub: number;
  /** 0..1 arm pose elevation / V->A test slider */
  armPose: number;
  /** 0..1 fingers curl */
  fingerCurl: number;
  /** -0.5..1 smile intensity (+ Duchenne lower lid lift) */
  smile: number;
  /** 0..1 mouth open */
  mouthOpen: number;
  /** 0..1 blink */
  blink: number;
  /** -1..1 horizontal eye gaze */
  eyeGazeX: number;
  /** -1..1 neck yaw */
  headYaw: number;
  /** -1..1 head pitch */
  headPitch: number;
}

export interface UnifiedLightingState {
  /** Key light azimuth angle in degrees (-180..180) */
  lightAngleDeg: number;
  /** Shadow / terminator contrast strength (0.3..1.6) */
  shadowStrength: number;
}

export interface UnifiedStageHandle {
  selectAngle: (angle: UnifiedCameraAngle) => void;
  selectFocus: (focus: UnifiedFocusId) => void;
  zoomBy: (factor: number) => void;
  resetCamera: () => void;
  exportPng: () => void;
  exportGlb?: () => void;
}

export const DEFAULT_UNIFIED_RIG: UnifiedRigState = {
  expression: 'sorrir',
  action: 'idle',
  paused: false,
  poseScrub: 0.25,
  armPose: 0,
  fingerCurl: 0,
  smile: 0.12,
  mouthOpen: 0,
  blink: 0,
  eyeGazeX: 0,
  headYaw: 0,
  headPitch: 0,
};

export const DEFAULT_UNIFIED_LIGHTING: UnifiedLightingState = {
  lightAngleDeg: -35,
  shadowStrength: 1.05,
};

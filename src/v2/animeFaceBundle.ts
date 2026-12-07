import singleFaceFront2KUrl from '../assets/images/single_anime_face_front_2k_1796244948606.jpg';
import type { MeshShell } from '../engine/types';
import type { FaceArtProfile } from '../engine/renderer2d';
import {
  DEFAULT_REMESH_1650_OPTIONS_V2,
  buildRemeshed1650HeadV2,
  loadRaw1650BaseMeshV2,
} from './remesh1650HeadV2';
import { DEFAULT_HEAD_LANDMARKS_68_V2 } from './proceduralHeadMeshV2';
import {
  setGlobalScannedHairOverlayV2,
  type ScannedHairOverlayV2,
} from '../engine/hair2d';
import {
  bakePortraitFaceCanvasV2,
  bakeScannedHairLayersV2,
} from './facePortraitBakeV2';
import { DEFAULT_HAIR_LANDMARKS_V2 } from './hairLandmarksV2';
import { extractFaceArtProfileFromImage } from './faceLandmarkWarpV2';

export interface Anime2KFaceBundle {
  shell: MeshShell;
  facePaintCanvas: HTMLCanvasElement;
  faceArtProfile: FaceArtProfile;
  scannedHair?: ScannedHairOverlayV2 | null;
}

let cachedBundle: Anime2KFaceBundle | null = null;
let bundlePromise: Promise<Anime2KFaceBundle> | null = null;

export function getCachedAnime2KFaceBundle(): Anime2KFaceBundle | null {
  return cachedBundle;
}

export function setCachedAnime2KFaceBundle(bundle: Anime2KFaceBundle): void {
  cachedBundle = bundle;
  if (bundle.scannedHair !== undefined) {
    setGlobalScannedHairOverlayV2(bundle.scannedHair);
  }
}

/**
 * Loads the neutral 1650 base mesh, applies the studio manifold remesh fitted to
 * the 68 symmetric portrait landmarks, samples the character palette, and bakes
 * the 1024x1024 Azimuthal UV face paint canvas with sealed 3D eyeball domes & lips.
 */
export async function loadOrGetAnime2KFaceBundle(): Promise<Anime2KFaceBundle> {
  if (cachedBundle) return cachedBundle;
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const raw = await loadRaw1650BaseMeshV2();
      const remesh = buildRemeshed1650HeadV2(raw, DEFAULT_REMESH_1650_OPTIONS_V2);
      const artProfile = await extractFaceArtProfileFromImage(
        singleFaceFront2KUrl,
        DEFAULT_HEAD_LANDMARKS_68_V2
      );
      const [canvas, hairLayers] = await Promise.all([
        bakePortraitFaceCanvasV2({
          imageUrl: singleFaceFront2KUrl,
          shell: remesh.shell,
          landmarks: DEFAULT_HEAD_LANDMARKS_68_V2,
          warpMetrics: remesh.warpMetrics,
          skinLit: artProfile.skinLit ?? [248, 224, 210],
          skinMid: artProfile.skinMid ?? [232, 198, 182],
          skinShd: artProfile.skinShd ?? [188, 144, 130],
          size: 1024,
        }),
        bakeScannedHairLayersV2({
          imageUrl: singleFaceFront2KUrl,
          landmarks: DEFAULT_HEAD_LANDMARKS_68_V2,
          hairLandmarks: DEFAULT_HAIR_LANDMARKS_V2,
          skinLit: artProfile.skinLit ?? [248, 224, 210],
          skinMid: artProfile.skinMid ?? [232, 198, 182],
          skinShd: artProfile.skinShd ?? [188, 144, 130],
          size: 768,
        }),
      ]);

      const scannedHair: ScannedHairOverlayV2 = {
        backCanvas: hairLayers.backCanvas,
        frontCanvas: hairLayers.frontCanvas,
        worldScale: remesh.warpMetrics.worldScale,
        worldCenterY: remesh.warpMetrics.worldCenterY,
        sampledPalette: hairLayers.sampledPalette,
        hairLandmarks: hairLayers.hairLandmarks,
      };
      setGlobalScannedHairOverlayV2(scannedHair);

      const bundle: Anime2KFaceBundle = {
        shell: remesh.shell,
        facePaintCanvas: canvas,
        faceArtProfile: artProfile,
        scannedHair,
      };
      cachedBundle = bundle;
      return bundle;
    })().catch((err) => {
      bundlePromise = null;
      throw err;
    });
  }
  return bundlePromise;
}

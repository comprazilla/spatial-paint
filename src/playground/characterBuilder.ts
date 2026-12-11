import * as THREE from 'three';
import { buildAdaptedBodyAndSkeleton, loadAnatomicalBase } from './baseMeshAdapter';
import { attachFunctional3DFaceRig } from './faceRigBuilder';
import { captureReferenceImage } from './imageCapture';
import { buildReferenceProceduralCharacter } from './referenceProceduralBuilder';
import { buildFittedWardrobe } from './wardrobeAdapter';
import type { BuiltPlaygroundCharacter, CharacterDNA, ReferenceCaptureResult } from './types';

function countObjectTriangles(obj: THREE.Object3D): number {
  let tris = 0;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const geo = (child as THREE.Mesh).geometry;
      if (!geo) return;
      if (geo.index) tris += Math.floor(geo.index.count / 3);
      else if (geo.attributes.position) tris += Math.floor(geo.attributes.position.count / 3);
    }
  });
  return tris;
}

/**
 * Assembles the Playground V2 3D Character:
 * - Reference Mode (1, 2, 3 or 4 reference pose images): 100% procedural 3D geometry & textures
 *   driven directly by the reference contours, pixel colors, and multi-view depth (ZERO base mold).
 * - Generic Mode (no reference image): Parametric anatomical base + adaptive wardrobe.
 */
export async function buildPlaygroundCharacter(
  dna: CharacterDNA,
  capture?: ReferenceCaptureResult | null
): Promise<BuiltPlaygroundCharacter> {
  let activeCapture: ReferenceCaptureResult | null | undefined = capture;
  if (dna.referenceImageUrl && dna.id !== 'eliana') {
    const matchesCapture =
      capture &&
      capture.imageUrl === dna.referenceImageUrl &&
      (capture.sideImageUrl || '') === (dna.referenceSideImageUrl || '') &&
      (capture.backImageUrl || '') === (dna.referenceBackImageUrl || '') &&
      (capture.pose4ImageUrl || '') === (dna.referencePose4ImageUrl || '');
    activeCapture = matchesCapture
      ? capture
      : await captureReferenceImage(
          dna.referenceImageUrl,
          dna.referenceSideImageUrl,
          dna.referenceBackImageUrl,
          dna.referencePose4ImageUrl
        );
    if (!dna.useWrap3DArticulated) {
      return buildReferenceProceduralCharacter(dna, activeCapture);
    }
  }

  const base = await loadAnatomicalBase();
  const adapted = buildAdaptedBodyAndSkeleton(base, dna, dna.id === 'eliana' ? null : activeCapture);
  const faceParts = attachFunctional3DFaceRig(adapted.bones, adapted.landmarks, dna);
  const wardrobe = buildFittedWardrobe(adapted, dna);

  const rootGroup = new THREE.Group();
  rootGroup.name = `PlaygroundCharacter_${dna.id}`;
  rootGroup.add(adapted.bodyMesh);
  if (adapted.outlineMesh) {
    rootGroup.add(adapted.outlineMesh);
  }
  for (const wm of wardrobe.meshes) {
    // Only add top-level SkinnedMeshes to rootGroup (meshes already attached to head/foot/chest bones stay parented!)
    if (!wm.parent) {
      rootGroup.add(wm);
    }
  }
  rootGroup.add(adapted.skeletonHelper);

  const bodyGeo = adapted.geometry;
  const bodyTriangles = bodyGeo.index ? Math.floor(bodyGeo.index.count / 3) : 0;
  const totalTriangles = countObjectTriangles(rootGroup);

  const dispose = () => {
    adapted.geometry.dispose();
    adapted.material.dispose();
    adapted.skeletonHelper.dispose();
    for (const tex of adapted.textures) tex.dispose();
    for (const d of adapted.extraDisposables) d.dispose();
    for (const d of faceParts.disposables) d.dispose();
    for (const d of wardrobe.disposables) d.dispose();
  };

  return {
    rootGroup,
    bodyMesh: adapted.bodyMesh,
    skeleton: adapted.skeleton,
    bones: adapted.bones,
    restBoneQuats: adapted.restBoneQuats,
    restBonePos: adapted.restBonePos,
    skeletonHelper: adapted.skeletonHelper,
    landmarks: adapted.landmarks,
    wardrobeMeshes: wardrobe.meshes,
    faceParts: {
      eyeLGroup: faceParts.eyeLGroup,
      eyeRGroup: faceParts.eyeRGroup,
      upperLashL: faceParts.upperLashL,
      upperLashR: faceParts.upperLashR,
      browL: faceParts.browL,
      browR: faceParts.browR,
      teethUpper: faceParts.teethUpper,
      teethLower: faceParts.teethLower,
      tongue: faceParts.tongue,
    },
    stats: {
      boneCount: adapted.skeleton.bones.length,
      bodyVertices: adapted.geometry.attributes.position.count,
      bodyTriangles,
      totalTriangles,
    },
    dispose,
  };
}

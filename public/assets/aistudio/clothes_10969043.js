// Contract:
// createClothes(THREE, materials, rng, refs) -> { group }
// refs: { body: { group, joints, metrics }, headFace?: ... }
export function createClothes(THREE, materials, rng, refs) {
  const group = new THREE.Group();
  group.name = 'Clothes';

  const joints = refs && refs.body && refs.body.joints ? refs.body.joints : {};
  const fallbackParent = group;

  // Deterministic variation (consume rng in fixed order)
  const shirtExtra = rng() * 0.03;          // 0..0.03
  const sleeveLen = 0.13 + rng() * 0.05;    // 0.13..0.18
  const pantsBulk = 0.005 + rng() * 0.01;   // 0.005..0.015
  const emblemScale = 0.85 + rng() * 0.3;   // 0.85..1.15
  const shoeAccentZ = 0.015 + rng() * 0.01; // small deterministic offset

  const tag = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const addTo = (jointName, mesh) => {
    const parent = joints[jointName] || fallbackParent;
    parent.add(mesh);
  };

  // --- Torso: t-shirt / top (clothPrimary) ---
  const shirt = tag(
    new THREE.Mesh(
      new THREE.CapsuleGeometry(0.205 + shirtExtra, 0.46, 8, 16),
      materials.clothPrimary
    )
  );
  shirt.name = 'ShirtTorso';
  shirt.position.set(0, 0.18, 0);
  addTo('chest', shirt);

  // Chest accent panel/emblem (butterfly iridescent) for visual interest
  const emblem = tag(
    new THREE.Mesh(
      new THREE.CircleGeometry(0.045 * emblemScale, 24),
      materials.butterflyIridescent
    )
  );
  emblem.name = 'ChestEmblem';
  emblem.position.set(0, 0.28, 0.218 + shirtExtra);
  emblem.rotation.set(0, 0, 0);
  addTo('chest', emblem);

  const emblemTrim = tag(
    new THREE.Mesh(
      new THREE.RingGeometry(0.046 * emblemScale, 0.054 * emblemScale, 24),
      materials.clothAccent
    )
  );
  emblemTrim.name = 'ChestEmblemTrim';
  emblemTrim.position.set(0, 0.28, 0.219 + shirtExtra);
  addTo('chest', emblemTrim);

  // Collar/neckline accent
  const collar = tag(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.085, 0.012, 8, 20, Math.PI),
      materials.clothAccent
    )
  );
  collar.name = 'CollarAccent';
  collar.position.set(0, 0.44, 0.11);
  collar.rotation.set(Math.PI, 0, 0);
  addTo('chest', collar);

  // --- Sleeves on upper arms (follow arm animation) ---
  const makeSleeve = (side) => {
    const sleeve = tag(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(0.078, sleeveLen, 6, 12),
        materials.clothPrimary
      )
    );
    sleeve.name = `Sleeve_${side}`;
    sleeve.position.set(0, -sleeveLen * 0.45, 0);
    addTo(side === 'L' ? 'upperArmL' : 'upperArmR', sleeve);

    const cuff = tag(
      new THREE.Mesh(
        new THREE.TorusGeometry(0.072, 0.008, 8, 16),
        materials.clothAccent
      )
    );
    cuff.name = `SleeveCuff_${side}`;
    cuff.position.set(0, -sleeveLen * 0.95, 0);
    cuff.rotation.x = Math.PI / 2;
    addTo(side === 'L' ? 'upperArmL' : 'upperArmR', cuff);
  };
  makeSleeve('L');
  makeSleeve('R');

  // --- Waist / belt area (attached to hips) ---
  const waistBand = tag(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.205, 0.215, 0.14, 16),
      materials.clothSecondary
    )
  );
  waistBand.name = 'PantsWaist';
  waistBand.position.set(0, -0.03, 0);
  addTo('hips', waistBand);

  const belt = tag(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.212, 0.016, 8, 28),
      materials.clothAccent
    )
  );
  belt.name = 'Belt';
  belt.position.set(0, 0.02, 0);
  belt.rotation.x = Math.PI / 2;
  addTo('hips', belt);

  const buckle = tag(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.03, 0.012),
      materials.metal
    )
  );
  buckle.name = 'BeltBuckle';
  buckle.position.set(0, 0.02, 0.224);
  addTo('hips', buckle);

  // --- Pants: thighs and calves (follow leg joints) ---
  const makePantsLeg = (side) => {
    const upperJoint = side === 'L' ? 'upperLegL' : 'upperLegR';
    const lowerJoint = side === 'L' ? 'lowerLegL' : 'lowerLegR';

    const thigh = tag(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(0.112 + pantsBulk, 0.26, 6, 12),
        materials.clothSecondary
      )
    );
    thigh.name = `PantsThigh_${side}`;
    thigh.position.set(0, -0.21, 0);
    addTo(upperJoint, thigh);

    // Side stripe accent for visual interest
    const stripe = tag(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.34, 0.01),
        materials.clothAccent
      )
    );
    stripe.name = `PantsStripe_${side}`;
    const stripeX = side === 'L' ? 0.112 + pantsBulk + 0.004 : -(0.112 + pantsBulk + 0.004);
    stripe.position.set(stripeX, -0.2, 0.0);
    addTo(upperJoint, stripe);

    const calf = tag(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(0.092 + pantsBulk, 0.27, 6, 12),
        materials.clothSecondary
      )
    );
    calf.name = `PantsCalf_${side}`;
    calf.position.set(0, -0.21, 0);
    addTo(lowerJoint, calf);

    const hem = tag(
      new THREE.Mesh(
        new THREE.TorusGeometry(0.086 + pantsBulk, 0.008, 8, 16),
        materials.clothAccent
      )
    );
    hem.name = `PantsHem_${side}`;
    hem.position.set(0, -0.36, 0);
    hem.rotation.x = Math.PI / 2;
    addTo(lowerJoint, hem);
  };
  makePantsLeg('L');
  makePantsLeg('R');

  // --- Shoes (attached to feet) ---
  const makeShoe = (side) => {
    const footJoint = side === 'L' ? 'footL' : 'footR';
    const shoeGroup = new THREE.Group();
    shoeGroup.name = `Shoe_${side}`;

    const base = tag(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.115, 0.075, 0.25),
        materials.shoe
      )
    );
    base.position.set(0, -0.035, 0.06);
    shoeGroup.add(base);

    const toe = tag(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(0.045, 0.08, 6, 10),
        materials.shoe
      )
    );
    toe.rotation.z = Math.PI / 2;
    toe.rotation.y = Math.PI / 2;
    toe.position.set(0, -0.045, 0.17);
    shoeGroup.add(toe);

    const sole = tag(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.122, 0.018, 0.265),
        materials.clothSecondary
      )
    );
    sole.position.set(0, -0.075, 0.062);
    shoeGroup.add(sole);

    // Iridescent accent strip (butterfly-inspired material)
    const accentStrip = tag(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.118, 0.018, 0.12),
        materials.butterflyIridescent
      )
    );
    accentStrip.position.set(0, -0.01, 0.04 + shoeAccentZ);
    shoeGroup.add(accentStrip);

    // Small rear tab accent
    const tab = tag(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.035, 0.01),
        materials.clothAccent
      )
    );
    tab.position.set(0, 0.0, -0.07);
    shoeGroup.add(tab);

    addTo(footJoint, shoeGroup);
  };
  makeShoe('L');
  makeShoe('R');

  // Keep returned group in scene graph for bookkeeping when possible
  if (refs && refs.body && refs.body.group) {
    refs.body.group.add(group);
  }

  return { group };
}

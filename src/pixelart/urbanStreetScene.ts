import * as THREE from 'three';
import type { PixelPaletteTheme } from './pixelArtHDCompositor';

const GROUND_Y = -414;
const ROAD_Y = -426;

interface AnimatedCar {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  laneDir: 1 | -1;
  speed: number;
  x: number;
  wrapSpan: number;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  phase: number;
}

interface InteriorPersonRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  forearmL: THREE.Group;
  armR: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  prop?: THREE.Object3D;
}

interface StreetPedestrian {
  rig: InteriorPersonRig;
  baseZ: number;
  dir: 1 | -1;
  speed: number;
  minX: number;
  maxX: number;
  x: number;
  phase: number;
}

function makeNearestCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function createSidewalkTileTexture(): THREE.CanvasTexture {
  return makeNearestCanvasTex(
    64,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#9aa0a8';
      ctx.fillRect(0, 0, w, h);
      const colors = ['#9ea4ac', '#9399a1', '#a5abb3', '#8f959e'];
      for (let gy = 0; gy < 4; gy++) {
        for (let gx = 0; gx < 4; gx++) {
          const ci = (gx * 3 + gy * 5) % colors.length;
          ctx.fillStyle = colors[ci];
          ctx.fillRect(gx * 16 + 1, gy * 16 + 1, 14, 14);
          // subtle top highlight
          ctx.fillStyle = '#b4bac2';
          ctx.fillRect(gx * 16 + 1, gy * 16 + 1, 14, 1);
        }
      }
      ctx.fillStyle = '#6f757e';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(i * 16, 0, 1, h);
        ctx.fillRect(0, i * 16, w, 1);
      }
    },
    18,
    3
  );
}

function createRoadAsphaltTexture(): THREE.CanvasTexture {
  return makeNearestCanvasTex(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#363b45';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          const hVal = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
          const f = hVal - Math.floor(hVal);
          if (f > 0.72) {
            ctx.fillStyle = '#404652';
            ctx.fillRect(x, y, 2, 2);
          } else if (f < 0.2) {
            ctx.fillStyle = '#2d313a';
            ctx.fillRect(x, y, 2, 2);
          }
        }
      }
      // Subtle center road markings
      ctx.fillStyle = '#e5be53';
      ctx.fillRect(8, 61, 44, 6);
      ctx.fillRect(76, 61, 44, 6);
    },
    14,
    1
  );
}

function createBrickTexture(baseHex: string, mortarHex: string, altHex: string): THREE.CanvasTexture {
  return makeNearestCanvasTex(
    64,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = mortarHex;
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const cols = 4;
      const rowH = h / rows;
      const colW = w / cols;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const pick = ((r * 7 + c * 11) & 3) === 0 ? altHex : baseHex;
          ctx.fillStyle = pick;
          ctx.fillRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2);
        }
      }
    },
    4,
    3
  );
}

function createShopSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  textHex: string,
  accentHex: string
): THREE.CanvasTexture {
  return makeNearestCanvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = accentHex;
    ctx.fillRect(10, 10, 10, h - 20);
    ctx.fillRect(w - 20, 10, 10, h - 20);

    ctx.fillStyle = textHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(title, w * 0.5, h * 0.42);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 12px monospace';
    ctx.fillText(subtitle, w * 0.5, h * 0.77);
  });
}

function createAwningTexture(stripeA: string, stripeB: string): THREE.CanvasTexture {
  return makeNearestCanvasTex(
    64,
    32,
    (ctx, w, h) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
        ctx.fillRect(i * 8, 0, 8, h);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, h - 5, w, 5);
    },
    3,
    1
  );
}

function createGlassSheenTexture(): THREE.CanvasTexture {
  return makeNearestCanvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(195, 232, 255, 0.08)';
    ctx.fillRect(0, 0, w, h);
    // Crisp diagonal pixel-art glass reflection streaks
    ctx.fillStyle = 'rgba(235, 248, 255, 0.24)';
    for (let i = 0; i < 22; i++) {
      ctx.fillRect(14 + i * 2, h - 18 - i * 4, 6, 4);
      ctx.fillRect(36 + i * 2, h - 22 - i * 4, 3, 4);
    }
    ctx.fillStyle = 'rgba(235, 248, 255, 0.16)';
    for (let i = 0; i < 14; i++) {
      ctx.fillRect(86 + i * 2, h - 36 - i * 4, 4, 4);
    }
  });
}

function createWindowGlowTexture(warmColor: string, frameColor: string): THREE.CanvasTexture {
  return makeNearestCanvasTex(64, 80, (ctx, w, h) => {
    ctx.fillStyle = frameColor;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = warmColor;
    ctx.fillRect(5, 5, w - 10, h - 10);
    // Window crossbars + curtain edge
    ctx.fillStyle = 'rgba(255, 245, 210, 0.35)';
    ctx.fillRect(8, 8, 14, h - 16);
    ctx.fillStyle = frameColor;
    ctx.fillRect(w * 0.5 - 2, 0, 4, h);
    ctx.fillRect(0, h * 0.48, w, 4);
  });
}

/**
 * Builds a clean multi-part beveled/extruded prism mesh helper (zero single-box placeholders).
 */
function buildBeveledBlockGeo(w: number, h: number, d: number, bevel = 2): THREE.ExtrudeGeometry {
  const hw = Math.max(1, w * 0.5 - bevel);
  const hh = Math.max(1, h * 0.5 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(1, d - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

/**
 * Builds an articulated stylized character rig for shop interiors & pedestrians
 * using sculpted beveled torso/head/limb segments (never bare primitive spheres/cylinders).
 */
function buildInteriorPerson(
  shirtHex: string,
  pantsHex: string,
  skinHex: string,
  hairHex: string,
  apronHex: string | null,
  propType: 'none' | 'basket' | 'mug' | 'bag',
  trackDispose: (res: { dispose(): void }) => void
): InteriorPersonRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.72, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.75, flatShading: true });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.82, flatShading: true });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.68, flatShading: true });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#272a34', roughness: 0.8, flatShading: true });
  trackDispose(skinMat);
  trackDispose(shirtMat);
  trackDispose(pantsMat);
  trackDispose(hairMat);
  trackDispose(shoeMat);

  // Pelvis / Hips (Y ~ 96 above feet at Y = 0)
  const pelvisGeo = buildBeveledBlockGeo(30, 18, 20, 2.5);
  trackDispose(pelvisGeo);
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.position.set(0, 96, 0);
  root.add(pelvis);

  // Articulated Legs
  const makeLeg = (sx: number): THREE.Group => {
    const legG = new THREE.Group();
    legG.position.set(sx * 9.5, 92, 0);
    const thighGeo = buildBeveledBlockGeo(13, 44, 15, 2);
    const shinGeo = buildBeveledBlockGeo(11.5, 42, 13.5, 1.8);
    const footGeo = buildBeveledBlockGeo(12, 10, 22, 1.5);
    trackDispose(thighGeo);
    trackDispose(shinGeo);
    trackDispose(footGeo);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, -22, 0);
    const shin = new THREE.Mesh(shinGeo, pantsMat);
    shin.position.set(0, -64, 0);
    const foot = new THREE.Mesh(footGeo, shoeMat);
    foot.position.set(0, -87, 4);

    legG.add(thigh, shin, foot);
    return legG;
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);
  root.add(legL, legR);

  // Torso group pivoted at waist (Y = 104)
  const torso = new THREE.Group();
  torso.position.set(0, 104, 0);
  root.add(torso);

  const chestGeo = buildBeveledBlockGeo(34, 46, 22, 3);
  trackDispose(chestGeo);
  const chest = new THREE.Mesh(chestGeo, shirtMat);
  chest.position.set(0, 24, 0);
  torso.add(chest);

  if (apronHex) {
    const apronMat = new THREE.MeshStandardMaterial({ color: apronHex, roughness: 0.78 });
    trackDispose(apronMat);
    const apronGeo = buildBeveledBlockGeo(29, 54, 4, 1);
    const strapGeo = buildBeveledBlockGeo(22, 18, 24, 0.8);
    trackDispose(apronGeo);
    trackDispose(strapGeo);
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(0, 8, 10.5);
    const bib = new THREE.Mesh(strapGeo, apronMat);
    bib.position.set(0, 34, 0);
    torso.add(apron, bib);
  }

  // Head + Hair + Crisp Pixel Eyes
  const head = new THREE.Group();
  head.position.set(0, 52, 0);
  torso.add(head);

  const neckGeo = buildBeveledBlockGeo(11, 12, 11, 1.5);
  const headGeo = buildBeveledBlockGeo(24, 27, 24, 3);
  const hairTopGeo = buildBeveledBlockGeo(27, 13, 27, 2.5);
  const hairBackGeo = buildBeveledBlockGeo(26, 24, 11, 2);
  const eyeGeo = buildBeveledBlockGeo(3.2, 4.2, 1.5, 0.3);
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1d28', roughness: 0.4 });
  trackDispose(neckGeo);
  trackDispose(headGeo);
  trackDispose(hairTopGeo);
  trackDispose(hairBackGeo);
  trackDispose(eyeGeo);
  trackDispose(eyeMat);

  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 4, 0);
  const skull = new THREE.Mesh(headGeo, skinMat);
  skull.position.set(0, 19, 0);
  const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
  hairTop.position.set(0, 29, -1);
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.position.set(0, 18, -8.5);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(5.2, 19.5, 11.8);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-5.2, 19.5, 11.8);
  head.add(neck, skull, hairTop, hairBack, eyeL, eyeR);

  // Articulated Arms + Forearms
  const makeArm = (sx: number): { arm: THREE.Group; forearm: THREE.Group } => {
    const arm = new THREE.Group();
    arm.position.set(sx * 21, 42, 0);
    const upGeo = buildBeveledBlockGeo(10, 24, 11, 1.5);
    const lowGeo = buildBeveledBlockGeo(9, 22, 10, 1.3);
    const handGeo = buildBeveledBlockGeo(8, 9, 8, 1.2);
    trackDispose(upGeo);
    trackDispose(lowGeo);
    trackDispose(handGeo);

    const upper = new THREE.Mesh(upGeo, shirtMat);
    upper.position.set(0, -11, 0);
    arm.add(upper);

    const forearm = new THREE.Group();
    forearm.position.set(0, -23, 0);
    arm.add(forearm);

    const lower = new THREE.Mesh(lowGeo, skinMat);
    lower.position.set(0, -10, 0);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -23, 0);
    forearm.add(lower, hand);

    return { arm, forearm };
  };

  const left = makeArm(1);
  const right = makeArm(-1);
  torso.add(left.arm, right.arm);

  let prop: THREE.Object3D | undefined;
  if (propType === 'basket') {
    const bGroup = new THREE.Group();
    const bMat = new THREE.MeshStandardMaterial({ color: '#e0533c', roughness: 0.65 });
    const fMat = new THREE.MeshStandardMaterial({ color: '#6cb848', roughness: 0.7 });
    const oMat = new THREE.MeshStandardMaterial({ color: '#f29f33', roughness: 0.65 });
    const bGeo = buildBeveledBlockGeo(18, 12, 14, 1.5);
    const itemGeo = buildBeveledBlockGeo(6, 6, 6, 1);
    trackDispose(bMat);
    trackDispose(fMat);
    trackDispose(oMat);
    trackDispose(bGeo);
    trackDispose(itemGeo);
    const body = new THREE.Mesh(bGeo, bMat);
    const apple = new THREE.Mesh(itemGeo, fMat);
    apple.position.set(-3, 5, 1);
    const orange = new THREE.Mesh(itemGeo, oMat);
    orange.position.set(3, 6, -1);
    bGroup.add(body, apple, orange);
    bGroup.position.set(0, -26, 4);
    right.forearm.add(bGroup);
    prop = bGroup;
  } else if (propType === 'mug') {
    const mMat = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.35 });
    const cMat = new THREE.MeshStandardMaterial({ color: '#4c2c1b', roughness: 0.5 });
    const mGeo = buildBeveledBlockGeo(7, 9, 7, 1.2);
    const cGeo = buildBeveledBlockGeo(5, 2, 5, 0.4);
    trackDispose(mMat);
    trackDispose(cMat);
    trackDispose(mGeo);
    trackDispose(cGeo);
    const mGroup = new THREE.Group();
    const cup = new THREE.Mesh(mGeo, mMat);
    const coffee = new THREE.Mesh(cGeo, cMat);
    coffee.position.set(0, 4.2, 0);
    mGroup.add(cup, coffee);
    mGroup.position.set(0, -24, 5);
    right.forearm.add(mGroup);
    prop = mGroup;
  } else if (propType === 'bag') {
    const bagMat = new THREE.MeshStandardMaterial({ color: '#c89b62', roughness: 0.8 });
    const bagGeo = buildBeveledBlockGeo(13, 18, 8, 1);
    trackDispose(bagMat);
    trackDispose(bagGeo);
    const bag = new THREE.Mesh(bagGeo, bagMat);
    bag.position.set(0, -28, 3);
    left.forearm.add(bag);
    prop = bag;
  }

  return {
    root,
    torso,
    head,
    armL: left.arm,
    forearmL: left.forearm,
    armR: right.arm,
    forearmR: right.forearm,
    legL,
    legR,
    prop,
  };
}

/**
 * Builds an articulated stylized vehicle (sedan, hatchback, or kei-van)
 * using sculpted side-profile extrusions, windows, bumpers, lights, and rotating wheels.
 */
function buildCompositeCar(
  style: 'sedan' | 'hatch' | 'van' | 'taxi',
  bodyHex: string,
  laneDir: 1 | -1,
  speed: number,
  startX: number,
  z: number,
  wrapSpan: number,
  trackDispose: (res: { dispose(): void }) => void
): AnimatedCar {
  const group = new THREE.Group();
  group.position.set(startX, ROAD_Y, z);
  if (laneDir < 0) group.rotation.y = Math.PI;

  const paintMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.42, metalness: 0.15 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#272a33', roughness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#7ab2d4',
    roughness: 0.18,
    metalness: 0.35,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#cfd6de', roughness: 0.35, metalness: 0.45 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff6d0',
    emissive: '#ffdf85',
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#ff4242',
    emissive: '#e62222',
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });

  [paintMat, trimMat, glassMat, tireMat, rimMat, headlightMat, taillightMat].forEach(trackDispose);

  const length = style === 'van' ? 305 : style === 'hatch' ? 270 : 320;
  const width = style === 'van' ? 128 : 132;
  const hl = length * 0.5;

  // Sculpted side silhouette profile (extruded cleanly across width!)
  const profile = new THREE.Shape();
  if (style === 'van') {
    profile.moveTo(-hl, 22);
    profile.lineTo(hl - 6, 22);
    profile.lineTo(hl, 54);
    profile.lineTo(hl - 16, 128);
    profile.lineTo(-hl + 14, 128);
    profile.lineTo(-hl, 114);
    profile.closePath();
  } else if (style === 'hatch') {
    profile.moveTo(-hl, 20);
    profile.lineTo(hl - 6, 20);
    profile.lineTo(hl, 52);
    profile.lineTo(hl - 48, 60);
    profile.lineTo(hl - 86, 108);
    profile.lineTo(-hl + 28, 108);
    profile.lineTo(-hl, 58);
    profile.closePath();
  } else {
    // Classic 3-box sedan / taxi
    profile.moveTo(-hl, 20);
    profile.lineTo(hl - 6, 20);
    profile.lineTo(hl, 52);
    profile.lineTo(hl - 58, 58);
    profile.lineTo(hl - 96, 106);
    profile.lineTo(-hl + 74, 106);
    profile.lineTo(-hl + 42, 62);
    profile.lineTo(-hl, 58);
    profile.closePath();
  }

  const chassisGeo = new THREE.ExtrudeGeometry(profile, {
    depth: width - 8,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 3,
    bevelSegments: 1,
  });
  chassisGeo.translate(0, 0, -(width - 8) * 0.5);
  trackDispose(chassisGeo);
  const chassis = new THREE.Mesh(chassisGeo, paintMat);
  group.add(chassis);

  // Recessed side & front/rear cabin glass strip
  const winLen = style === 'van' ? length * 0.72 : style === 'hatch' ? length * 0.56 : length * 0.44;
  const winH = style === 'van' ? 44 : 38;
  const winY = style === 'van' ? 92 : 82;
  const winX = style === 'van' ? 10 : style === 'hatch' ? -10 : -8;
  const sideWinGeo = buildBeveledBlockGeo(winLen, winH, width + 3, 1);
  trackDispose(sideWinGeo);
  const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
  sideWin.position.set(winX, winY, 0);
  group.add(sideWin);

  const windGeo = buildBeveledBlockGeo(18, winH + 2, width - 16, 1);
  trackDispose(windGeo);
  const frontWind = new THREE.Mesh(windGeo, glassMat);
  frontWind.position.set(style === 'van' ? hl - 12 : hl - 72, winY, 0);
  frontWind.rotation.z = style === 'van' ? -0.18 : -0.62;
  group.add(frontWind);

  // Front & rear bumpers
  const bumpGeo = buildBeveledBlockGeo(14, 16, width + 6, 2);
  trackDispose(bumpGeo);
  const fBump = new THREE.Mesh(bumpGeo, trimMat);
  fBump.position.set(hl + 2, 24, 0);
  const rBump = new THREE.Mesh(bumpGeo, trimMat);
  rBump.position.set(-hl - 2, 24, 0);
  group.add(fBump, rBump);

  // Headlights & Taillights
  const lampGeo = buildBeveledBlockGeo(8, 12, 22, 1);
  trackDispose(lampGeo);
  for (const sz of [-1, 1] as const) {
    const hlMesh = new THREE.Mesh(lampGeo, headlightMat);
    hlMesh.position.set(hl + 1, 44, sz * (width * 0.34));
    const tlMesh = new THREE.Mesh(lampGeo, taillightMat);
    tlMesh.position.set(-hl - 1, 46, sz * (width * 0.34));
    group.add(hlMesh, tlMesh);
  }

  // Optional Taxi Roof Sign / Van Roof Rack
  if (style === 'taxi') {
    const signGeo = buildBeveledBlockGeo(24, 14, 42, 1.5);
    trackDispose(signGeo);
    const sign = new THREE.Mesh(signGeo, headlightMat);
    sign.position.set(-6, 116, 0);
    group.add(sign);
  } else if (style === 'van') {
    const rackGeo = buildBeveledBlockGeo(150, 7, width - 24, 1);
    trackDispose(rackGeo);
    const rack = new THREE.Mesh(rackGeo, trimMat);
    rack.position.set(-14, 134, 0);
    group.add(rack);
  }

  // 4 Octagonal Composite Wheels (tire + hubcap)
  const wheelProfile = new THREE.Shape();
  const tireR = 23;
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const wx = Math.cos(a) * tireR;
    const wy = Math.sin(a) * tireR;
    if (i === 0) wheelProfile.moveTo(wx, wy);
    else wheelProfile.lineTo(wx, wy);
  }
  wheelProfile.closePath();

  const tireGeo = new THREE.ExtrudeGeometry(wheelProfile, {
    depth: 18,
    bevelEnabled: true,
    bevelThickness: 2,
    bevelSize: 1.5,
    bevelSegments: 1,
  });
  tireGeo.translate(0, 0, -9);
  const rimGeo = buildBeveledBlockGeo(20, 20, 21, 1);
  trackDispose(tireGeo);
  trackDispose(rimGeo);

  const wheels: THREE.Object3D[] = [];
  const wheelX = hl - 56;
  const wheelZ = width * 0.5 - 3;
  for (const wx of [wheelX, -wheelX]) {
    for (const wz of [-wheelZ, wheelZ]) {
      const wG = new THREE.Group();
      wG.position.set(wx, tireR, wz);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      wG.add(tire, rim);
      group.add(wG);
      wheels.push(wG);
    }
  }

  return {
    group,
    wheels,
    laneDir,
    speed,
    x: startX,
    wrapSpan,
    headlightMat,
    taillightMat,
    phase: Math.abs(startX) * 0.017,
  };
}

/**
 * Full living 3D Urban City Block (`Quarteirão Urbano`) for HD Pixel Art Studio:
 * - Sidewalks, granite curbs, zebra crosswalk, retro streetlamps, park bench
 * - 6 multi-part animated cars passing in opposite lanes with spinning wheels & glowing lights
 * - Lit Mercearia ("MERCEARIA") & Café ("CAFÉ") with wide clear storefront windows
 * - Stocked grocery counters, produce shelves, pastry cases & 4 animated people inside visible through glass
 * - Multi-story brick & concrete upper apartments + rooftop silhouettes (sky remains open for quantized sky gradient)
 */
export class UrbanStreetScene {
  public readonly group = new THREE.Group();

  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly cars: AnimatedCar[] = [];
  private readonly pedestrians: StreetPedestrian[] = [];

  // Lit Storefront Interior Actors (visible right through the windows!)
  private readonly grocer: InteriorPersonRig;
  private readonly shopper: InteriorPersonRig;
  private readonly barista: InteriorPersonRig;
  private readonly cafePatron: InteriorPersonRig;

  // Scene Lights + Emissives synced with PixelPaletteTheme
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly merceariaLight: THREE.PointLight;
  private readonly cafeLight: THREE.PointLight;
  private readonly lampBulbMat: THREE.MeshStandardMaterial;
  private readonly aptWindowMat: THREE.MeshStandardMaterial;
  private readonly shopBulbMat: THREE.MeshStandardMaterial;

  constructor() {
    // 1. Lights
    this.hemiLight = new THREE.HemisphereLight('#f5c99f', '#424763', 0.92);
    this.sunLight = new THREE.DirectionalLight('#ffd7a8', 1.35);
    this.sunLight.position.set(520, 480, 560);
    this.merceariaLight = new THREE.PointLight('#ffe0a3', 2.4, 980, 0.9);
    this.merceariaLight.position.set(-210, GROUND_Y + 265, -880);
    this.cafeLight = new THREE.PointLight('#ffd08a', 2.3, 950, 0.9);
    this.cafeLight.position.set(440, GROUND_Y + 255, -880);
    this.group.add(this.hemiLight, this.sunLight, this.merceariaLight, this.cafeLight);

    // 2. Shared Procedural Textures & Materials
    const sidewalkTex = createSidewalkTileTexture();
    const roadTex = createRoadAsphaltTexture();
    const brickRedTex = createBrickTexture('#9e4e43', '#6e4942', '#8a4239');
    const brickCreamTex = createBrickTexture('#c9b292', '#9b876e', '#bda382');
    const brickTealTex = createBrickTexture('#4d6f74', '#395257', '#446267');
    const merceariaSignTex = createShopSignTexture(
      'MERCEARIA',
      'FRUTAS · PÃES · CAFÉ',
      '#1e4631',
      '#e5be67',
      '#fff5dc',
      '#f2b84b'
    );
    const cafeSignTex = createShopSignTexture(
      'CAFÉ & PÃO',
      'ESPRESSO · DOCES',
      '#3c231c',
      '#e9c47f',
      '#fff2df',
      '#e38b4f'
    );
    const bookSignTex = createShopSignTexture(
      'LIVRARIA',
      'SEBO · DISCOS',
      '#1f3246',
      '#9bc3d8',
      '#edf5fb',
      '#f0b557'
    );
    const greenAwningTex = createAwningTexture('#2a6c48', '#f0e7d5');
    const terraAwningTex = createAwningTexture('#a94832', '#f4e6d2');
    const blueAwningTex = createAwningTexture('#2a4e76', '#e8ecf2');
    const glassSheenTex = createGlassSheenTexture();
    const aptWinTex = createWindowGlowTexture('#ffd98a', '#303442');

    [
      sidewalkTex,
      roadTex,
      brickRedTex,
      brickCreamTex,
      brickTealTex,
      merceariaSignTex,
      cafeSignTex,
      bookSignTex,
      greenAwningTex,
      terraAwningTex,
      blueAwningTex,
      glassSheenTex,
      aptWinTex,
    ].forEach((t) => this.disposables.push(t));

    const sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.9 });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#787e88', roughness: 0.85 });
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 });
    const crosswalkMat = new THREE.MeshStandardMaterial({ color: '#ebe7db', roughness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({
      map: glassSheenTex,
      color: '#bfe6ff',
      transparent: true,
      opacity: 0.16,
      roughness: 0.15,
      metalness: 0.1,
      depthWrite: false,
    });
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff4cb',
      emissive: '#ffce6b',
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });
    this.shopBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff6da',
      emissive: '#ffd27a',
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });
    this.aptWindowMat = new THREE.MeshStandardMaterial({
      map: aptWinTex,
      emissive: '#ffcb70',
      emissiveMap: aptWinTex,
      emissiveIntensity: 0.6,
      roughness: 0.35,
    });

    [
      sidewalkMat,
      curbMat,
      roadMat,
      crosswalkMat,
      glassMat,
      this.lampBulbMat,
      this.shopBulbMat,
      this.aptWindowMat,
    ].forEach((m) => this.disposables.push(m));

    const addBlock = (
      parent: THREE.Object3D,
      w: number,
      h: number,
      d: number,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      bevel = 1.5
    ) => {
      const geo = buildBeveledBlockGeo(w, h, d, bevel);
      this.disposables.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    // 3. Foreground Sidewalk (hero feet rest flush on Y = -414) + Curb + Crosswalk + Road + Far Sidewalk
    addBlock(this.group, 3800, 26, 450, sidewalkMat, 0, GROUND_Y - 13, 75, 0);
    addBlock(this.group, 3800, 18, 22, curbMat, 0, GROUND_Y - 9, -150, 2);

    // Roadway (Y = -426)
    addBlock(this.group, 3800, 16, 480, roadMat, 0, ROAD_Y - 8, -390, 0);

    // Zebra Crosswalk stripes leading from foreground sidewalk toward Mercearia!
    for (let i = 0; i < 6; i++) {
      addBlock(this.group, 220, 2, 24, crosswalkMat, -18, ROAD_Y + 0.5, -192 - i * 74, 0.5);
    }

    // Far Sidewalk & Curb
    addBlock(this.group, 3800, 18, 22, curbMat, 0, GROUND_Y - 9, -622, 2);
    addBlock(this.group, 3800, 26, 175, sidewalkMat, 0, GROUND_Y - 13, -715, 0);

    // 4. Foreground Street Furniture (off-center so 0,0 hero + 360 orbit stay unobstructed)
    const ironMat = new THREE.MeshStandardMaterial({ color: '#242934', roughness: 0.55, metalness: 0.3 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#8d5d3c', roughness: 0.78 });
    const redPropMat = new THREE.MeshStandardMaterial({ color: '#b53830', roughness: 0.6 });
    const greenLeafMat = new THREE.MeshStandardMaterial({ color: '#3b7d48', roughness: 0.78 });
    [ironMat, woodMat, redPropMat, greenLeafMat].forEach((m) => this.disposables.push(m));

    const buildStreetlamp = (x: number, z: number) => {
      const lamp = new THREE.Group();
      lamp.position.set(x, GROUND_Y, z);
      addBlock(lamp, 26, 22, 26, ironMat, 0, 11, 0, 2);
      addBlock(lamp, 12, 330, 12, ironMat, 0, 185, 0, 1.5);
      addBlock(lamp, 44, 10, 10, ironMat, x < 0 ? 18 : -18, 348, 0, 1.5);
      const bx = x < 0 ? 36 : -36;
      addBlock(lamp, 24, 10, 24, ironMat, bx, 340, 0, 1.5);
      addBlock(lamp, 18, 24, 18, this.lampBulbMat, bx, 323, 0, 2);
      this.group.add(lamp);
    };
    buildStreetlamp(-365, -135);
    buildStreetlamp(380, -135);

    // Wooden Park Bench (left foreground sidewalk)
    const bench = new THREE.Group();
    bench.position.set(-285, GROUND_Y, -90);
    addBlock(bench, 118, 10, 34, woodMat, 0, 42, 0, 1.2);
    addBlock(bench, 118, 28, 8, woodMat, 0, 68, -14, 1.2);
    addBlock(bench, 10, 42, 30, ironMat, -48, 21, 0, 1);
    addBlock(bench, 10, 42, 30, ironMat, 48, 21, 0, 1);
    this.group.add(bench);

    // Fire Hydrant + Planter on right sidewalk
    const hydrant = new THREE.Group();
    hydrant.position.set(275, GROUND_Y, -122);
    addBlock(hydrant, 22, 46, 22, redPropMat, 0, 23, 0, 2.5);
    addBlock(hydrant, 28, 8, 28, redPropMat, 0, 48, 0, 2);
    addBlock(hydrant, 32, 12, 12, ironMat, 0, 34, 0, 1.5);
    this.group.add(hydrant);

    const planter = new THREE.Group();
    planter.position.set(345, GROUND_Y, -82);
    addBlock(planter, 52, 36, 52, curbMat, 0, 18, 0, 2);
    addBlock(planter, 44, 34, 44, greenLeafMat, 0, 48, 0, 3);
    addBlock(planter, 30, 22, 30, greenLeafMat, 6, 70, -4, 3);
    this.group.add(planter);

    // 5. MAIN STOREFRONT 1: "MERCEARIA" (X ∈ [-520, +110], Z ∈ [-1120, -735])
    // Placed right behind the hero so Portrait / Upper Body / Full Body all catch the lit window & people inside!
    const mercGroup = new THREE.Group();
    this.group.add(mercGroup);
    const brickRedMat = new THREE.MeshStandardMaterial({ map: brickRedTex, roughness: 0.85 });
    const creamWallMat = new THREE.MeshStandardMaterial({ color: '#f3e7cf', roughness: 0.82 });
    const shopFloorMat = new THREE.MeshStandardMaterial({ color: '#d7cab3', roughness: 0.78 });
    const greenFrameMat = new THREE.MeshStandardMaterial({ color: '#214c37', roughness: 0.6 });
    const greenAwningMat = new THREE.MeshStandardMaterial({ map: greenAwningTex, roughness: 0.75 });
    const mercSignMat = new THREE.MeshStandardMaterial({
      map: merceariaSignTex,
      emissive: '#ffdc96',
      emissiveMap: merceariaSignTex,
      emissiveIntensity: 0.35,
      roughness: 0.45,
    });
    const shelfWoodMat = new THREE.MeshStandardMaterial({ color: '#8f5e3b', roughness: 0.75 });
    const counterMat = new THREE.MeshStandardMaterial({ color: '#4c7856', roughness: 0.7 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#9ba6b2', roughness: 0.4, metalness: 0.35 });
    [
      brickRedMat,
      creamWallMat,
      shopFloorMat,
      greenFrameMat,
      greenAwningMat,
      mercSignMat,
      shelfWoodMat,
      counterMat,
      metalMat,
    ].forEach((m) => this.disposables.push(m));

    const mCx = -205;
    const mW = 630;
    const mFrontZ = -738;
    const mBackZ = -1095;
    const mDepth = mFrontZ - mBackZ; // 357
    const mMidZ = (mFrontZ + mBackZ) * 0.5;

    // Open Interior Room Shell (back wall, left/right side walls, floor, ceiling)
    addBlock(mercGroup, mW, 12, mDepth, shopFloorMat, mCx, GROUND_Y + 6, mMidZ, 0);
    addBlock(mercGroup, mW, 385, 22, creamWallMat, mCx, GROUND_Y + 195, mBackZ, 1);
    addBlock(mercGroup, 26, 385, mDepth, creamWallMat, mCx - mW * 0.5 + 13, GROUND_Y + 195, mMidZ, 1);
    addBlock(mercGroup, 26, 385, mDepth, creamWallMat, mCx + mW * 0.5 - 13, GROUND_Y + 195, mMidZ, 1);
    addBlock(mercGroup, mW, 24, mDepth, creamWallMat, mCx, GROUND_Y + 375, mMidZ, 1);

    // Front Facade Frame around HUGE clear storefront window (X ∈ [-475, +45], Y ∈ [GROUND_Y+45, GROUND_Y+330])
    // Left shop door bay + brick pillars
    addBlock(mercGroup, 62, 390, 26, brickRedMat, mCx - mW * 0.5 + 31, GROUND_Y + 195, mFrontZ, 2);
    addBlock(mercGroup, 58, 390, 26, brickRedMat, mCx + mW * 0.5 - 29, GROUND_Y + 195, mFrontZ, 2);
    // Low knee-wall under window (only 55 units tall so legs, counter & produce crates show clearly!)
    addBlock(mercGroup, mW - 110, 58, 24, greenFrameMat, mCx, GROUND_Y + 29, mFrontZ, 2);
    // Header lintel + glowing MERCEARIA Signboard + Striped Awning
    addBlock(mercGroup, mW, 64, 28, greenFrameMat, mCx, GROUND_Y + 362, mFrontZ, 2);
    addBlock(mercGroup, 410, 74, 14, mercSignMat, mCx, GROUND_Y + 364, mFrontZ + 18, 2);
    // Angled Awning
    const awningM = addBlock(mercGroup, mW - 14, 14, 124, greenAwningMat, mCx, GROUND_Y + 324, mFrontZ + 56, 1.5);
    awningM.rotation.x = 0.24;

    // Window mullions + Transparent glass pane (drawn after interior with depthWrite:false)
    addBlock(mercGroup, 10, 275, 16, greenFrameMat, mCx - 85, GROUND_Y + 195, mFrontZ, 1);
    addBlock(mercGroup, 10, 275, 16, greenFrameMat, mCx + 115, GROUND_Y + 195, mFrontZ, 1);
    addBlock(mercGroup, mW - 110, 10, 16, greenFrameMat, mCx, GROUND_Y + 265, mFrontZ, 1);
    const mercGlass = addBlock(mercGroup, mW - 124, 268, 4, glassMat, mCx, GROUND_Y + 192, mFrontZ + 4, 0);
    mercGlass.renderOrder = 3;

    // Interior Hanging Pendant Lamps (glowing warmly above counter & aisles!)
    for (const lx of [mCx - 125, mCx + 85]) {
      addBlock(mercGroup, 4, 52, 4, ironMat, lx, GROUND_Y + 338, -875, 0.5);
      addBlock(mercGroup, 36, 14, 36, greenFrameMat, lx, GROUND_Y + 310, -875, 2);
      addBlock(mercGroup, 22, 16, 22, this.shopBulbMat, lx, GROUND_Y + 298, -875, 2);
    }

    // Interior Stocked Grocery Shelves along Back Wall (colorful jars, cartons, produce!)
    const prodColors = ['#e04f3d', '#f0a63a', '#4da852', '#f3e37c', '#4589c8', '#e87996'];
    const prodMats = prodColors.map((hex) => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55 });
      this.disposables.push(m);
      return m;
    });

    addBlock(mercGroup, 480, 280, 56, shelfWoodMat, mCx, GROUND_Y + 148, mBackZ + 42, 2);
    for (let row = 0; row < 4; row++) {
      const sy = GROUND_Y + 72 + row * 58;
      addBlock(mercGroup, 468, 8, 62, counterMat, mCx, sy, mBackZ + 46, 1);
      for (let col = 0; col < 10; col++) {
        const px = mCx - 204 + col * 45;
        const pMat = prodMats[(row * 3 + col) % prodMats.length];
        addBlock(mercGroup, 24, 28 + ((col + row) % 2) * 8, 22, pMat, px, sy + 20, mBackZ + 52, 1.5);
      }
    }

    // Interior Checkout Counter (left-center inside window so grocer stands right behind it!)
    addBlock(mercGroup, 235, 92, 66, shelfWoodMat, mCx - 85, GROUND_Y + 52, -855, 2);
    addBlock(mercGroup, 245, 10, 74, creamWallMat, mCx - 85, GROUND_Y + 100, -855, 1.5);
    // Cash register & grocery bags on counter
    addBlock(mercGroup, 36, 28, 30, metalMat, mCx - 145, GROUND_Y + 118, -852, 1.5);
    addBlock(mercGroup, 22, 28, 16, shelfWoodMat, mCx - 55, GROUND_Y + 118, -850, 1);
    addBlock(mercGroup, 14, 14, 14, prodMats[0], mCx - 20, GROUND_Y + 112, -852, 1.5);

    // Interior Island Produce Stand (right side inside window)
    addBlock(mercGroup, 145, 76, 86, shelfWoodMat, mCx + 150, GROUND_Y + 44, -900, 2);
    for (let k = 0; k < 5; k++) {
      addBlock(mercGroup, 22, 16, 22, prodMats[k % 3], mCx + 105 + k * 24, GROUND_Y + 90, -895, 2);
    }

    // Outdoor Fruit & Vegetable Crates under Mercearia Awning
    for (let c = 0; c < 3; c++) {
      const cx = mCx - 170 + c * 68;
      addBlock(mercGroup, 58, 42, 42, shelfWoodMat, cx, GROUND_Y + 21, mFrontZ + 28, 1.5);
      addBlock(mercGroup, 46, 18, 30, prodMats[c % 3], cx, GROUND_Y + 46, mFrontZ + 28, 2);
    }

    // Mercearia Upper Story Apartments (Y = GROUND_Y + 390 .. +860)
    addBlock(mercGroup, mW, 470, mDepth, brickRedMat, mCx, GROUND_Y + 625, mMidZ, 2);
    addBlock(mercGroup, mW + 22, 26, mDepth + 24, creamWallMat, mCx, GROUND_Y + 868, mMidZ, 2);
    // 3 Apartment Windows + Balconies on 2nd floor + Rooftop Water Tower
    for (const wx of [mCx - 185, mCx, mCx + 185]) {
      addBlock(mercGroup, 88, 118, 12, this.aptWindowMat, wx, GROUND_Y + 530, mFrontZ + 6, 1.5);
      addBlock(mercGroup, 88, 108, 12, this.aptWindowMat, wx, GROUND_Y + 720, mFrontZ + 6, 1.5);
      addBlock(mercGroup, 108, 24, 34, ironMat, wx, GROUND_Y + 478, mFrontZ + 18, 1);
    }
    // Rooftop Water Tower silhouette
    addBlock(mercGroup, 14, 72, 14, ironMat, mCx + 165, GROUND_Y + 914, mMidZ + 40, 1);
    addBlock(mercGroup, 14, 72, 14, ironMat, mCx + 225, GROUND_Y + 914, mMidZ + 40, 1);
    addBlock(mercGroup, 94, 88, 94, woodMat, mCx + 195, GROUND_Y + 986, mMidZ + 40, 4);
    addBlock(mercGroup, 102, 22, 102, ironMat, mCx + 195, GROUND_Y + 1036, mMidZ + 40, 3);

    // 6. MERCEARIA INTERIOR ANIMATED PEOPLE (clearly visible through the glass!)
    this.grocer = buildInteriorPerson(
      '#f4efe4',
      '#2e3646',
      '#efc7ae',
      '#3c2b22',
      '#2e6b48',
      'bag',
      (r) => this.disposables.push(r)
    );
    this.grocer.root.position.set(mCx - 92, GROUND_Y + 12, -915);
    this.grocer.root.rotation.y = 0.25;
    mercGroup.add(this.grocer.root);

    this.shopper = buildInteriorPerson(
      '#d96b52',
      '#394c68',
      '#e5baa0',
      '#241e26',
      null,
      'basket',
      (r) => this.disposables.push(r)
    );
    this.shopper.root.position.set(mCx + 45, GROUND_Y + 12, -830);
    this.shopper.root.rotation.y = -0.65;
    mercGroup.add(this.shopper.root);

    // 7. STOREFRONT 2: "CAFÉ & PÃO" (X ∈ [+135, +755], Z ∈ [-1120, -735])
    const cafeGroup = new THREE.Group();
    this.group.add(cafeGroup);
    const brickCreamMat = new THREE.MeshStandardMaterial({ map: brickCreamTex, roughness: 0.85 });
    const cafeWoodMat = new THREE.MeshStandardMaterial({ color: '#4d2c22', roughness: 0.7 });
    const cafeWallMat = new THREE.MeshStandardMaterial({ color: '#f4dfbe', roughness: 0.8 });
    const terraAwningMat = new THREE.MeshStandardMaterial({ map: terraAwningTex, roughness: 0.75 });
    const cafeSignMat = new THREE.MeshStandardMaterial({
      map: cafeSignTex,
      emissive: '#ffcf88',
      emissiveMap: cafeSignTex,
      emissiveIntensity: 0.4,
      roughness: 0.45,
    });
    [brickCreamMat, cafeWoodMat, cafeWallMat, terraAwningMat, cafeSignMat].forEach((m) =>
      this.disposables.push(m)
    );

    const cCx = 445;
    const cW = 610;
    addBlock(cafeGroup, cW, 12, mDepth, shopFloorMat, cCx, GROUND_Y + 6, mMidZ, 0);
    addBlock(cafeGroup, cW, 385, 22, cafeWallMat, cCx, GROUND_Y + 195, mBackZ, 1);
    addBlock(cafeGroup, 26, 385, mDepth, cafeWallMat, cCx - cW * 0.5 + 13, GROUND_Y + 195, mMidZ, 1);
    addBlock(cafeGroup, 26, 385, mDepth, cafeWallMat, cCx + cW * 0.5 - 13, GROUND_Y + 195, mMidZ, 1);
    addBlock(cafeGroup, cW, 24, mDepth, cafeWallMat, cCx, GROUND_Y + 375, mMidZ, 1);

    addBlock(cafeGroup, 58, 390, 26, cafeWoodMat, cCx - cW * 0.5 + 29, GROUND_Y + 195, mFrontZ, 2);
    addBlock(cafeGroup, 58, 390, 26, cafeWoodMat, cCx + cW * 0.5 - 29, GROUND_Y + 195, mFrontZ, 2);
    addBlock(cafeGroup, cW - 110, 56, 24, cafeWoodMat, cCx, GROUND_Y + 28, mFrontZ, 2);
    addBlock(cafeGroup, cW, 64, 28, cafeWoodMat, cCx, GROUND_Y + 362, mFrontZ, 2);
    addBlock(cafeGroup, 390, 72, 14, cafeSignMat, cCx, GROUND_Y + 364, mFrontZ + 18, 2);
    const awningC = addBlock(cafeGroup, cW - 14, 14, 120, terraAwningMat, cCx, GROUND_Y + 324, mFrontZ + 54, 1.5);
    awningC.rotation.x = 0.24;

    addBlock(cafeGroup, 10, 275, 16, cafeWoodMat, cCx - 20, GROUND_Y + 195, mFrontZ, 1);
    const cafeGlass = addBlock(cafeGroup, cW - 120, 268, 4, glassMat, cCx, GROUND_Y + 192, mFrontZ + 4, 0);
    cafeGlass.renderOrder = 3;

    // Café Counter, Espresso Machine, Warm Hanging Bulbs & Pastry Case
    addBlock(cafeGroup, 260, 92, 68, cafeWoodMat, cCx - 70, GROUND_Y + 52, -885, 2);
    addBlock(cafeGroup, 270, 10, 76, cafeWallMat, cCx - 70, GROUND_Y + 100, -885, 1.5);
    addBlock(cafeGroup, 56, 46, 38, metalMat, cCx - 125, GROUND_Y + 128, -885, 2); // espresso machine
    addBlock(cafeGroup, 72, 34, 42, glassMat, cCx + 5, GROUND_Y + 122, -880, 1);
    // Back menu chalkboard + shelving
    addBlock(cafeGroup, 280, 115, 10, ironMat, cCx - 30, GROUND_Y + 235, mBackZ + 18, 1.5);
    for (const lx of [cCx - 95, cCx + 115]) {
      addBlock(cafeGroup, 4, 58, 4, ironMat, lx, GROUND_Y + 334, -855, 0.5);
      addBlock(cafeGroup, 24, 18, 24, this.shopBulbMat, lx, GROUND_Y + 298, -855, 2);
    }

    // Café Window Bistro Table
    addBlock(cafeGroup, 62, 8, 62, cafeWoodMat, cCx + 145, GROUND_Y + 86, -830, 2);
    addBlock(cafeGroup, 12, 78, 12, ironMat, cCx + 145, GROUND_Y + 45, -830, 1);

    // Café Animated Barista & Customer
    this.barista = buildInteriorPerson(
      '#e9e2d2',
      '#242630',
      '#efc7ae',
      '#61412d',
      '#593224',
      'none',
      (r) => this.disposables.push(r)
    );
    this.barista.root.position.set(cCx - 75, GROUND_Y + 12, -945);
    this.barista.root.rotation.y = 0.15;
    cafeGroup.add(this.barista.root);

    this.cafePatron = buildInteriorPerson(
      '#3c6b7e',
      '#2c3140',
      '#f2cab2',
      '#1e202c',
      null,
      'mug',
      (r) => this.disposables.push(r)
    );
    this.cafePatron.root.position.set(cCx + 145, GROUND_Y + 12, -875);
    this.cafePatron.root.rotation.y = -0.35;
    cafeGroup.add(this.cafePatron.root);

    // Café Upper Story Apartments
    addBlock(cafeGroup, cW, 410, mDepth, brickCreamMat, cCx, GROUND_Y + 595, mMidZ, 2);
    addBlock(cafeGroup, cW + 20, 24, mDepth + 20, cafeWoodMat, cCx, GROUND_Y + 808, mMidZ, 2);
    for (const wx of [cCx - 165, cCx, cCx + 165]) {
      addBlock(cafeGroup, 84, 114, 12, this.aptWindowMat, wx, GROUND_Y + 520, mFrontZ + 6, 1.5);
      addBlock(cafeGroup, 84, 102, 12, this.aptWindowMat, wx, GROUND_Y + 690, mFrontZ + 6, 1.5);
    }

    // 8. LEFT CORNER NEIGHBOR: "LIVRARIA" (X ∈ [-1180, -545], Z ∈ [-1120, -735])
    const bookGroup = new THREE.Group();
    this.group.add(bookGroup);
    const brickTealMat = new THREE.MeshStandardMaterial({ map: brickTealTex, roughness: 0.85 });
    const blueAwningMat = new THREE.MeshStandardMaterial({ map: blueAwningTex, roughness: 0.75 });
    const bookSignMat = new THREE.MeshStandardMaterial({
      map: bookSignTex,
      emissive: '#9bd2f2',
      emissiveMap: bookSignTex,
      emissiveIntensity: 0.35,
      roughness: 0.45,
    });
    [brickTealMat, blueAwningMat, bookSignMat].forEach((m) => this.disposables.push(m));

    const bCx = -860;
    const bW = 630;
    addBlock(bookGroup, bW, 385, mDepth, creamWallMat, bCx, GROUND_Y + 195, mMidZ - 14, 1);
    addBlock(bookGroup, 420, 220, 14, this.aptWindowMat, bCx, GROUND_Y + 185, mFrontZ, 2);
    addBlock(bookGroup, 380, 72, 14, bookSignMat, bCx, GROUND_Y + 362, mFrontZ + 18, 2);
    const awningB = addBlock(bookGroup, bW - 24, 14, 114, blueAwningMat, bCx, GROUND_Y + 324, mFrontZ + 52, 1.5);
    awningB.rotation.x = 0.24;
    addBlock(bookGroup, bW, 500, mDepth, brickTealMat, bCx, GROUND_Y + 640, mMidZ, 2);
    for (const wx of [bCx - 165, bCx, bCx + 165]) {
      addBlock(bookGroup, 86, 116, 12, this.aptWindowMat, wx, GROUND_Y + 530, mFrontZ + 6, 1.5);
      addBlock(bookGroup, 86, 108, 12, this.aptWindowMat, wx, GROUND_Y + 720, mFrontZ + 6, 1.5);
    }

    // 9. DISTANT BLOCK FLANKS & SILHOUETTE TOWERS (for crisp 360° skyline depth)
    const flankMatA = new THREE.MeshStandardMaterial({ color: '#6b535e', roughness: 0.9 });
    const flankMatB = new THREE.MeshStandardMaterial({ color: '#4f5568', roughness: 0.9 });
    this.disposables.push(flankMatA, flankMatB);
    addBlock(this.group, 520, 760, 380, flankMatA, -1480, GROUND_Y + 380, -930, 2);
    addBlock(this.group, 520, 920, 380, flankMatB, 1050, GROUND_Y + 460, -930, 2);
    addBlock(this.group, 640, 1080, 380, flankMatB, -450, GROUND_Y + 540, -1480, 2);
    addBlock(this.group, 680, 960, 380, flankMatA, 380, GROUND_Y + 480, -1520, 2);

    // 10. ANIMATED PASSING CARS IN BOTH LANES!
    const wrapSpan = 3600;
    const carConfigs: Array<{
      style: 'sedan' | 'hatch' | 'van' | 'taxi';
      color: string;
      dir: 1 | -1;
      speed: number;
      x: number;
      z: number;
    }> = [
      { style: 'taxi', color: '#e6b83c', dir: 1, speed: 340, x: -950, z: -265 },
      { style: 'hatch', color: '#cf483c', dir: 1, speed: 340, x: 420, z: -265 },
      { style: 'van', color: '#e9ede6', dir: 1, speed: 340, x: 1620, z: -265 },
      { style: 'sedan', color: '#4576a8', dir: -1, speed: 390, x: 780, z: -502 },
      { style: 'van', color: '#5fa084', dir: -1, speed: 390, x: -580, z: -502 },
      { style: 'hatch', color: '#d87a42', dir: -1, speed: 390, x: -1720, z: -502 },
    ];
    for (const cfg of carConfigs) {
      const car = buildCompositeCar(
        cfg.style,
        cfg.color,
        cfg.dir,
        cfg.speed,
        cfg.x,
        cfg.z,
        wrapSpan,
        (r) => this.disposables.push(r)
      );
      this.cars.push(car);
      this.group.add(car.group);
    }

    // 11. SIDEWALK PEDESTRIANS ON FAR SIDEWALK (walking past shop windows!)
    const ped1 = buildInteriorPerson(
      '#d8b65a',
      '#2d394b',
      '#efc7ae',
      '#3a2920',
      null,
      'bag',
      (r) => this.disposables.push(r)
    );
    ped1.root.position.set(-480, GROUND_Y, -668);
    this.group.add(ped1.root);
    this.pedestrians.push({
      rig: ped1,
      baseZ: -668,
      dir: 1,
      speed: 78,
      minX: -950,
      maxX: 820,
      x: -480,
      phase: 0.4,
    });

    const ped2 = buildInteriorPerson(
      '#78a692',
      '#34303e',
      '#dfae92',
      '#1d1b24',
      null,
      'none',
      (r) => this.disposables.push(r)
    );
    ped2.root.position.set(360, GROUND_Y, -692);
    this.group.add(ped2.root);
    this.pedestrians.push({
      rig: ped2,
      baseZ: -692,
      dir: -1,
      speed: 68,
      minX: -950,
      maxX: 820,
      x: 360,
      phase: 2.1,
    });
  }

  public update(time: number, paletteTheme: PixelPaletteTheme, sunsetWarmth: number): void {
    // 1. Sync scene lighting & illuminated storefront warmth with PixelPaletteTheme
    const isNight = paletteTheme === 'night';
    const isSunset = paletteTheme === 'sunset';
    const isPaper = paletteTheme === 'paper';

    if (isNight) {
      this.hemiLight.color.set('#5570a8');
      this.hemiLight.groundColor.set('#1f2338');
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.set('#96b2ef');
      this.sunLight.intensity = 0.75;
      this.merceariaLight.intensity = 3.2;
      this.cafeLight.intensity = 3.0;
      this.lampBulbMat.emissiveIntensity = 1.6;
      this.shopBulbMat.emissiveIntensity = 1.75;
      this.aptWindowMat.emissiveIntensity = 1.25;
    } else if (isSunset) {
      const w = sunsetWarmth;
      this.hemiLight.color.set(w > 0.4 ? '#f5bf93' : '#ccd4e6');
      this.hemiLight.groundColor.set('#443c59');
      this.hemiLight.intensity = 0.94;
      this.sunLight.color.set(w > 0.4 ? '#ffd099' : '#fff0db');
      this.sunLight.intensity = 1.38;
      this.merceariaLight.intensity = 2.45;
      this.cafeLight.intensity = 2.35;
      this.lampBulbMat.emissiveIntensity = 0.95;
      this.shopBulbMat.emissiveIntensity = 1.25;
      this.aptWindowMat.emissiveIntensity = 0.65;
    } else if (isPaper) {
      this.hemiLight.color.set('#ffffff');
      this.hemiLight.groundColor.set('#9fa5b4');
      this.hemiLight.intensity = 1.15;
      this.sunLight.color.set('#fff9ef');
      this.sunLight.intensity = 1.35;
      this.merceariaLight.intensity = 1.9;
      this.cafeLight.intensity = 1.85;
      this.lampBulbMat.emissiveIntensity = 0.35;
      this.shopBulbMat.emissiveIntensity = 0.75;
      this.aptWindowMat.emissiveIntensity = 0.25;
    } else {
      // Studio crisp daylight
      this.hemiLight.color.set('#dce5f6');
      this.hemiLight.groundColor.set('#4b5369');
      this.hemiLight.intensity = 0.95;
      this.sunLight.color.set('#fff3e4');
      this.sunLight.intensity = 1.32;
      this.merceariaLight.intensity = 2.2;
      this.cafeLight.intensity = 2.1;
      this.lampBulbMat.emissiveIntensity = 0.65;
      this.shopBulbMat.emissiveIntensity = 1.05;
      this.aptWindowMat.emissiveIntensity = 0.5;
    }

    // 2. Animate passing cars in both lanes
    const halfSpan = 1800;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const raw = (car.x + halfSpan + car.laneDir * car.speed * time) % car.wrapSpan;
      const wrappedX = (raw < 0 ? raw + car.wrapSpan : raw) - halfSpan;
      car.group.position.x = wrappedX;
      car.group.position.y = ROAD_Y + Math.sin(time * 18 + car.phase) * 0.85;
      const wheelRot = -(time * car.speed) / 23;
      for (let w = 0; w < car.wheels.length; w++) {
        car.wheels[w].rotation.z = wheelRot;
      }
      car.headlightMat.emissiveIntensity = isNight ? 1.55 : isSunset ? 1.05 : 0.45;
      car.taillightMat.emissiveIntensity = isNight ? 1.35 : 0.85;
    }

    // 3. Animate sidewalk pedestrians strolling past Mercearia & Café
    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      const span = p.maxX - p.minX;
      const raw = (p.x - p.minX + p.dir * p.speed * time) % span;
      const wx = (raw < 0 ? raw + span : raw) + p.minX;
      p.rig.root.position.x = wx;
      p.rig.root.rotation.y = p.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const step = time * 5.2 + p.phase;
      const s = Math.sin(step);
      p.rig.root.position.y = GROUND_Y + Math.abs(Math.cos(step)) * 3.2;
      p.rig.legL.rotation.x = s * 0.48;
      p.rig.legR.rotation.x = -s * 0.48;
      p.rig.armL.rotation.x = -s * 0.36;
      p.rig.armR.rotation.x = s * 0.36;
      p.rig.torso.rotation.y = s * 0.08;
    }

    // 4. Animate People INSIDE the Mercearia (visible through storefront window!)
    // Grocer: scans/organizes items at register, bags produce, nods toward customer
    const gCycle = time * 2.1;
    this.grocer.torso.rotation.y = Math.sin(gCycle * 0.55) * 0.35;
    this.grocer.torso.rotation.x = 0.08 + Math.max(0, Math.sin(gCycle)) * 0.14;
    this.grocer.head.rotation.y = Math.sin(gCycle * 0.7 + 0.5) * 0.25;
    this.grocer.head.rotation.x = Math.sin(gCycle * 1.4) * 0.1;
    this.grocer.armR.rotation.x = -0.55 - Math.sin(gCycle * 1.6) * 0.38;
    this.grocer.forearmR.rotation.x = -0.65 - Math.cos(gCycle * 1.6) * 0.28;
    this.grocer.armL.rotation.x = -0.35 + Math.cos(gCycle * 1.1) * 0.25;
    this.grocer.forearmL.rotation.x = -0.55;

    // Mercearia Shopper: paces gently between produce stand & checkout counter, reaching out to inspect items
    const sCycle = time * 0.72;
    const browseSlide = Math.sin(sCycle);
    this.shopper.root.position.x = -155 + browseSlide * 62;
    this.shopper.root.rotation.y = browseSlide > 0 ? 0.55 : -2.35;
    const sWalk = Math.abs(Math.cos(sCycle)) > 0.25 ? Math.sin(time * 4.5) * 0.24 : 0;
    this.shopper.legL.rotation.x = sWalk;
    this.shopper.legR.rotation.x = -sWalk;
    this.shopper.armR.rotation.x = -0.65;
    this.shopper.forearmR.rotation.x = -0.65;
    // Reach left arm up to shelf/produce when inspecting
    this.shopper.armL.rotation.x = -0.75 - Math.max(0, Math.sin(time * 1.9)) * 0.55;
    this.shopper.forearmL.rotation.x = -0.45;
    this.shopper.head.rotation.y = Math.sin(time * 1.4) * 0.22;

    // 5. Animate People INSIDE the Café (visible through Café window!)
    const bCycle = time * 2.4;
    this.barista.torso.rotation.y = Math.sin(bCycle * 0.45) * 0.32;
    this.barista.armL.rotation.x = -0.65 - Math.sin(bCycle) * 0.28;
    this.barista.armL.rotation.z = Math.cos(bCycle * 1.4) * 0.14;
    this.barista.forearmL.rotation.x = -0.75;
    this.barista.armR.rotation.x = -0.58 + Math.cos(bCycle * 1.2) * 0.26;
    this.barista.forearmR.rotation.x = -0.68;
    this.barista.head.rotation.x = 0.1 + Math.sin(bCycle * 0.8) * 0.08;

    const pCycle = time * 1.3;
    const sip = Math.max(0, Math.sin(pCycle));
    this.cafePatron.armR.rotation.x = -0.55 - sip * 0.65;
    this.cafePatron.forearmR.rotation.x = -0.75 - sip * 0.45;
    this.cafePatron.head.rotation.x = -sip * 0.12;
    this.cafePatron.head.rotation.y = Math.sin(time * 0.85) * 0.24;
  }

  public dispose(): void {
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
    this.disposables.length = 0;
  }
}

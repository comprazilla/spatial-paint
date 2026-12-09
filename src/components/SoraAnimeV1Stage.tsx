import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Grid,
  Moon,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  SORA_LANDMARKS,
  type SoraEyeballData,
  type SoraMeshData,
  type SoraRigParams,
  applySoraRigDeformation,
  buildSoraV1AnimeCharacter,
} from '../engine/soraAnime3DEngine';

export type SoraFocusId = 'full' | 'face' | 'hands' | 'feet';
export type SoraAngleId = 'front' | 'threeQuarter' | 'profile' | 'back';

const SORA_PROMPT_TEXT = `SORA v1 ANIME — Prompt Oficial Aprovado

1. Pose Base (Rig-Friendly em V Aberto Para Cima):
   - Corpo ereto e simétrico em posição em V aberta (~38° acima dos ombros), com clavículas e deltoides já elevados para abaixar os braços sem quebrar o ombro nem a clavícula;
   - Mãos abertas voltadas para a frente com 5 dedos contínuos separados, palma esculpida e unhas;
   - Pernas levemente afastadas e pés anatômicos com 5 dedos separados, arco plantar, maléolos e unhas.

2. Rosto e Cabeça (Estilo Anime Genshin Impact — Pronto Para Rig Facial):
   - Queixo fino em V, bochechas suaves e mandíbula estilizada;
   - Olhos grandes em cavidades orbitais côncavas reais (olho côncavo) com globos oculares 3D independentes (íris safira-celeste com reflexos nítidos), pálpebras esculpidas e cílios bem marcados;
   - Nariz pequeno e delicado; cavidade bucal 3D real pronta para piscar, sorrir, abrir boca e olhar.

3. Manequim Anatômico (Sem Roupa, Zero Emenda):
   - Anatomia feminina estilizada anime (~6,5 cabeças), gerada diretamente em 3D procedural contínuo sem emenda de frente e costas.

4. Cabelo Curto:
   - Bob curto anime na altura da nuca/queixo, castanho-quente com anel de brilho anime (angel ring), franja leve aberta e mechas laterais emoldurando o queixo em V.

5. Figurino Casual Simples (Alternável):
   - Camiseta preta simples de gola redonda e manga curta acompanhando a Pose V;
   - Calça de moletom cinza-mescla claro até o tornozelo com cós elástico, cordão e punho ajustado;
   - Chinelo simples de dedo com tira em Y entre o dedão e o segundo dedo, exibindo os 5 dedos detalhados.

6. Pintura / Sombreamento (Estilo Índigo — Anime Cel-Painterly):
   - Cel-shading anime limpo e luminoso (zero aspecto de massinha ou impressão 3D), rubor suave, brilho angel ring no cabelo e contorno editorial sutil.`;

const FOCUS_BOXES: Record<
  SoraFocusId,
  { label: string; tx: number; ty: number; tz: number; dist: number }
> = {
  full: { label: 'Completa', tx: 0, ty: 556, tz: 0, dist: 2420 },
  face: { label: 'Rosto & Olhos', tx: 0, ty: 974, tz: 24, dist: 450 },
  hands: { label: 'Mãos (5 Dedos)', tx: 290, ty: 1024, tz: 8, dist: 270 },
  feet: { label: 'Pés & Chinelo', tx: 0, ty: 78, tz: 24, dist: 330 },
};

const ANGLE_PRESETS: Record<
  SoraAngleId,
  { label: string; yaw: number; pitch: number }
> = {
  front: { label: '0° Frente', yaw: 0, pitch: 0.02 },
  threeQuarter: { label: '3/4', yaw: 0.42, pitch: 0.04 },
  profile: { label: '90° Perfil', yaw: Math.PI * 0.5, pitch: 0.02 },
  back: { label: '180° Costas', yaw: Math.PI, pitch: 0.03 },
};

const DEFAULT_RIG: SoraRigParams = {
  armLower: 0,
  fingerCurl: 0,
  blink: 0,
  mouthOpen: 0,
  smile: 0.15,
  eyeGazeX: 0,
};

export interface SoraAnimeV1StageProps {
  darkBg: boolean;
  onToggleDarkBg: () => void;
  onSwitchToBasketball?: () => void;
  onSwitchToMaya: () => void;
  onSwitchToIndigo360: () => void;
  onCloseToStudio: () => void;
}

function buildSoraGeo(part: SoraMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(part.colors, 3));
  geo.setAttribute('aMatType', new THREE.BufferAttribute(part.matType, 1));
  geo.setAttribute('aDetail', new THREE.BufferAttribute(part.detail, 1));
  geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
  return geo;
}

function buildEyeballGeo(eye: SoraEyeballData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(eye.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(eye.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(eye.uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(eye.indices, 1));
  return geo;
}

const ANIME_CEL_VERTEX_SHADER = /* glsl */ `
  attribute float aMatType;
  attribute float aDetail;

  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying float vMatType;
  varying float vDetail;

  void main() {
    vColor = color;
    vMatType = aMatType;
    vDetail = aDetail;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Shader Anime Cel-Painterly estilo Índigo / Genshin Impact (limpo, luminoso, zero aspecto de massinha)
const ANIME_CEL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLightDir;
  uniform vec3 uFillDir;
  uniform float uDarkBg;

  varying vec3 vColor;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying float vMatType;
  varying float vDetail;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uLightDir);
    vec3 Lf = normalize(uFillDir);
    vec3 H = normalize(L + V);

    float ndl = dot(N, L);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fill = clamp((dot(N, Lf) + 0.5) * 0.5, 0.0, 1.0);
    float wrapLight = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);

    vec3 base = vColor;
    vec3 col = base;

    if (vMatType < 0.5) {
      // 0: PELE ANIME (estilo Índigo / Genshin: sombra pêssego-rosada limpa + leitura anatômica real em sRGB!)
      float cel = smoothstep(0.38, 0.58, wrapLight - vDetail * 0.44);
      vec3 shadowTint = base * vec3(0.84, 0.66, 0.69) + vec3(0.012, 0.003, 0.005);
      vec3 litTint = base * vec3(1.01, 1.00, 0.99);
      col = mix(shadowTint, litTint, cel);
      // Subsurface pêssego sutil no terminator anime (valores lineares calibrados para sRGB)
      float terminator = exp(-pow((wrapLight - 0.46) * 6.5, 2.0));
      col += vec3(0.022, 0.006, 0.004) * terminator;
      // Luz de preenchimento suave mantendo contraste anatômico
      col += base * fill * 0.032;
      // Rim light suave anime nas bordas
      float rim = pow(1.0 - ndv, 3.0) * smoothstep(-0.2, 0.85, ndl + 0.35);
      col += vec3(0.048, 0.034, 0.030) * rim;
      // Brilho suave nas unhas sem cruzar borda de outro material
      float nailMask = smoothstep(0.16, 0.36, vMatType);
      float nailGloss = pow(max(dot(N, H), 0.0), 32.0) * 0.16 * nailMask;
      col += vec3(1.0, 0.96, 0.97) * nailGloss;
    } else if (vMatType < 1.5) {
      // 1: CABELO ANIME CURTO (cel 2 bandas castanho-quente + anel brilhante horizontal "Angel Ring"!)
      float cel = smoothstep(0.30, 0.52, wrapLight - vDetail * 0.24);
      vec3 hairShadow = base * vec3(0.58, 0.50, 0.64);
      vec3 hairLit = base * vec3(1.16, 1.09, 1.06);
      col = mix(hairShadow, hairLit, cel);
      col += base * fill * 0.075;

      // Halo horizontal anime ("Angel Ring") na coroa e franja (calibrado em espaço linear)
      float haloBand = smoothstep(956.0, 1004.0, vWorldPos.y) * smoothstep(1078.0, 1038.0, vWorldPos.y);
      float specAxis = 1.0 - abs(dot(N, normalize(vec3(0.12, 0.52, 0.84))) - 0.72) * 3.8;
      float angelRing = smoothstep(0.45, 0.82, clamp(specAxis, 0.0, 1.0)) * haloBand * (0.45 + 0.55 * cel);
      col += vec3(0.105, 0.068, 0.044) * angelRing;

      // Rim quente suave no contorno do cabelo
      float rim = pow(1.0 - ndv, 2.8) * 0.16;
      col += vec3(0.085, 0.052, 0.038) * rim;
    } else if (vMatType < 2.5) {
      // 2: TECIDO FOSCO ANIME (camiseta preta carvão com dobras legíveis + moletom com caimento!)
      float cel = smoothstep(0.30, 0.55, wrapLight - vDetail * 0.36);
      vec3 clothShadow = base * vec3(0.58, 0.62, 0.72);
      vec3 clothLit = base * vec3(1.18, 1.19, 1.24) + vec3(0.005, 0.006, 0.009);
      col = mix(clothShadow, clothLit, cel);
      // Realce de dobra e contorno em espaço linear para camiseta preta ter volume limpo
      float foldLift = pow(max(dot(N, normalize(vec3(-0.3, 0.6, 0.74))), 0.0), 3.0) * 0.014;
      col += vec3(0.008, 0.009, 0.012) * fill + vec3(foldLift);
      float rim = pow(1.0 - ndv, 2.7) * (uDarkBg > 0.5 ? 0.16 : 0.11);
      col += vec3(0.045, 0.052, 0.075) * rim;
    } else if (vMatType < 3.5) {
      // 3: CHINELO (sola EVA e tira em Y)
      float cel = smoothstep(0.30, 0.56, wrapLight);
      col = mix(base * 0.74, base * 1.05, cel);
      float spec = pow(max(dot(N, H), 0.0), 18.0) * 0.032;
      col += vec3(spec);
    } else if (vMatType < 4.5) {
      // 4: UNHAS DAS MÃOS E PÉS (acabamento rosado perolado limpo)
      float cel = smoothstep(0.32, 0.52, wrapLight);
      col = mix(base * 0.85, base * 1.04, cel);
      float gloss = pow(max(dot(N, H), 0.0), 32.0) * 0.14;
      col += vec3(1.0, 0.96, 0.97) * gloss;
    } else {
      // 5: CÍLIOS, VINCO PÁLPEBRA, BOCA E SOBRANCELHAS (traço escuro firme)
      col = base * (0.86 + 0.14 * wrapLight);
    }

    // Contorno editorial suave estilo Índigo na silhueta (em espaço linear para sRGB)
    float edgeStrength = vMatType < 0.5 ? 0.16 : (vMatType < 1.5 ? 0.20 : 0.16);
    float edgeInk = pow(1.0 - ndv, 4.4) * edgeStrength;
    vec3 inkCol = vec3(0.025, 0.016, 0.028);
    col = mix(col, inkCol, clamp(edgeInk, 0.0, 0.34));

    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

const EYEBALL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalDir;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  void main() {
    vLocalDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Shader de Olho Anime estilo Genshin Impact (íris expressiva maior preenchendo a abertura!)
const EYEBALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uSide;
  varying vec3 vLocalDir;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  void main() {
    vec3 p = normalize(vLocalDir);

    // Esclera branca suave com sombra natural da pálpebra superior (encaixe côncavo)
    vec3 sclera = vec3(0.97, 0.98, 1.0);
    float upperLidAO = smoothstep(0.06, 0.44, p.y);
    sclera = mix(sclera, vec3(0.74, 0.78, 0.89), upperLidAO * 0.62);

    if (p.z <= 0.05) {
      vec3 backCol = pow(max(sclera * 0.85, vec3(0.0)), vec3(2.2));
      gl_FragColor = vec4(backCol, 1.0);
      #include <colorspace_fragment>
      return;
    }

    // Coordenadas da íris oval maior estilo anime Genshin Impact (preenche com suavidade sem olhar arregalado!)
    vec2 q = vec2(p.x / 0.58, (p.y - 0.01) / 0.58);
    float r = length(q);

    vec3 col = sclera;
    if (r < 1.06) {
      // Anel limbal escuro bem nítido
      float irisMask = 1.0 - smoothstep(0.95, 1.03, r);
      float limbal = smoothstep(0.78, 0.95, r);

      // Gradiente vertical da íris: safira profunda em cima -> azul vibrante -> ciano luminoso embaixo
      float gradY = clamp(q.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 topIris = vec3(0.07, 0.14, 0.36);
      vec3 midIris = vec3(0.14, 0.40, 0.82);
      vec3 lowGlow = vec3(0.36, 0.84, 0.98);
      vec3 irisCol = mix(lowGlow, midIris, smoothstep(0.12, 0.54, gradY));
      irisCol = mix(irisCol, topIris, smoothstep(0.50, 0.88, gradY));

      // Raios delicados da íris anime
      float ang = atan(q.y, q.x);
      float rays = 0.5 + 0.5 * cos(ang * 16.0);
      irisCol += vec3(0.08, 0.15, 0.22) * rays * (1.0 - gradY) * smoothstep(0.32, 0.72, r);

      // Meia-lua luminosa na parte inferior da íris
      float crescent = smoothstep(0.26, 0.78, r) * smoothstep(0.05, -0.58, q.y) * (1.0 - limbal);
      irisCol = mix(irisCol, vec3(0.62, 0.96, 1.0), crescent * 0.65);

      // Anel externo escuro
      irisCol = mix(irisCol, vec3(0.04, 0.07, 0.18), limbal * 0.88);

      // Sombra da pálpebra sobre o topo da íris
      irisCol = mix(irisCol, vec3(0.05, 0.08, 0.22), smoothstep(0.30, 0.82, q.y) * 0.58);

      // Pupila azul-marinho bem definida
      float pupilR = length(vec2(q.x * 1.05, (q.y - 0.02) * 0.95));
      float pupilMask = 1.0 - smoothstep(0.33, 0.40, pupilR);
      irisCol = mix(irisCol, vec3(0.03, 0.05, 0.14), pupilMask);

      col = mix(col, irisCol, irisMask);

      // Reflexos brancos anime (catchlight principal + micro-brilho inferior)
      vec2 hl1 = (q - vec2(-0.34 * uSide * 0.25 - 0.28, 0.36)) / vec2(0.24, 0.20);
      float c1 = 1.0 - smoothstep(0.72, 1.0, length(hl1));
      vec2 hl2 = (q - vec2(0.32, -0.34)) / vec2(0.11, 0.10);
      float c2 = 1.0 - smoothstep(0.70, 1.0, length(hl2));
      col = mix(col, vec3(1.0), clamp(c1 * 0.95 + c2 * 0.85, 0.0, 1.0));
    }

    // Suave escurecimento de borda para profundidade no encaixe côncavo
    float edgeFade = smoothstep(0.18, 0.65, p.z);
    col *= (0.86 + 0.14 * edgeFade);

    // Converte cor sRGB-autorada para linear antes do colorspace_fragment
    col = pow(max(col, vec3(0.0)), vec3(2.2));
    gl_FragColor = vec4(col, 1.0);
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
  varying vec2 vUv;
  void main() {
    float d = length((vUv - 0.5) * 2.0);
    float a = smoothstep(1.0, 0.15, d) * (uDarkBg > 0.5 ? 0.36 : 0.18);
    gl_FragColor = vec4(0.09, 0.11, 0.18, a);
  }
`;

export const SoraAnimeV1Stage: React.FC<SoraAnimeV1StageProps> = ({
  darkBg,
  onToggleDarkBg,
  onSwitchToBasketball,
  onSwitchToMaya,
  onSwitchToIndigo360,
  onCloseToStudio,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  const [focusId, setFocusId] = useState<SoraFocusId>('full');
  const [angleId, setAngleId] = useState<SoraAngleId | 'custom'>('threeQuarter');
  const [autoRotate, setAutoRotate] = useState(false);
  const [showHair, setShowHair] = useState(true);
  const [showClothes, setShowClothes] = useState(true);
  const [showWireframe, setShowWireframe] = useState(false);
  const [showRigPanel, setShowRigPanel] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [rig, setRig] = useState<SoraRigParams>(DEFAULT_RIG);

  const sora = useMemo(() => buildSoraV1AnimeCharacter(), []);

  const orbitRef = useRef({
    yaw: ANGLE_PRESETS.threeQuarter.yaw,
    pitch: ANGLE_PRESETS.threeQuarter.pitch,
    dist: FOCUS_BOXES.full.dist,
    tx: FOCUS_BOXES.full.tx,
    ty: FOCUS_BOXES.full.ty,
    tz: FOCUS_BOXES.full.tz,
    targetYaw: ANGLE_PRESETS.threeQuarter.yaw,
    targetPitch: ANGLE_PRESETS.threeQuarter.pitch,
    targetDist: FOCUS_BOXES.full.dist,
    targetTx: FOCUS_BOXES.full.tx,
    targetTy: FOCUS_BOXES.full.ty,
    targetTz: FOCUS_BOXES.full.tz,
    autoRotate: false,
    dirty: true,
  });

  const sceneRef = useRef<THREE.Scene | null>(null);
  const celMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const shadowMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const hairMeshRef = useRef<THREE.Mesh | null>(null);
  const hairWireRef = useRef<THREE.Mesh | null>(null);
  const clothesGroupRef = useRef<THREE.Group | null>(null);
  const clothesWireGroupRef = useRef<THREE.Group | null>(null);
  const bodyWireRef = useRef<THREE.Mesh | null>(null);
  const bodyGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const lashesGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const teeGeoRef = useRef<THREE.BufferGeometry | null>(null);
  const eyeLMeshRef = useRef<THREE.Mesh | null>(null);
  const eyeRMeshRef = useRef<THREE.Mesh | null>(null);

  const totalTriangles = useMemo(() => {
    let t = sora.bodyTriangles;
    if (showHair) t += sora.hairTriangles;
    if (showClothes) t += sora.outfitTriangles;
    return t;
  }, [sora, showHair, showClothes]);

  // Inicializa Three.js WebGL 3D 360°
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      32,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      10,
      9000
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;

    // Material Anime Cel-Painterly estilo Índigo
    const celMat = new THREE.ShaderMaterial({
      vertexShader: ANIME_CEL_VERTEX_SHADER,
      fragmentShader: ANIME_CEL_FRAGMENT_SHADER,
      vertexColors: true,
      side: THREE.FrontSide,
      uniforms: {
        uLightDir: { value: new THREE.Vector3(-0.34, 0.56, 0.76).normalize() },
        uFillDir: { value: new THREE.Vector3(0.55, 0.18, 0.52).normalize() },
        uDarkBg: { value: darkBg ? 1.0 : 0.0 },
      },
    });
    celMatRef.current = celMat;

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });

    const root = new THREE.Group();
    scene.add(root);

    // 1. Corpo Anime Sem Emenda (Pose V Aberta + Olhos Côncavos + 5 Dedos + 5 Dedos dos Pés)
    const bodyGeo = buildSoraGeo(sora.body);
    bodyGeoRef.current = bodyGeo;
    const bodyMesh = new THREE.Mesh(bodyGeo, celMat);
    root.add(bodyMesh);

    const bodyWire = new THREE.Mesh(bodyGeo, wireMat);
    bodyWire.visible = showWireframe;
    bodyWireRef.current = bodyWire;
    root.add(bodyWire);

    // 2. Globos Oculares 3D Independentes dentro das Cavidades Côncavas
    const eyeLGeo = buildEyeballGeo(sora.eyeballL);
    const eyeLMat = new THREE.ShaderMaterial({
      vertexShader: EYEBALL_VERTEX_SHADER,
      fragmentShader: EYEBALL_FRAGMENT_SHADER,
      uniforms: { uSide: { value: -1.0 } },
    });
    const eyeLMesh = new THREE.Mesh(eyeLGeo, eyeLMat);
    eyeLMesh.position.set(...sora.eyeballL.center);
    eyeLMeshRef.current = eyeLMesh;
    root.add(eyeLMesh);

    const eyeRGeo = buildEyeballGeo(sora.eyeballR);
    const eyeRMat = new THREE.ShaderMaterial({
      vertexShader: EYEBALL_VERTEX_SHADER,
      fragmentShader: EYEBALL_FRAGMENT_SHADER,
      uniforms: { uSide: { value: 1.0 } },
    });
    const eyeRMesh = new THREE.Mesh(eyeRGeo, eyeRMat);
    eyeRMesh.position.set(...sora.eyeballR.center);
    eyeRMeshRef.current = eyeRMesh;
    root.add(eyeRMesh);

    // 3. Cílios e Sobrancelhas 3D Anime
    const lashesGeo = buildSoraGeo(sora.lashesAndBrows);
    lashesGeoRef.current = lashesGeo;
    const lashesMesh = new THREE.Mesh(lashesGeo, celMat);
    root.add(lashesMesh);

    // 4. Cabelo Curto Bob Anime (Alternável)
    const hairGeo = buildSoraGeo(sora.shortHair);
    const hairMesh = new THREE.Mesh(hairGeo, celMat);
    hairMesh.visible = showHair;
    hairMeshRef.current = hairMesh;
    root.add(hairMesh);

    const hairWire = new THREE.Mesh(hairGeo, wireMat);
    hairWire.visible = showHair && showWireframe;
    hairWireRef.current = hairWire;
    root.add(hairWire);

    // 5. Figurino Casual Simples (Camiseta Preta + Moletom Tornozelo + Chinelo)
    const clothesGroup = new THREE.Group();
    clothesGroup.visible = showClothes;
    clothesGroupRef.current = clothesGroup;
    root.add(clothesGroup);

    const clothesWireGroup = new THREE.Group();
    clothesWireGroup.visible = showClothes && showWireframe;
    clothesWireGroupRef.current = clothesWireGroup;
    root.add(clothesWireGroup);

    const teeGeo = buildSoraGeo(sora.blackTee);
    teeGeoRef.current = teeGeo;
    const pantsGeo = buildSoraGeo(sora.sweatpants);
    const flipGeo = buildSoraGeo(sora.flipFlops);

    clothesGroup.add(new THREE.Mesh(teeGeo, celMat));
    clothesGroup.add(new THREE.Mesh(pantsGeo, celMat));
    clothesGroup.add(new THREE.Mesh(flipGeo, celMat));

    clothesWireGroup.add(new THREE.Mesh(teeGeo, wireMat));
    clothesWireGroup.add(new THREE.Mesh(pantsGeo, wireMat));
    clothesWireGroup.add(new THREE.Mesh(flipGeo, wireMat));

    // Sombra suave de contato no chão
    const shadowGeo = new THREE.PlaneGeometry(360, 360);
    const shadowMat = new THREE.ShaderMaterial({
      vertexShader: SHADOW_DISK_VERTEX,
      fragmentShader: SHADOW_DISK_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: { uDarkBg: { value: darkBg ? 1.0 : 0.0 } },
    });
    shadowMatRef.current = shadowMat;
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI * 0.5;
    shadowPlane.position.set(0, SORA_LANDMARKS.floorY - 7.5, 16);
    root.add(shadowPlane);

    // Controles de ponteiro (arrastar p/ girar 360°, shift/direito p/ pan, scroll p/ zoom)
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
        setAngleId('custom');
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
      o.targetDist = Math.max(210, Math.min(3400, o.targetDist * (1 + e.deltaY * 0.0011)));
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

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const o = orbitRef.current;
      if (o.autoRotate && !dragging) {
        o.targetYaw += dt * 0.55;
        o.dirty = true;
      }

      const ease = 1 - Math.exp(-dt * 12);
      const diff =
        Math.abs(o.targetYaw - o.yaw) +
        Math.abs(o.targetPitch - o.pitch) +
        Math.abs(o.targetDist - o.dist) * 0.002 +
        Math.abs(o.targetTx - o.tx) * 0.002 +
        Math.abs(o.targetTy - o.ty) * 0.002 +
        Math.abs(o.targetTz - o.tz) * 0.002;

      if (diff > 0.0004 || o.dirty) {
        o.yaw += (o.targetYaw - o.yaw) * ease;
        o.pitch += (o.targetPitch - o.pitch) * ease;
        o.dist += (o.targetDist - o.dist) * ease;
        o.tx += (o.targetTx - o.tx) * ease;
        o.ty += (o.targetTy - o.ty) * ease;
        o.tz += (o.targetTz - o.tz) * ease;

        const cp = Math.cos(o.pitch);
        const sp = Math.sin(o.pitch);
        const sy = Math.sin(o.yaw);
        const cy = Math.cos(o.yaw);

        camera.position.set(
          o.tx + o.dist * cp * sy,
          o.ty + o.dist * sp,
          o.tz + o.dist * cp * cy
        );
        camera.lookAt(o.tx, o.ty, o.tz);
        renderer.render(scene, camera);

        if (diff <= 0.0008 && !o.autoRotate) {
          o.dirty = false;
        }
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      domEl.removeEventListener('contextmenu', onContextMenu);
      bodyGeo.dispose();
      eyeLGeo.dispose();
      eyeRGeo.dispose();
      lashesGeo.dispose();
      hairGeo.dispose();
      teeGeo.dispose();
      pantsGeo.dispose();
      flipGeo.dispose();
      shadowGeo.dispose();
      celMat.dispose();
      eyeLMat.dispose();
      eyeRMat.dispose();
      shadowMat.dispose();
      wireMat.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sora]);

  // Atualiza tema claro/escuro
  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(darkBg ? '#0b1220' : '#f4f0e8');
    }
    if (celMatRef.current) {
      celMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.uniforms.uDarkBg.value = darkBg ? 1.0 : 0.0;
    }
    orbitRef.current.dirty = true;
  }, [darkBg]);

  // Atualiza visibilidade de camadas (Cabelo, Roupa/Manequim, Malha 3D)
  useEffect(() => {
    if (hairMeshRef.current) hairMeshRef.current.visible = showHair;
    if (hairWireRef.current) hairWireRef.current.visible = showHair && showWireframe;
    if (clothesGroupRef.current) clothesGroupRef.current.visible = showClothes;
    if (clothesWireGroupRef.current) clothesWireGroupRef.current.visible = showClothes && showWireframe;
    if (bodyWireRef.current) bodyWireRef.current.visible = showWireframe;
    orbitRef.current.dirty = true;
  }, [showHair, showClothes, showWireframe]);

  // Atualiza auto-rotate
  useEffect(() => {
    orbitRef.current.autoRotate = autoRotate;
    orbitRef.current.dirty = true;
  }, [autoRotate]);

  // Atualiza Rig Vivo (Abaixar Braços da Pose V + Dedos + Piscar + Abrir Boca + Sorriso + Olhar!)
  useEffect(() => {
    applySoraRigDeformation(sora.body, rig, true, true);
    applySoraRigDeformation(sora.lashesAndBrows, rig, true, false);
    applySoraRigDeformation(sora.blackTee, rig, false, true);

    const markGeo = (g: THREE.BufferGeometry | null) => {
      if (!g) return;
      const p = g.getAttribute('position') as THREE.BufferAttribute | undefined;
      const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
      if (p) p.needsUpdate = true;
      if (n) n.needsUpdate = true;
    };
    markGeo(bodyGeoRef.current);
    markGeo(lashesGeoRef.current);
    markGeo(teeGeoRef.current);

    if (eyeLMeshRef.current) eyeLMeshRef.current.rotation.y = rig.eyeGazeX * 0.28;
    if (eyeRMeshRef.current) eyeRMeshRef.current.rotation.y = rig.eyeGazeX * 0.28;
    orbitRef.current.dirty = true;
  }, [sora, rig]);

  const handleSelectAngle = (id: SoraAngleId) => {
    setAngleId(id);
    setAutoRotate(false);
    const p = ANGLE_PRESETS[id];
    orbitRef.current.targetYaw = p.yaw;
    orbitRef.current.targetPitch = p.pitch;
    orbitRef.current.dirty = true;
  };

  const handleSelectFocus = (id: SoraFocusId) => {
    setFocusId(id);
    const b = FOCUS_BOXES[id];
    orbitRef.current.targetTx = b.tx;
    orbitRef.current.targetTy = b.ty;
    orbitRef.current.targetTz = b.tz;
    orbitRef.current.targetDist = b.dist;
    if (id === 'face' || id === 'hands') {
      setAngleId('front');
      orbitRef.current.targetYaw = id === 'hands' ? 0.14 : 0.08;
      orbitRef.current.targetPitch = 0.03;
    } else if (id === 'feet') {
      setAngleId('threeQuarter');
      orbitRef.current.targetYaw = 0.36;
      orbitRef.current.targetPitch = 0.24;
    }
    orbitRef.current.dirty = true;
  };

  const handleReset = () => {
    setFocusId('full');
    setAngleId('threeQuarter');
    setAutoRotate(false);
    setRig(DEFAULT_RIG);
    const b = FOCUS_BOXES.full;
    const a = ANGLE_PRESETS.threeQuarter;
    orbitRef.current.targetTx = b.tx;
    orbitRef.current.targetTy = b.ty;
    orbitRef.current.targetTz = b.tz;
    orbitRef.current.targetDist = b.dist;
    orbitRef.current.targetYaw = a.yaw;
    orbitRef.current.targetPitch = a.pitch;
    orbitRef.current.dirty = true;
  };

  const handleZoom = (factor: number) => {
    orbitRef.current.targetDist = Math.max(210, Math.min(3400, orbitRef.current.targetDist * factor));
    orbitRef.current.dirty = true;
  };

  const handleExportPng = () => {
    const el = canvasElRef.current;
    if (!el) return;
    const a = document.createElement('a');
    a.href = el.toDataURL('image/png');
    a.download = `sora_v1_anime_${focusId}.png`;
    a.click();
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col select-none transition-colors ${
        darkBg ? 'bg-[#0b1220] text-slate-100' : 'bg-[#f4f0e8] text-slate-900'
      }`}
    >
      {/* Top Bar */}
      <header className="fixed top-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div
          className={`pointer-events-auto flex items-center gap-1.5 rounded-xl border p-1 shadow-sm overflow-x-auto max-w-full ${
            darkBg
              ? 'bg-[#0f1928]/95 border-slate-700/70 text-slate-100'
              : 'bg-white/95 border-slate-900/10 text-slate-900'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-600 text-white whitespace-nowrap">
            <Sparkles className="w-3.5 h-3.5" />
            Sora v1 Anime
          </span>
          <button
            type="button"
            onClick={() => setShowPrompt((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              showPrompt
                ? 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300'
                : darkBg
                  ? 'text-indigo-300 hover:bg-white/10'
                  : 'text-indigo-700 hover:bg-indigo-500/10'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Prompt Salvo
          </button>
          <span
            className={`hidden xl:inline px-2 text-[11px] font-mono tabular-nums whitespace-nowrap ${
              darkBg ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {`${totalTriangles.toLocaleString()} polígonos 3D · Sem Emenda`}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {onSwitchToBasketball && (
            <button
              type="button"
              onClick={onSwitchToBasketball}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
                darkBg
                  ? 'bg-[#0f1928] border-slate-700/70 text-[#e6b33d] hover:bg-slate-800'
                  : 'bg-white border-slate-900/10 text-[#1c2b4a] hover:bg-slate-100'
              }`}
            >
              Basquete 3D
            </button>
          )}
          <button
            type="button"
            onClick={onSwitchToMaya}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-amber-300 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-amber-700 hover:bg-amber-50'
            }`}
          >
            Maya v1 Procedural
          </button>
          <button
            type="button"
            onClick={onSwitchToIndigo360}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-sky-300 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-sky-700 hover:bg-sky-50'
            }`}
          >
            Índigo 360°
          </button>
          <button
            type="button"
            onClick={onCloseToStudio}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-sm cursor-pointer transition-colors whitespace-nowrap ${
              darkBg
                ? 'bg-[#0f1928] border-slate-700/70 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-900/10 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            Estúdio Base
          </button>
        </div>
      </header>

      {/* Main Three.js WebGL 3D 360° Viewport */}
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Saved Prompt Modal */}
      {showPrompt && (
        <div
          className={`fixed top-16 left-4 z-30 w-[min(440px,calc(100vw-32px))] rounded-2xl border shadow-xl p-3.5 ${
            darkBg
              ? 'bg-[#0f1928]/95 border-slate-700/80 text-slate-100'
              : 'bg-white/95 border-slate-900/12 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-900/10 dark:border-white/10">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              Prompt Salvo — Sora v1 Anime
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(SORA_PROMPT_TEXT).catch(() => {});
                  setCopiedPrompt(true);
                  window.setTimeout(() => setCopiedPrompt(false), 1800);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  copiedPrompt
                    ? 'bg-emerald-600 text-white'
                    : darkBg
                      ? 'bg-white/10 text-slate-200'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedPrompt ? 'Copiado' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => setShowPrompt(false)}
                className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                aria-label="Fechar prompt"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <pre
            className={`text-[11px] leading-relaxed whitespace-pre-wrap font-sans max-h-[55vh] overflow-y-auto pr-1 ${
              darkBg ? 'text-slate-300' : 'text-slate-700'
            }`}
          >
            {SORA_PROMPT_TEXT}
          </pre>
        </div>
      )}

      {/* Bottom Dock */}
      <footer className="pointer-events-none fixed bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-2">
        {/* Live Rig Controls Popover Strip */}
        {showRigPanel && (
          <div
            className={`pointer-events-auto w-[min(780px,calc(100vw-24px))] rounded-2xl border px-3.5 py-2.5 shadow-lg ${
              darkBg
                ? 'bg-[#0f1928]/95 border-slate-700/70 text-slate-100'
                : 'bg-white/95 border-slate-900/10 text-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Rig Vivo — Pose V & Facial (Olhos Côncavos + Boca 3D)
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRig(DEFAULT_RIG)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    darkBg ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Pose V
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, armLower: r.armLower > 0.5 ? 0 : 0.85 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.armLower > 0.5
                      ? 'bg-indigo-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Testar Abaixar Braços
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, smile: 0.9, blink: 0, mouthOpen: 0.15 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    darkBg ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Sorriso
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, blink: r.blink > 0.5 ? 0 : 1 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.blink > 0.5
                      ? 'bg-indigo-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Piscar
                </button>
                <button
                  type="button"
                  onClick={() => setRig((r) => ({ ...r, mouthOpen: r.mouthOpen > 0.5 ? 0 : 0.85 }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    rig.mouthOpen > 0.5
                      ? 'bg-indigo-600 text-white'
                      : darkBg
                        ? 'bg-white/10 hover:bg-white/15'
                        : 'bg-slate-100 hover:bg-slate-200'
                  }`}
                >
                  Abrir Boca
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-x-3 gap-y-1.5 text-[11px]">
              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Braços V→A</span>
                  <span className="font-mono">{Math.round(rig.armLower * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.armLower}
                  onChange={(e) => setRig((r) => ({ ...r, armLower: Number(e.target.value) }))}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Dedos</span>
                  <span className="font-mono">{Math.round(rig.fingerCurl * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.fingerCurl}
                  onChange={(e) => setRig((r) => ({ ...r, fingerCurl: Number(e.target.value) }))}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Piscar</span>
                  <span className="font-mono">{Math.round(rig.blink * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.blink}
                  onChange={(e) => setRig((r) => ({ ...r, blink: Number(e.target.value) }))}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Abrir Boca</span>
                  <span className="font-mono">{Math.round(rig.mouthOpen * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.mouthOpen}
                  onChange={(e) => setRig((r) => ({ ...r, mouthOpen: Number(e.target.value) }))}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Sorriso</span>
                  <span className="font-mono">{Math.round(rig.smile * 100)}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={rig.smile}
                  onChange={(e) => setRig((r) => ({ ...r, smile: Number(e.target.value) }))}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <span className="flex justify-between font-medium opacity-80">
                  <span>Olhar</span>
                  <span className="font-mono">{rig.eyeGazeX.toFixed(1)}</span>
                </span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={rig.eyeGazeX}
                  onChange={(e) => setRig((r) => ({ ...r, eyeGazeX: Number(e.target.value) }))}
                  className="accent-indigo-600 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {/* Main Compact Controls Bar */}
        <div
          className={`pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-2xl border px-3 py-2 shadow-lg max-w-full ${
            darkBg
              ? 'bg-[#0f1928]/95 border-slate-700/70 text-slate-100'
              : 'bg-white/95 border-slate-900/10 text-slate-900'
          }`}
        >
          {(Object.keys(ANGLE_PRESETS) as SoraAngleId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectAngle(id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                angleId === id && !autoRotate
                  ? 'bg-indigo-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
            >
              {ANGLE_PRESETS[id].label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              autoRotate
                ? 'bg-sky-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            Girar 360°
          </button>

          <span className="mx-1 h-4 w-px bg-slate-400/30" />

          {(Object.keys(FOCUS_BOXES) as SoraFocusId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectFocus(id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                focusId === id
                  ? 'bg-sky-600 text-white'
                  : darkBg
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-700 hover:bg-slate-900/8'
              }`}
            >
              {FOCUS_BOXES[id].label}
            </button>
          ))}

          <span className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            onClick={() => setShowHair((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              showHair
                ? 'bg-amber-700 text-white'
                : darkBg
                  ? 'text-slate-400 hover:bg-white/10'
                  : 'text-slate-500 hover:bg-slate-900/8'
            }`}
          >
            {showHair ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Cabelo
          </button>

          <button
            type="button"
            onClick={() => setShowClothes((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              showClothes
                ? 'bg-emerald-600 text-white'
                : darkBg
                  ? 'text-slate-400 hover:bg-white/10'
                  : 'text-slate-500 hover:bg-slate-900/8'
            }`}
          >
            {showClothes ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Roupa
          </button>

          <button
            type="button"
            onClick={() => setShowWireframe((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              showWireframe
                ? 'bg-cyan-600 text-white'
                : darkBg
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-slate-700 hover:bg-slate-900/8'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            Malha 3D
          </button>

          <button
            type="button"
            onClick={() => setShowRigPanel((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              showRigPanel
                ? 'bg-indigo-600 text-white'
                : darkBg
                  ? 'text-indigo-300 hover:bg-white/10'
                  : 'text-indigo-700 hover:bg-indigo-500/10'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Rig
          </button>

          <span className="mx-1 h-4 w-px bg-slate-400/30" />

          <button
            type="button"
            onClick={() => handleZoom(0.84)}
            title="Aproximar"
            className={`p-1.5 rounded-lg cursor-pointer ${
              darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
            }`}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(1.18)}
            title="Afastar"
            className={`p-1.5 rounded-lg cursor-pointer ${
              darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
            }`}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleDarkBg}
            title="Alternar tema"
            className={`p-1.5 rounded-lg cursor-pointer ${
              darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
            }`}
          >
            {darkBg ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="Resetar câmera e rig"
            className={`p-1.5 rounded-lg cursor-pointer ${
              darkBg ? 'hover:bg-white/10' : 'hover:bg-slate-900/8'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            title="Exportar PNG"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
              darkBg ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-900/8 hover:bg-slate-900/14'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            PNG
          </button>
          <span className="hidden md:inline-flex items-center gap-1 px-1.5 text-[11px] opacity-60">
            <Orbit className="w-3 h-3" />
            360°
          </span>
        </div>
      </footer>
    </div>
  );
};

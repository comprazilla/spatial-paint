/**
 * face2DTopologyOverlayV2.ts
 *
 * Step-1 2D Anatomical Face Topology Engine ("gera a malha 2D em cima do rosto único").
 *
 * Shows the exact topological reasoning BEFORE any 3D extrusion:
 *  - ZERO uniform cylinder/grid lines or onion spheres.
 *  - Built from concentric muscle & bone edge-loops anchored to the single front-facing portrait:
 *      1. Sagittal Midline Seam (`X = 0`, `sym: true`) locked at `u = 0.500`.
 *      2. Orbicularis Oculi concentric rings (palpebral fissure -> tarsal fold -> superciliary brow & tear trough).
 *      3. Nasal bridge dorsum, sidewall quads, and alar wing loops.
 *      4. Orbicularis Oris concentric rings (stomion -> vermilion border -> philtrum/perioral barrel -> nasolabial fold).
 *      5. Zygomatic-Mandibular cheek & jaw strap loops flowing from temple to chin menton.
 *      6. Ear pinna (helix, antihelix, tragus, lobule) stitched manifoldly to the temporal border.
 *      7. Cervical neck columns (sternocleidomastoid & tracheal midline).
 *  - Explicitly distinguishes:
 *      - QUADS (4 vertices): Cranium, forehead, nasal bridge, lip rings, jaw strap, neck columns.
 *      - TRIANGLES (3 vertices, intentionally preserved per `01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md`):
 *        High-curvature mid-face transition zones (nasojugal tear-trough star transition, alar-cheek crease,
 *        zygomatic-buccal diagonal turn, and ear tragus/antihelix pockets) where diagonal edge flow prevents pinching.
 */

export type TopoZoneId2D =
  | 'forehead_cranium'
  | 'eye_orbital_loop'
  | 'nose_bridge_ala'
  | 'midface_tri_transition'
  | 'mouth_orbicularis_loop'
  | 'cheek_zygoma_jaw'
  | 'ear_pinna'
  | 'neck_column';

export interface TopoVertex2D {
  id: number;
  key: string;
  /** Normalized horizontal coordinate [0..1] on the single portrait (`0.500` = X=0 sagittal midline) */
  u: number;
  /** Normalized vertical coordinate [0..1] on the single portrait (`0` = top, `1` = bottom) */
  v: number;
  /** True if locked on the X=0 symmetry seam (`u === 0.500`) */
  sym: boolean;
  /** Mirror counterpart vertex ID (self if `sym === true`) */
  mirrorId: number;
  zone: TopoZoneId2D;
  label: string;
}

export interface TopoFace2D {
  id: number;
  /** 3 indices (Intentional Mid-Face Triangle) or 4 indices (Structured Quad) in CCW winding */
  verts: number[];
  zone: TopoZoneId2D;
  isQuad: boolean;
  anatomicalReason: string;
}

export interface TopoLoopGuide2D {
  id: string;
  name: string;
  color: string;
  description: string;
  /** Sequence of vertex IDs forming a continuous anatomical loop or flow line */
  polylines: number[][];
}

export interface Face2DTopologyGraph {
  verts: TopoVertex2D[];
  faces: TopoFace2D[];
  loops: TopoLoopGuide2D[];
  stats: {
    totalVerts: number;
    symVerts: number;
    totalFaces: number;
    quadCount: number;
    triCount: number;
    starPolesCount: number;
    nonManifoldEdges: number;
  };
}

export const TOPO_ZONE_META: Record<
  TopoZoneId2D,
  {
    label: string;
    fillRgba: string;
    strokeColor: string;
    ruleNote: string;
  }
> = {
  forehead_cranium: {
    label: 'Fronte & Crânio (Quads)',
    fillRgba: 'rgba(56, 189, 248, 0.18)',
    strokeColor: '#38bdf8',
    ruleNote: 'Quads regulares acompanhando a curvatura frontal e arco superciliar.',
  },
  eye_orbital_loop: {
    label: 'Anéis Orbitais (Orbicularis Oculi)',
    fillRgba: 'rgba(16, 185, 129, 0.24)',
    strokeColor: '#10b981',
    ruleNote: '3 loops concêntricos radiais ao redor da fenda palpebral para piscar/deformar sem artefatos.',
  },
  nose_bridge_ala: {
    label: 'Dorso & Asa Nasal',
    fillRgba: 'rgba(250, 204, 21, 0.22)',
    strokeColor: '#facc15',
    ruleNote: 'Faixa sagital de Quads no dorso + encaixe lateral da narina e columela.',
  },
  midface_tri_transition: {
    label: 'Terço Médio Facial (Triângulos Intencionais)',
    fillRgba: 'rgba(244, 63, 94, 0.28)',
    strokeColor: '#fb7185',
    ruleNote:
      'Regra 01_MESH: Triângulos preservados na transição lacrimal, asa nasal e giro zigomático para evitar pinching.',
  },
  mouth_orbicularis_loop: {
    label: 'Anéis Orais & Nasolabial (Orbicularis Oris)',
    fillRgba: 'rgba(168, 85, 247, 0.24)',
    strokeColor: '#c084fc',
    ruleNote: 'Loops concêntricos do estômio -> arco do cupido -> filtro -> sulco nasolabial até o mento.',
  },
  cheek_zygoma_jaw: {
    label: 'Maçã do Rosto & Cinta Mandibular (Quads)',
    fillRgba: 'rgba(59, 130, 246, 0.18)',
    strokeColor: '#60a5fa',
    ruleNote: 'Fluxo de Quads contínuos da têmpora ao gônio e ponta do queixo (menton).',
  },
  ear_pinna: {
    label: 'Pavilhão Auricular Costurado',
    fillRgba: 'rgba(251, 146, 60, 0.22)',
    strokeColor: '#fb923c',
    ruleNote: 'Orelha costurada na borda temporal (zero geometria solta, nonManifoldEdges = 0).',
  },
  neck_column: {
    label: 'Colunas Cervicais / Pescoço (Quads)',
    fillRgba: 'rgba(148, 163, 184, 0.18)',
    strokeColor: '#94a3b8',
    ruleNote: 'Colunas verticais em Quads acompanhando o esternocleidomastóideo e traqueia.',
  },
};

export interface HalfNodeSpec {
  key: string;
  /** Offset from sagittal centerline `u = 0.500` (`0` = locked on X=0 midline) */
  dx: number;
  /** Vertical normalized coordinate [0..1] on the single portrait */
  v: number;
  zone: TopoZoneId2D;
  label: string;
}

/**
 * Half-face landmark table carefully calibrated to `/src/assets/images/single_anime_face_front_2k_1796244948606.jpg`.
 * Every node with `dx === 0` sits on `X = 0` (`u = 0.500`, `sym: true`).
 * Every node with `dx > 0` generates a right-side vertex (`0.500 + dx`) and an exact mirrored left-side vertex (`0.500 - dx`).
 */
export const HALF_NODES: HalfNodeSpec[] = [
  // ============================================================================
  // 1. SAGITTAL MIDLINE SEAM (`X = 0`, `dx = 0`, `sym: true`)
  // ============================================================================
  { key: 'M_trichion', dx: 0.0, v: 0.198, zone: 'forehead_cranium', label: 'Trichion (Topo da Testa X=0)' },
  { key: 'M_forehead_hi', dx: 0.0, v: 0.258, zone: 'forehead_cranium', label: 'Eminência Frontal Superior (X=0)' },
  { key: 'M_forehead_lo', dx: 0.0, v: 0.318, zone: 'forehead_cranium', label: 'Arco Frontal Inferior (X=0)' },
  { key: 'M_glabella', dx: 0.0, v: 0.372, zone: 'forehead_cranium', label: 'Glabela (Entre Sobrancelhas X=0)' },
  { key: 'M_nasion', dx: 0.0, v: 0.424, zone: 'nose_bridge_ala', label: 'Násio / Raiz Nasal (X=0)' },
  { key: 'M_rhinion', dx: 0.0, v: 0.482, zone: 'nose_bridge_ala', label: 'Dorso Nasal Médio (X=0)' },
  { key: 'M_supratip', dx: 0.0, v: 0.526, zone: 'nose_bridge_ala', label: 'Supratip Nasal (X=0)' },
  { key: 'M_pronasale', dx: 0.0, v: 0.556, zone: 'nose_bridge_ala', label: 'Ponta do Nariz / Pronasale (X=0)' },
  { key: 'M_subnasale', dx: 0.0, v: 0.580, zone: 'nose_bridge_ala', label: 'Subnasal / Base da Columela (X=0)' },
  { key: 'M_philtrum', dx: 0.0, v: 0.600, zone: 'mouth_orbicularis_loop', label: 'Centro do Filtro Labial (X=0)' },
  { key: 'M_cupid_dip', dx: 0.0, v: 0.618, zone: 'mouth_orbicularis_loop', label: 'Vale do Arco do Cupido (X=0)' },
  { key: 'M_stomion', dx: 0.0, v: 0.642, zone: 'mouth_orbicularis_loop', label: 'Estômio / Fenda Oral (X=0)' },
  { key: 'M_lower_vermilion', dx: 0.0, v: 0.672, zone: 'mouth_orbicularis_loop', label: 'Borda do Lábio Inferior (X=0)' },
  { key: 'M_mentolabial', dx: 0.0, v: 0.692, zone: 'mouth_orbicularis_loop', label: 'Sulco Mentolabial (X=0)' },
  { key: 'M_pogonion', dx: 0.0, v: 0.725, zone: 'cheek_zygoma_jaw', label: 'Pogônio / Projeção do Queixo (X=0)' },
  { key: 'M_menton', dx: 0.0, v: 0.755, zone: 'cheek_zygoma_jaw', label: 'Mento / Base Inferior do Queixo (X=0)' },
  { key: 'M_neck_hi', dx: 0.0, v: 0.795, zone: 'neck_column', label: 'Pescoço Submentoniano (X=0)' },
  { key: 'M_neck_mid', dx: 0.0, v: 0.850, zone: 'neck_column', label: 'Coluna Cervical Média (X=0)' },
  { key: 'M_neck_lo', dx: 0.0, v: 0.908, zone: 'neck_column', label: 'Fúrcula Esternal / Base do Pescoço (X=0)' },

  // ============================================================================
  // 2. FOREHEAD & TEMPLE DOME COLUMNS (Structured Quads)
  // ============================================================================
  { key: 'FH_c1_r0', dx: 0.062, v: 0.205, zone: 'forehead_cranium', label: 'Linha Capilar Medial' },
  { key: 'FH_c2_r0', dx: 0.125, v: 0.228, zone: 'forehead_cranium', label: 'Linha Capilar Média' },
  { key: 'FH_c3_r0', dx: 0.176, v: 0.278, zone: 'forehead_cranium', label: 'Crista Temporal Superior' },

  { key: 'FH_c1_r1', dx: 0.060, v: 0.262, zone: 'forehead_cranium', label: 'Fronte Superior Medial' },
  { key: 'FH_c2_r1', dx: 0.124, v: 0.280, zone: 'forehead_cranium', label: 'Bossa Frontal Lateral' },
  { key: 'FH_c3_r1', dx: 0.184, v: 0.324, zone: 'forehead_cranium', label: 'Fossa Temporal Média' },

  { key: 'FH_c1_r2', dx: 0.056, v: 0.318, zone: 'forehead_cranium', label: 'Fronte Inferior Medial' },
  { key: 'FH_c2_r2', dx: 0.124, v: 0.326, zone: 'forehead_cranium', label: 'Arco Frontal Sobre-Sobrancelha' },
  { key: 'FH_c3_r2', dx: 0.188, v: 0.356, zone: 'forehead_cranium', label: 'Têmpora Pré-Orbital' },

  // ============================================================================
  // 3. ORBICULARIS OCULI — 3 CONCENTRIC EYE LOOPS
  // ============================================================================
  // Outer Ring (Ring 2: Superciliary Brow Ridge & Infraorbital Rim)
  { key: 'BROW_1', dx: 0.044, v: 0.376, zone: 'eye_orbital_loop', label: 'Cabeça da Sobrancelha' },
  { key: 'BROW_2', dx: 0.084, v: 0.363, zone: 'eye_orbital_loop', label: 'Corpo Medial da Sobrancelha' },
  { key: 'BROW_3', dx: 0.126, v: 0.358, zone: 'eye_orbital_loop', label: 'Ápice do Arco da Sobrancelha' },
  { key: 'BROW_4', dx: 0.172, v: 0.374, zone: 'eye_orbital_loop', label: 'Cauda da Sobrancelha' },
  { key: 'ORB_outer', dx: 0.196, v: 0.430, zone: 'eye_orbital_loop', label: 'Pilar Orbital Lateral (Zigomático-Frontal)' },
  { key: 'INFRA_3', dx: 0.160, v: 0.494, zone: 'eye_orbital_loop', label: 'Borda Infraorbital Lateral' },
  { key: 'INFRA_2', dx: 0.114, v: 0.503, zone: 'eye_orbital_loop', label: 'Sulco Infraorbital Médio' },
  { key: 'INFRA_1', dx: 0.068, v: 0.486, zone: 'midface_tri_transition', label: 'Polo Estrela Nasojugal (5 Arestas)' },

  // Middle Ring (Ring 1: Tarsal Crease & Lower Palpebral Bag)
  { key: 'TARSAL_in', dx: 0.042, v: 0.440, zone: 'eye_orbital_loop', label: 'Comissura Lacrimal Externa' },
  { key: 'TARSAL_u1', dx: 0.082, v: 0.394, zone: 'eye_orbital_loop', label: 'Dobra Tarsal Superior Medial' },
  { key: 'TARSAL_u2', dx: 0.118, v: 0.390, zone: 'eye_orbital_loop', label: 'Dobra Tarsal Superior Central' },
  { key: 'TARSAL_u3', dx: 0.156, v: 0.402, zone: 'eye_orbital_loop', label: 'Dobra Tarsal Superior Lateral' },
  { key: 'TARSAL_out', dx: 0.184, v: 0.432, zone: 'eye_orbital_loop', label: 'Canto Orbital Externo' },
  { key: 'TARSAL_l3', dx: 0.152, v: 0.472, zone: 'eye_orbital_loop', label: 'Pálpebra Inferior Lateral' },
  { key: 'TARSAL_l2', dx: 0.114, v: 0.478, zone: 'eye_orbital_loop', label: 'Pálpebra Inferior Central (Aegyo-Sal)' },
  { key: 'TARSAL_l1', dx: 0.076, v: 0.468, zone: 'eye_orbital_loop', label: 'Pálpebra Inferior Medial' },

  // Inner Ring (Ring 0: Palpebral Fissure / Eyelid Margin)
  { key: 'EYE_in', dx: 0.055, v: 0.445, zone: 'eye_orbital_loop', label: 'Carúncula Lacrimal (Canto Interno)' },
  { key: 'EYE_u1', dx: 0.086, v: 0.410, zone: 'eye_orbital_loop', label: 'Cílio Superior Medial' },
  { key: 'EYE_u2', dx: 0.118, v: 0.406, zone: 'eye_orbital_loop', label: 'Ápice da Pálpebra Superior' },
  { key: 'EYE_u3', dx: 0.148, v: 0.415, zone: 'eye_orbital_loop', label: 'Cílio Superior Lateral' },
  { key: 'EYE_out', dx: 0.171, v: 0.433, zone: 'eye_orbital_loop', label: 'Canto Externo do Olho' },
  { key: 'EYE_l3', dx: 0.146, v: 0.456, zone: 'eye_orbital_loop', label: 'Borda Palpebral Inferior Lateral' },
  { key: 'EYE_l2', dx: 0.114, v: 0.462, zone: 'eye_orbital_loop', label: 'Borda Palpebral Inferior Central' },
  { key: 'EYE_l1', dx: 0.082, v: 0.456, zone: 'eye_orbital_loop', label: 'Borda Palpebral Inferior Medial' },

  // Optional Iris / Cornea Pupil Reference Ring inside Fissure
  { key: 'PUPIL_c', dx: 0.114, v: 0.433, zone: 'eye_orbital_loop', label: 'Centro da Pupila / Íris' },

  // ============================================================================
  // 4. NASAL BRIDGE, SIDEWALL & ALAR WING
  // ============================================================================
  { key: 'NOSE_d1', dx: 0.018, v: 0.428, zone: 'nose_bridge_ala', label: 'Crista Lateral do Násio' },
  { key: 'NOSE_d2', dx: 0.019, v: 0.482, zone: 'nose_bridge_ala', label: 'Crista Lateral do Dorso Nasal' },
  { key: 'NOSE_d3', dx: 0.022, v: 0.526, zone: 'nose_bridge_ala', label: 'Crista Lateral Supratip' },
  { key: 'NOSE_tip_lat', dx: 0.022, v: 0.556, zone: 'nose_bridge_ala', label: 'Domo Lateral da Ponta Nasal' },
  { key: 'NOSE_wall_hi', dx: 0.038, v: 0.486, zone: 'nose_bridge_ala', label: 'Parede Nasal Lateral Superior' },
  { key: 'NOSE_ala_top', dx: 0.044, v: 0.528, zone: 'nose_bridge_ala', label: 'Sulco Alar Superior' },
  { key: 'NOSE_ala_out', dx: 0.046, v: 0.558, zone: 'nose_bridge_ala', label: 'Asa do Nariz (Ala Nasi)' },
  { key: 'NOSE_sill', dx: 0.026, v: 0.578, zone: 'nose_bridge_ala', label: 'Assoalho da Narina' },

  // ============================================================================
  // 5. ORBICULARIS ORIS — 3 CONCENTRIC MOUTH & NASOLABIAL LOOPS
  // ============================================================================
  // Ring 0: Stomion (Inner Lip Contact Line)
  { key: 'MOUTH_st1', dx: 0.024, v: 0.641, zone: 'mouth_orbicularis_loop', label: 'Fenda Oral Medial' },
  { key: 'MOUTH_st2', dx: 0.048, v: 0.642, zone: 'mouth_orbicularis_loop', label: 'Fenda Oral Lateral' },
  { key: 'MOUTH_corner', dx: 0.072, v: 0.643, zone: 'mouth_orbicularis_loop', label: 'Comissura Labial (Canto da Boca)' },

  // Ring 1: Vermilion Border (Cupid's Bow & Lower Lip Edge)
  { key: 'LIP_u1', dx: 0.023, v: 0.613, zone: 'mouth_orbicularis_loop', label: 'Pico do Arco do Cupido' },
  { key: 'LIP_u2', dx: 0.048, v: 0.625, zone: 'mouth_orbicularis_loop', label: 'Borda Superior Lateral do Lábio' },
  { key: 'LIP_l2', dx: 0.048, v: 0.664, zone: 'mouth_orbicularis_loop', label: 'Borda Inferior Lateral do Lábio' },
  { key: 'LIP_l1', dx: 0.024, v: 0.671, zone: 'mouth_orbicularis_loop', label: 'Borda Inferior Medial do Lábio' },

  // Ring 2: Perioral Barrel (Philtral Column to Mentolabial Crease)
  { key: 'PERI_u1', dx: 0.024, v: 0.598, zone: 'mouth_orbicularis_loop', label: 'Coluna do Filtro Labial' },
  { key: 'PERI_u2', dx: 0.060, v: 0.608, zone: 'mouth_orbicularis_loop', label: 'Anel Perioral Superior' },
  { key: 'PERI_out', dx: 0.094, v: 0.644, zone: 'mouth_orbicularis_loop', label: 'Modíolo (Nó Muscular da Comissura)' },
  { key: 'PERI_l2', dx: 0.062, v: 0.680, zone: 'mouth_orbicularis_loop', label: 'Anel Perioral Inferior' },
  { key: 'PERI_l1', dx: 0.028, v: 0.691, zone: 'mouth_orbicularis_loop', label: 'Sulco Mentolabial Lateral' },

  // Ring 3: Nasolabial Fold to Chin Pad Loop
  { key: 'NLF_1', dx: 0.082, v: 0.562, zone: 'midface_tri_transition', label: 'Sulco Nasolabial Alto (Sub-Malar)' },
  { key: 'NLF_2', dx: 0.108, v: 0.606, zone: 'mouth_orbicularis_loop', label: 'Sulco Nasolabial Médio' },
  { key: 'NLF_3', dx: 0.118, v: 0.654, zone: 'mouth_orbicularis_loop', label: 'Linha de Marionete / Bucal' },
  { key: 'CHIN_pad2', dx: 0.078, v: 0.704, zone: 'cheek_zygoma_jaw', label: 'Bossa Lateral do Queixo' },
  { key: 'CHIN_pad1', dx: 0.036, v: 0.722, zone: 'cheek_zygoma_jaw', label: 'Projeção Anterior Lateral do Queixo' },

  // ============================================================================
  // 6. ZYGOMATIC CHEEK & MANDIBULAR JAWLINE STRAP (Quads + Mid-Face Triangles)
  // ============================================================================
  { key: 'CHEEK_mid', dx: 0.132, v: 0.548, zone: 'midface_tri_transition', label: 'Plano Malar Central (Giro Diagonal)' },
  { key: 'CHEEK_hi', dx: 0.182, v: 0.516, zone: 'cheek_zygoma_jaw', label: 'eminência Zigomática (Maçã do Rosto)' },
  { key: 'CHEEK_lo', dx: 0.162, v: 0.588, zone: 'cheek_zygoma_jaw', label: 'Parede Bucal / Sub-Zigomática' },

  // Outer Cranial / Facial Contour Silhouette
  { key: 'SIL_temple', dx: 0.204, v: 0.398, zone: 'cheek_zygoma_jaw', label: 'Silhueta Temporal Pré-Auricular' },
  { key: 'SIL_zygoma', dx: 0.204, v: 0.478, zone: 'cheek_zygoma_jaw', label: 'Arco Zigomático Externo (Trago)' },
  { key: 'SIL_ramus', dx: 0.194, v: 0.546, zone: 'cheek_zygoma_jaw', label: 'Ramo da Mandíbula' },
  { key: 'SIL_gonion', dx: 0.178, v: 0.614, zone: 'cheek_zygoma_jaw', label: 'Gônio (Ângulo da Mandíbula)' },
  { key: 'SIL_jaw_mid', dx: 0.145, v: 0.676, zone: 'cheek_zygoma_jaw', label: 'Corpo da Mandíbula' },
  { key: 'SIL_jaw_chin', dx: 0.092, v: 0.728, zone: 'cheek_zygoma_jaw', label: 'Parassínfise Mandibular' },
  { key: 'SIL_menton_lat', dx: 0.042, v: 0.750, zone: 'cheek_zygoma_jaw', label: 'Borda Lateral do Mento' },

  // ============================================================================
  // 7. EAR PINNA (Stitched Directly to `SIL_temple`, `SIL_zygoma`, `SIL_ramus`)
  // ============================================================================
  { key: 'EAR_helix_top', dx: 0.238, v: 0.404, zone: 'ear_pinna', label: 'Ápice da Hélice Auricular' },
  { key: 'EAR_helix_mid', dx: 0.256, v: 0.456, zone: 'ear_pinna', label: 'Borda Externa da Hélice' },
  { key: 'EAR_helix_lo', dx: 0.244, v: 0.514, zone: 'ear_pinna', label: 'Cauda da Hélice' },
  { key: 'EAR_lobe', dx: 0.222, v: 0.562, zone: 'ear_pinna', label: 'Lóbulo da Orelha (Brinco)' },
  { key: 'EAR_concha_hi', dx: 0.226, v: 0.440, zone: 'ear_pinna', label: 'Anti-Hélice / Escafa' },
  { key: 'EAR_concha_lo', dx: 0.224, v: 0.498, zone: 'ear_pinna', label: 'Concha Auricular / Antitrago' },

  // ============================================================================
  // 8. CERVICAL NECK COLUMNS (Sternocleidomastoid Quads)
  // ============================================================================
  { key: 'NECK_c1_r1', dx: 0.044, v: 0.792, zone: 'neck_column', label: 'Coluna Cervical Medial Alta' },
  { key: 'NECK_c2_r1', dx: 0.092, v: 0.782, zone: 'neck_column', label: 'Borda Anterior do Esternocleidomastóideo' },
  { key: 'NECK_c3_r1', dx: 0.130, v: 0.768, zone: 'neck_column', label: 'Silhueta Lateral do Pescoço Superior' },

  { key: 'NECK_c1_r2', dx: 0.042, v: 0.848, zone: 'neck_column', label: 'Coluna Cervical Medial Média' },
  { key: 'NECK_c2_r2', dx: 0.088, v: 0.844, zone: 'neck_column', label: 'Ventre do Esternocleidomastóideo' },
  { key: 'NECK_c3_r2', dx: 0.132, v: 0.836, zone: 'neck_column', label: 'Silhueta Lateral do Pescoço Médio' },

  { key: 'NECK_c1_r3', dx: 0.038, v: 0.906, zone: 'neck_column', label: 'Inserção Esternal do Pescoço' },
  { key: 'NECK_c2_r3', dx: 0.088, v: 0.900, zone: 'neck_column', label: 'Inserção Clavicular Medial' },
  { key: 'NECK_c3_r3', dx: 0.146, v: 0.888, zone: 'neck_column', label: 'Base Trapézio-Clavicular' },
];

export interface HalfFaceDef {
  /** Keys from HALF_NODES in CCW order on the +X (right side of screen) half */
  keys: [string, string, string] | [string, string, string, string];
  zone: TopoZoneId2D;
  reason: string;
}

/**
 * Complete half-face polygon definitions (+X side, automatically mirrored to -X with reversed CCW winding).
 * Notice how:
 *  - Forehead, eye loops, nose bridge, mouth loops, jaw strap, and neck use clean 4-vertex QUADS.
 *  - The mid-face transition zone (`midface_tri_transition`) intentionally preserves 3-vertex TRIANGLES
 *    where the circular eye loops, circular mouth loops, and vertical nasal sidewall meet!
 */
export const HALF_FACE_POLYS: HalfFaceDef[] = [
  // --------------------------------------------------------------------------
  // A. FOREHEAD & CRANIUM (100% Structured Quads)
  // --------------------------------------------------------------------------
  {
    keys: ['M_trichion', 'FH_c1_r0', 'FH_c1_r1', 'M_forehead_hi'],
    zone: 'forehead_cranium',
    reason: 'Quad sagital superior da fronte (costura X=0 sem polos).',
  },
  {
    keys: ['FH_c1_r0', 'FH_c2_r0', 'FH_c2_r1', 'FH_c1_r1'],
    zone: 'forehead_cranium',
    reason: 'Quad medial da bossa frontal acompanhando a curvatura craniana.',
  },
  {
    keys: ['FH_c2_r0', 'FH_c3_r0', 'FH_c3_r1', 'FH_c2_r1'],
    zone: 'forehead_cranium',
    reason: 'Quad lateral da linha temporal superior.',
  },
  {
    keys: ['M_forehead_hi', 'FH_c1_r1', 'FH_c1_r2', 'M_forehead_lo'],
    zone: 'forehead_cranium',
    reason: 'Quad sagital médio da fronte.',
  },
  {
    keys: ['FH_c1_r1', 'FH_c2_r1', 'FH_c2_r2', 'FH_c1_r2'],
    zone: 'forehead_cranium',
    reason: 'Quad central da testa sobre o arco superciliar.',
  },
  {
    keys: ['FH_c2_r1', 'FH_c3_r1', 'FH_c3_r2', 'FH_c2_r2'],
    zone: 'forehead_cranium',
    reason: 'Quad da fossa temporal média.',
  },
  {
    keys: ['M_forehead_lo', 'FH_c1_r2', 'BROW_1', 'M_glabella'],
    zone: 'forehead_cranium',
    reason: 'Quad da glabela conectando a testa à cabeça da sobrancelha.',
  },
  {
    keys: ['FH_c1_r2', 'BROW_2', 'BROW_1'],
    zone: 'forehead_cranium',
    reason: 'Triângulo de transição superciliar para acomodar a expansão radial do anel orbital.',
  },
  {
    keys: ['FH_c1_r2', 'FH_c2_r2', 'BROW_3', 'BROW_2'],
    zone: 'forehead_cranium',
    reason: 'Quad sobre o arco principal da sobrancelha (frontal / corrugador).',
  },
  {
    keys: ['FH_c2_r2', 'FH_c3_r2', 'BROW_4', 'BROW_3'],
    zone: 'forehead_cranium',
    reason: 'Quad da cauda da sobrancelha.',
  },
  {
    keys: ['FH_c3_r2', 'SIL_temple', 'ORB_outer', 'BROW_4'],
    zone: 'forehead_cranium',
    reason: 'Quad têmporo-orbital fechando a lateral externa da órbita.',
  },

  // --------------------------------------------------------------------------
  // B. ORBICULARIS OCULI — CONCENTRIC EYE LOOPS (100% Quads around the eyelid)
  // --------------------------------------------------------------------------
  // Ring 2 -> Ring 1 (Brow/Rim to Tarsal Crease)
  {
    keys: ['BROW_1', 'BROW_2', 'TARSAL_u1', 'TARSAL_in'],
    zone: 'eye_orbital_loop',
    reason: 'Quad orbital superior medial (elevador da sobrancelha interna).',
  },
  {
    keys: ['BROW_2', 'BROW_3', 'TARSAL_u2', 'TARSAL_u1'],
    zone: 'eye_orbital_loop',
    reason: 'Quad orbital superior central (dobra tarsal ao arco superciliar).',
  },
  {
    keys: ['BROW_3', 'BROW_4', 'TARSAL_u3', 'TARSAL_u2'],
    zone: 'eye_orbital_loop',
    reason: 'Quad orbital superior lateral.',
  },
  {
    keys: ['BROW_4', 'ORB_outer', 'TARSAL_out', 'TARSAL_u3'],
    zone: 'eye_orbital_loop',
    reason: 'Quad do canto orbital externo superior.',
  },
  {
    keys: ['ORB_outer', 'INFRA_3', 'TARSAL_l3', 'TARSAL_out'],
    zone: 'eye_orbital_loop',
    reason: 'Quad do canto orbital externo inferior.',
  },
  {
    keys: ['INFRA_3', 'INFRA_2', 'TARSAL_l2', 'TARSAL_l3'],
    zone: 'eye_orbital_loop',
    reason: 'Quad infraorbital lateral.',
  },
  {
    keys: ['INFRA_2', 'INFRA_1', 'TARSAL_l1', 'TARSAL_l2'],
    zone: 'eye_orbital_loop',
    reason: 'Quad infraorbital central (transição olheira / pálpebra inferior).',
  },
  {
    keys: ['INFRA_1', 'TARSAL_in', 'TARSAL_l1'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo lacrimal inferior no polo estrela nasojugal (evita cisalhamento de Quad).',
  },

  // Ring 1 -> Ring 0 (Tarsal Crease to Palpebral Eyelid Margin)
  {
    keys: ['TARSAL_in', 'TARSAL_u1', 'EYE_u1', 'EYE_in'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da pálpebra móvel superior medial (fecha no blink).',
  },
  {
    keys: ['TARSAL_u1', 'TARSAL_u2', 'EYE_u2', 'EYE_u1'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da pálpebra móvel superior central.',
  },
  {
    keys: ['TARSAL_u2', 'TARSAL_u3', 'EYE_u3', 'EYE_u2'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da pálpebra móvel superior lateral.',
  },
  {
    keys: ['TARSAL_u3', 'TARSAL_out', 'EYE_out', 'EYE_u3'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da comissura palpebral externa superior.',
  },
  {
    keys: ['TARSAL_out', 'TARSAL_l3', 'EYE_l3', 'EYE_out'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da comissura palpebral externa inferior.',
  },
  {
    keys: ['TARSAL_l3', 'TARSAL_l2', 'EYE_l2', 'EYE_l3'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da margem palpebral inferior lateral.',
  },
  {
    keys: ['TARSAL_l2', 'TARSAL_l1', 'EYE_l1', 'EYE_l2'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da margem palpebral inferior central.',
  },
  {
    keys: ['TARSAL_l1', 'TARSAL_in', 'EYE_in', 'EYE_l1'],
    zone: 'eye_orbital_loop',
    reason: 'Quad da carúncula lacrimal inferior.',
  },

  // Inner Eyeball / Cornea Radial Fan inside Palpebral Fissure (stitched manifoldly)
  {
    keys: ['EYE_in', 'EYE_u1', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor escleral/corneano medial superior costurado na margem palpebral.',
  },
  {
    keys: ['EYE_u1', 'EYE_u2', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor corneano central superior (íris esmeralda).',
  },
  {
    keys: ['EYE_u2', 'EYE_u3', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor corneano lateral superior.',
  },
  {
    keys: ['EYE_u3', 'EYE_out', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor escleral lateral superior.',
  },
  {
    keys: ['EYE_out', 'EYE_l3', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor escleral lateral inferior.',
  },
  {
    keys: ['EYE_l3', 'EYE_l2', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor corneano central inferior.',
  },
  {
    keys: ['EYE_l2', 'EYE_l1', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor corneano medial inferior.',
  },
  {
    keys: ['EYE_l1', 'EYE_in', 'PUPIL_c'],
    zone: 'eye_orbital_loop',
    reason: 'Setor escleral medial inferior.',
  },

  // --------------------------------------------------------------------------
  // C. NASAL BRIDGE, SIDEWALL & ALAR WING
  // --------------------------------------------------------------------------
  {
    keys: ['M_glabella', 'BROW_1', 'NOSE_d1', 'M_nasion'],
    zone: 'nose_bridge_ala',
    reason: 'Quad da raiz nasal (glabela ao násio).',
  },
  {
    keys: ['BROW_1', 'TARSAL_in', 'NOSE_d1'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo cantal medial (encontro entre sobrancelha, canto do olho e parede nasal).',
  },
  {
    keys: ['M_nasion', 'NOSE_d1', 'NOSE_d2', 'M_rhinion'],
    zone: 'nose_bridge_ala',
    reason: 'Quad do dorso nasal ósseo superior (costura X=0).',
  },
  {
    keys: ['NOSE_d1', 'TARSAL_in', 'NOSE_wall_hi', 'NOSE_d2'],
    zone: 'nose_bridge_ala',
    reason: 'Quad da parede lateral superior do nariz.',
  },
  {
    keys: ['M_rhinion', 'NOSE_d2', 'NOSE_d3', 'M_supratip'],
    zone: 'nose_bridge_ala',
    reason: 'Quad do dorso cartilaginoso médio.',
  },
  {
    keys: ['NOSE_d2', 'NOSE_wall_hi', 'NOSE_ala_top', 'NOSE_d3'],
    zone: 'nose_bridge_ala',
    reason: 'Quad da parede nasal média até o sulco alar.',
  },
  {
    keys: ['M_supratip', 'NOSE_d3', 'NOSE_tip_lat', 'M_pronasale'],
    zone: 'nose_bridge_ala',
    reason: 'Quad do domo da ponta do nariz (pronasale).',
  },
  {
    keys: ['NOSE_d3', 'NOSE_ala_top', 'NOSE_ala_out', 'NOSE_tip_lat'],
    zone: 'nose_bridge_ala',
    reason: 'Quad do lóbulo alar (asa do nariz).',
  },
  {
    keys: ['M_pronasale', 'NOSE_tip_lat', 'NOSE_sill', 'M_subnasale'],
    zone: 'nose_bridge_ala',
    reason: 'Quad da columela e base da narina.',
  },
  {
    keys: ['NOSE_tip_lat', 'NOSE_ala_out', 'NOSE_sill'],
    zone: 'nose_bridge_ala',
    reason: 'Triângulo anatômico de fechamento da aba da narina no assoalho nasal.',
  },

  // --------------------------------------------------------------------------
  // D. MID-FACE INTENTIONAL TRIANGLE TRANSITION ZONE (`01_MESH_CONSTRUCTION_AND_ANATOMY_RULES.md`)
  // --------------------------------------------------------------------------
  {
    keys: ['TARSAL_in', 'INFRA_1', 'NOSE_wall_hi'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 1: fossa lacrimal onde o loop circular do olho encontra a vertical do nariz.',
  },
  {
    keys: ['NOSE_wall_hi', 'INFRA_1', 'NOSE_ala_top'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 2: plano nasojugal lateral (evita Quad côncavo retorcido).',
  },
  {
    keys: ['INFRA_1', 'NLF_1', 'NOSE_ala_top'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 3: convergência da bochecha medial na dobra superior da asa nasal.',
  },
  {
    keys: ['NOSE_ala_top', 'NLF_1', 'NOSE_ala_out'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 4: nascimento do sulco nasolabial junto à asa do nariz.',
  },
  {
    keys: ['INFRA_1', 'INFRA_2', 'NLF_1'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 5: transição diagonal sob a olheira central.',
  },
  {
    keys: ['INFRA_2', 'CHEEK_mid', 'NLF_1'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 6: giro zigomático-malar (preserva volume da maçã do rosto em 3/4).',
  },
  {
    keys: ['INFRA_2', 'INFRA_3', 'CHEEK_mid'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 7: suporte infraorbital lateral.',
  },
  {
    keys: ['INFRA_3', 'CHEEK_hi', 'CHEEK_mid'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 8: encaixe entre o anel orbital externo e o arco zigomático.',
  },
  {
    keys: ['NLF_1', 'CHEEK_mid', 'NLF_2'],
    zone: 'midface_tri_transition',
    reason: 'Triângulo intencional 9: redirecionamento do fluxo malar para o sulco nasolabial.',
  },

  // --------------------------------------------------------------------------
  // E. ORBICULARIS ORIS — CONCENTRIC MOUTH & NASOLABIAL LOOPS
  // --------------------------------------------------------------------------
  // Outer Philtrum / Subnasale to Perioral Ring
  {
    keys: ['M_subnasale', 'NOSE_sill', 'PERI_u1', 'M_philtrum'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad superior da crista do filtro labial (abaixo da columela).',
  },
  {
    keys: ['NOSE_sill', 'NOSE_ala_out', 'PERI_u2', 'PERI_u1'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad sub-alar conectando o assoalho da narina ao anel perioral.',
  },
  {
    keys: ['NOSE_ala_out', 'NLF_1', 'NLF_2', 'PERI_u2'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad superior do sulco nasolabial.',
  },
  {
    keys: ['PERI_u2', 'NLF_2', 'NLF_3', 'PERI_out'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad médio do sulco nasolabial contornando o modíolo.',
  },
  {
    keys: ['PERI_out', 'NLF_3', 'CHIN_pad2', 'PERI_l2'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad da linha de marionete (abaixo do canto da boca).',
  },
  {
    keys: ['PERI_l2', 'CHIN_pad2', 'CHIN_pad1', 'PERI_l1'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad mentolabial lateral.',
  },
  {
    keys: ['M_mentolabial', 'PERI_l1', 'CHIN_pad1', 'M_pogonion'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad sagital do queixo (sulco mentolabial ao pogônio).',
  },

  // Perioral Barrel -> Vermilion Border
  {
    keys: ['M_philtrum', 'PERI_u1', 'LIP_u1', 'M_cupid_dip'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad do filtro labial que esculpe o V do Arco do Cupido.',
  },
  {
    keys: ['PERI_u1', 'PERI_u2', 'LIP_u2', 'LIP_u1'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad cutâneo do lábio superior lateral.',
  },
  {
    keys: ['PERI_u2', 'PERI_out', 'MOUTH_corner', 'LIP_u2'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad superior da comissura labial.',
  },
  {
    keys: ['PERI_out', 'PERI_l2', 'LIP_l2', 'MOUTH_corner'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad inferior da comissura labial.',
  },
  {
    keys: ['PERI_l2', 'PERI_l1', 'LIP_l1', 'LIP_l2'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad cutâneo abaixo do lábio inferior.',
  },
  {
    keys: ['M_lower_vermilion', 'LIP_l1', 'PERI_l1', 'M_mentolabial'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad sagital entre o lábio inferior e o sulco mentolabial.',
  },

  // Vermilion Border -> Stomion (Actual Lip Cushion Quads)
  {
    keys: ['M_cupid_dip', 'LIP_u1', 'MOUTH_st1', 'M_stomion'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad do tubérculo central do lábio superior.',
  },
  {
    keys: ['LIP_u1', 'LIP_u2', 'MOUTH_st2', 'MOUTH_st1'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad do corpo lateral do lábio superior.',
  },
  {
    keys: ['LIP_u2', 'MOUTH_corner', 'MOUTH_st2'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Triângulo de fechamento fino do canto do lábio superior (comissura).',
  },
  {
    keys: ['MOUTH_st2', 'MOUTH_corner', 'LIP_l2'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Triângulo de fechamento fino do canto do lábio inferior (comissura).',
  },
  {
    keys: ['MOUTH_st1', 'MOUTH_st2', 'LIP_l2', 'LIP_l1'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad lateral da almofada do lábio inferior.',
  },
  {
    keys: ['M_stomion', 'MOUTH_st1', 'LIP_l1', 'M_lower_vermilion'],
    zone: 'mouth_orbicularis_loop',
    reason: 'Quad central da almofada do lábio inferior.',
  },

  // --------------------------------------------------------------------------
  // F. ZYGOMATIC CHEEK & MANDIBULAR JAWLINE STRAP (100% Structured Quads)
  // --------------------------------------------------------------------------
  {
    keys: ['ORB_outer', 'SIL_temple', 'SIL_zygoma', 'INFRA_3'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad têmporo-zigomático (arco zigomático superior).',
  },
  {
    keys: ['INFRA_3', 'SIL_zygoma', 'SIL_ramus', 'CHEEK_hi'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad lateral da maçã do rosto (pré-auricular).',
  },
  {
    keys: ['CHEEK_mid', 'CHEEK_hi', 'CHEEK_lo', 'NLF_2'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad bucal central conectando a maçã do rosto à bochecha inferior.',
  },
  {
    keys: ['CHEEK_hi', 'SIL_ramus', 'SIL_gonion', 'CHEEK_lo'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad do masseter sobre o ramo e ângulo da mandíbula (gônio).',
  },
  {
    keys: ['NLF_2', 'CHEEK_lo', 'SIL_jaw_mid', 'NLF_3'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad bucal inferior.',
  },
  {
    keys: ['CHEEK_lo', 'SIL_gonion', 'SIL_jaw_mid'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Triângulo anatômico de curva do gônio mandibular.',
  },
  {
    keys: ['NLF_3', 'SIL_jaw_mid', 'SIL_jaw_chin', 'CHIN_pad2'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad da cinta mandibular média.',
  },
  {
    keys: ['CHIN_pad2', 'SIL_jaw_chin', 'SIL_menton_lat', 'CHIN_pad1'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad da cinta mandibular anterior (parassínfise).',
  },
  {
    keys: ['M_pogonion', 'CHIN_pad1', 'SIL_menton_lat', 'M_menton'],
    zone: 'cheek_zygoma_jaw',
    reason: 'Quad da ponta inferior do queixo (pogônio ao mento X=0).',
  },

  // --------------------------------------------------------------------------
  // G. EAR PINNA (Stitched Manifoldly to `SIL_temple`, `SIL_zygoma`, `SIL_ramus`)
  // --------------------------------------------------------------------------
  {
    keys: ['SIL_temple', 'EAR_helix_top', 'EAR_concha_hi', 'SIL_zygoma'],
    zone: 'ear_pinna',
    reason: 'Quad da raiz da hélice auricular costurado na têmpora.',
  },
  {
    keys: ['EAR_helix_top', 'EAR_helix_mid', 'EAR_concha_hi'],
    zone: 'ear_pinna',
    reason: 'Triângulo superior da escafa / curva da hélice.',
  },
  {
    keys: ['EAR_concha_hi', 'EAR_helix_mid', 'EAR_helix_lo', 'EAR_concha_lo'],
    zone: 'ear_pinna',
    reason: 'Quad da borda média da hélice e anti-hélice.',
  },
  {
    keys: ['SIL_zygoma', 'EAR_concha_hi', 'EAR_concha_lo', 'SIL_ramus'],
    zone: 'ear_pinna',
    reason: 'Quad da concha auricular e trago costurado à parede pré-auricular.',
  },
  {
    keys: ['EAR_concha_lo', 'EAR_helix_lo', 'EAR_lobe', 'SIL_ramus'],
    zone: 'ear_pinna',
    reason: 'Quad do lóbulo da orelha (onde fica o brinco de pérola na referência).',
  },

  // --------------------------------------------------------------------------
  // H. CERVICAL NECK COLUMNS (100% Structured Quads)
  // --------------------------------------------------------------------------
  {
    keys: ['M_menton', 'SIL_menton_lat', 'NECK_c1_r1', 'M_neck_hi'],
    zone: 'neck_column',
    reason: 'Quad submentoniano medial (transição queixo-pescoço).',
  },
  {
    keys: ['SIL_menton_lat', 'SIL_jaw_chin', 'NECK_c2_r1', 'NECK_c1_r1'],
    zone: 'neck_column',
    reason: 'Quad submandibular anterior.',
  },
  {
    keys: ['SIL_jaw_chin', 'SIL_jaw_mid', 'NECK_c3_r1', 'NECK_c2_r1'],
    zone: 'neck_column',
    reason: 'Quad de inserção alta do esternocleidomastóideo sob a mandíbula.',
  },
  {
    keys: ['M_neck_hi', 'NECK_c1_r1', 'NECK_c1_r2', 'M_neck_mid'],
    zone: 'neck_column',
    reason: 'Quad da coluna traqueal superior (costura X=0).',
  },
  {
    keys: ['NECK_c1_r1', 'NECK_c2_r1', 'NECK_c2_r2', 'NECK_c1_r2'],
    zone: 'neck_column',
    reason: 'Quad cervical anterior.',
  },
  {
    keys: ['NECK_c2_r1', 'NECK_c3_r1', 'NECK_c3_r2', 'NECK_c2_r2'],
    zone: 'neck_column',
    reason: 'Quad lateral do músculo esternocleidomastóideo.',
  },
  {
    keys: ['M_neck_mid', 'NECK_c1_r2', 'NECK_c1_r3', 'M_neck_lo'],
    zone: 'neck_column',
    reason: 'Quad da coluna traqueal inferior até a fúrcula esternal.',
  },
  {
    keys: ['NECK_c1_r2', 'NECK_c2_r2', 'NECK_c2_r3', 'NECK_c1_r3'],
    zone: 'neck_column',
    reason: 'Quad da fossa supraclavicular medial.',
  },
  {
    keys: ['NECK_c2_r2', 'NECK_c3_r2', 'NECK_c3_r3', 'NECK_c2_r3'],
    zone: 'neck_column',
    reason: 'Quad lateral da base do pescoço / trapézio.',
  },
];

/**
 * Builds the complete symmetrical 2D anatomical face topology graph over the single portrait.
 */
export function buildDefaultFace2DTopologyGraph(): Face2DTopologyGraph {
  const verts: TopoVertex2D[] = [];
  const posKeyToId = new Map<string, number>();
  const negKeyToId = new Map<string, number>();

  for (const spec of HALF_NODES) {
    if (spec.dx === 0) {
      const id = verts.length;
      verts.push({
        id,
        key: spec.key,
        u: 0.5,
        v: spec.v,
        sym: true,
        mirrorId: id,
        zone: spec.zone,
        label: spec.label,
      });
      posKeyToId.set(spec.key, id);
      negKeyToId.set(spec.key, id);
    } else {
      const posId = verts.length;
      const negId = posId + 1;
      verts.push({
        id: posId,
        key: `${spec.key}_R`,
        u: Number((0.5 + spec.dx).toFixed(4)),
        v: spec.v,
        sym: false,
        mirrorId: negId,
        zone: spec.zone,
        label: `${spec.label} (+X)`,
      });
      verts.push({
        id: negId,
        key: `${spec.key}_L`,
        u: Number((0.5 - spec.dx).toFixed(4)),
        v: spec.v,
        sym: false,
        mirrorId: posId,
        zone: spec.zone,
        label: `${spec.label} (-X Espelhado)`,
      });
      posKeyToId.set(spec.key, posId);
      negKeyToId.set(spec.key, negId);
    }
  }

  const faces: TopoFace2D[] = [];

  for (const poly of HALF_FACE_POLYS) {
    const posVerts = poly.keys.map((k) => {
      const id = posKeyToId.get(k);
      if (id === undefined) {
        throw new Error(`Missing half node key: ${k}`);
      }
      return id;
    });

    // +X Right side polygon (CCW)
    faces.push({
      id: faces.length,
      verts: posVerts,
      zone: poly.zone,
      isQuad: posVerts.length === 4,
      anatomicalReason: poly.reason,
    });

    // -X Left side mirrored polygon (reversed order for exact mirrored CCW winding)
    const negVerts = [...poly.keys]
      .reverse()
      .map((k) => {
        const id = negKeyToId.get(k);
        if (id === undefined) {
          throw new Error(`Missing mirrored half node key: ${k}`);
        }
        return id;
      });

    faces.push({
      id: faces.length,
      verts: negVerts,
      zone: poly.zone,
      isQuad: negVerts.length === 4,
      anatomicalReason: `${poly.reason} (Espelhado X=0)`,
    });
  }

  const loops = buildAnatomicalLoopGuides(posKeyToId, negKeyToId);
  const stats = audit2DTopologyGraph(verts, faces);

  return {
    verts,
    faces,
    loops,
    stats,
  };
}

function buildAnatomicalLoopGuides(
  pos: Map<string, number>,
  neg: Map<string, number>
): TopoLoopGuide2D[] {
  const p = (k: string) => pos.get(k)!;
  const n = (k: string) => neg.get(k)!;

  return [
    {
      id: 'sagittal_seam',
      name: '1. Costura Sagital X=0 (sym: true)',
      color: '#38bdf8',
      description: '19 vértices travados exatamente no eixo central do rosto (u = 0.500), garantindo simetria bilateral.',
      polylines: [
        [
          p('M_trichion'),
          p('M_forehead_hi'),
          p('M_forehead_lo'),
          p('M_glabella'),
          p('M_nasion'),
          p('M_rhinion'),
          p('M_supratip'),
          p('M_pronasale'),
          p('M_subnasale'),
          p('M_philtrum'),
          p('M_cupid_dip'),
          p('M_stomion'),
          p('M_lower_vermilion'),
          p('M_mentolabial'),
          p('M_pogonion'),
          p('M_menton'),
          p('M_neck_hi'),
          p('M_neck_mid'),
          p('M_neck_lo'),
        ],
      ],
    },
    {
      id: 'orbicularis_oculi',
      name: '2. Loops Concêntricos dos Olhos (Orbicularis Oculi)',
      color: '#10b981',
      description: 'Anéis fechados ao redor das pálpebras que permitem piscar e mover sobrancelhas sem deformar a bochecha.',
      polylines: [
        // Right eye margin loop
        [
          p('EYE_in'),
          p('EYE_u1'),
          p('EYE_u2'),
          p('EYE_u3'),
          p('EYE_out'),
          p('EYE_l3'),
          p('EYE_l2'),
          p('EYE_l1'),
          p('EYE_in'),
        ],
        // Left eye margin loop
        [
          n('EYE_in'),
          n('EYE_u1'),
          n('EYE_u2'),
          n('EYE_u3'),
          n('EYE_out'),
          n('EYE_l3'),
          n('EYE_l2'),
          n('EYE_l1'),
          n('EYE_in'),
        ],
        // Right tarsal loop
        [
          p('TARSAL_in'),
          p('TARSAL_u1'),
          p('TARSAL_u2'),
          p('TARSAL_u3'),
          p('TARSAL_out'),
          p('TARSAL_l3'),
          p('TARSAL_l2'),
          p('TARSAL_l1'),
          p('TARSAL_in'),
        ],
        // Left tarsal loop
        [
          n('TARSAL_in'),
          n('TARSAL_u1'),
          n('TARSAL_u2'),
          n('TARSAL_u3'),
          n('TARSAL_out'),
          n('TARSAL_l3'),
          n('TARSAL_l2'),
          n('TARSAL_l1'),
          n('TARSAL_in'),
        ],
        // Right orbital rim + brow loop
        [
          p('BROW_1'),
          p('BROW_2'),
          p('BROW_3'),
          p('BROW_4'),
          p('ORB_outer'),
          p('INFRA_3'),
          p('INFRA_2'),
          p('INFRA_1'),
          p('BROW_1'),
        ],
        // Left orbital rim + brow loop
        [
          n('BROW_1'),
          n('BROW_2'),
          n('BROW_3'),
          n('BROW_4'),
          n('ORB_outer'),
          n('INFRA_3'),
          n('INFRA_2'),
          n('INFRA_1'),
          n('BROW_1'),
        ],
      ],
    },
    {
      id: 'orbicularis_oris',
      name: '3. Loops Concêntricos da Boca & Sulco Nasolabial',
      color: '#c084fc',
      description: 'Anéis que saem da asa do nariz, abraçam o arco do cupido e os cantos da boca (modíolo) e fecham no queixo.',
      polylines: [
        // Vermilion loop (full closed mouth loop across X=0)
        [
          p('M_cupid_dip'),
          p('LIP_u1'),
          p('LIP_u2'),
          p('MOUTH_corner'),
          p('LIP_l2'),
          p('LIP_l1'),
          p('M_lower_vermilion'),
          n('LIP_l1'),
          n('LIP_l2'),
          n('MOUTH_corner'),
          n('LIP_u2'),
          n('LIP_u1'),
          p('M_cupid_dip'),
        ],
        // Perioral barrel loop
        [
          p('M_philtrum'),
          p('PERI_u1'),
          p('PERI_u2'),
          p('PERI_out'),
          p('PERI_l2'),
          p('PERI_l1'),
          p('M_mentolabial'),
          n('PERI_l1'),
          n('PERI_l2'),
          n('PERI_out'),
          n('PERI_u2'),
          n('PERI_u1'),
          p('M_philtrum'),
        ],
        // Nasolabial-to-chin strap loop
        [
          p('NOSE_ala_out'),
          p('NLF_1'),
          p('NLF_2'),
          p('NLF_3'),
          p('CHIN_pad2'),
          p('CHIN_pad1'),
          p('M_pogonion'),
          n('CHIN_pad1'),
          n('CHIN_pad2'),
          n('NLF_3'),
          n('NLF_2'),
          n('NLF_1'),
          n('NOSE_ala_out'),
        ],
      ],
    },
    {
      id: 'jaw_cheek_strap',
      name: '4. Cinta Mandibular & Contorno Craniano',
      color: '#facc15',
      description: 'Fluxo contínuo da linha capilar -> têmpora -> arco zigomático -> gônio da mandíbula -> ponta do queixo (menton).',
      polylines: [
        [
          p('M_trichion'),
          p('FH_c1_r0'),
          p('FH_c2_r0'),
          p('FH_c3_r0'),
          p('FH_c3_r1'),
          p('FH_c3_r2'),
          p('SIL_temple'),
          p('SIL_zygoma'),
          p('SIL_ramus'),
          p('SIL_gonion'),
          p('SIL_jaw_mid'),
          p('SIL_jaw_chin'),
          p('SIL_menton_lat'),
          p('M_menton'),
          n('SIL_menton_lat'),
          n('SIL_jaw_chin'),
          n('SIL_jaw_mid'),
          n('SIL_gonion'),
          n('SIL_ramus'),
          n('SIL_zygoma'),
          n('SIL_temple'),
          n('FH_c3_r2'),
          n('FH_c3_r1'),
          n('FH_c3_r0'),
          n('FH_c2_r0'),
          n('FH_c1_r0'),
          p('M_trichion'),
        ],
      ],
    },
  ];
}

export function audit2DTopologyGraph(
  verts: TopoVertex2D[],
  faces: TopoFace2D[]
): Face2DTopologyGraph['stats'] {
  const edgeCounts = new Map<string, number>();
  const valence = new Int32Array(verts.length);
  let quadCount = 0;
  let triCount = 0;

  for (const f of faces) {
    if (f.verts.length === 4) quadCount++;
    else triCount++;

    const n = f.verts.length;
    for (let i = 0; i < n; i++) {
      const a = f.verts[i];
      const b = f.verts[(i + 1) % n];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
      valence[a]++;
    }
  }

  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count > 2) nonManifoldEdges++;
  }

  let starPolesCount = 0;
  for (let i = 0; i < verts.length; i++) {
    if (valence[i] >= 5) starPolesCount++;
  }

  const symVerts = verts.filter((v) => v.sym).length;

  return {
    totalVerts: verts.length,
    symVerts,
    totalFaces: faces.length,
    quadCount,
    triCount,
    starPolesCount,
    nonManifoldEdges,
  };
}

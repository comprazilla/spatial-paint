import { Matrix4, Vector3, Euler, MathUtils } from 'three'

const DEG = Math.PI / 180
const parents = [-1, 0, 1, 1, 3, 4, 0, 6, 7, 1, 9, 10, 0, 12, 13]

// Cada matriz transforma o pigmento em coordenadas mundiais de repouso.
// As peças de metal seguem um único pivô, sem mistura nas bordas da pintura.
export function createRig(id) {
  const industrial = id === 'industrial'
  const floor = industrial ? 1020 : 1053
  const point = (x,y,z) => new Vector3(x, floor-y, z).multiplyScalar(.002)
  const pivots = industrial
    ? [point(0,656,12), point(0,590,0), point(230,182,-89)]
    : [point(0,493,14), point(0,420,0), point(0,210,32)]
  const limits = [[-20,20],[-20,20],[-35,35]]
  for (const s of [1,-1]) {
    const side = (x,y,z) => point(s*x,y,z)
    if (industrial) {
      pivots.push(side(237,250,-20), side(250,325,-22), side(250,595,-23),
        side(119,656,12), side(104,808,6), side(104,950,0))
    } else {
      pivots.push(side(149,253,-10), side(188,376,9), side(217,520,97),
        side(75,493,14), side(110,695,26), side(144,977,-14))
    }
    limits.push([-20,65],[0,80],[-45,45],[-15,30],[0,industrial?0:45],[-20,20])
  }

  // Perfil de suporte (altura, profundidade) das solas na nuvem em repouso.
  const sole = industrial
    ? [[8,161],[2.5,157.5],[.5,155.5],[1.5,-90.5]]
    : [[0,161],[0,-87],[7,169],[4,166]]
  const matrices = pivots.map(()=>new Matrix4())
  const rotations = pivots.map(()=>new Euler(0,0,0,'ZXY'))
  const offset = new Vector3()
  const shift = new Vector3()
  const period = mode => mode === 'walk' ? (industrial ? 2.4 : 1.8) : 5

  function manual(angles, a) {
    const rad = i => MathUtils.clamp(angles[i] ?? 0, ...limits[i]) * DEG * a
    for (let j=0; j<3; j++) rotations[j].y = rad(j)
    for (const j of [3,9]) {
      rotations[j].x = -rad(j)
      rotations[j+1].x = -rad(j+1)
      rotations[j+2].y = rad(j+2)
      rotations[j+3].x = -rad(j+3)
      rotations[j+4].x = rad(j+4)
      rotations[j+5].x = rad(j+5)
    }
  }

  function walk(phase, a) {
    // Passada no lugar. Compensar a inclinação no quadril mantém a sola plana.
    // A perna rígida do Industrial ganha folga pelo balanço da pelve.
    const wave = Math.sin(phase)
    const swing = Math.cos(phase)
    const roll = industrial ? .092 * wave * Math.abs(wave) * a : 0
    rotations[0].z = roll
    offset.x = -(industrial ? .055 : .038) * wave * a
    rotations[1].z = -roll*.8
    rotations[1].y = -.10*swing*a
    rotations[2].y = .07*swing*a
    for (const j of [3,9]) {
      const s = j === 3 ? 1 : -1
      const lift = Math.max(0, s*wave)**2
      const knee = industrial ? 0 : .59*lift*a
      const hip = (industrial ? .18 : .235)*s*swing*a - .57*knee
      rotations[j].x = -.25*s*swing*a
      rotations[j+1].x = -(.18+.10*s*swing)*a
      rotations[j+3].z = -roll
      rotations[j+3].x = hip
      rotations[j+4].x = knee
      rotations[j+5].x = -hip-knee
    }
  }

  function inspect(phase, a) {
    // O olhar acompanha a mão antes de recolher o antebraço.
    const raise = (.5-.5*Math.cos(phase))*a
    const twist = Math.sin(phase*2)*raise
    rotations[1].y = .18*raise
    rotations[2].y = -.5*raise + .12*twist
    rotations[9].x = -.65*raise
    rotations[10].x = -1.12*raise
    rotations[11].y = .72*twist
    rotations[3].x = .12*raise
    rotations[4].x = -.25*raise
  }

  function update(mode='rest', time=0, amount=1, angles=[]) {
    const a = MathUtils.clamp(amount,0,1)
    if (mode === 'rest' || !a) {
      for (const m of matrices) m.identity()
      return matrices
    }
    for (const e of rotations) e.set(0,0,0)
    offset.set(0,0,0)
    const phase = 2*Math.PI*((time%period(mode))/period(mode))
    if (mode === 'walk') walk(phase,a)
    if (mode === 'inspect') inspect(phase,a)
    if (mode === 'manual') manual(angles,a)

    for (let i=0; i<matrices.length; i++) {
      const m = matrices[i].makeRotationFromEuler(rotations[i])
      const pivot = pivots[i]
      shift.copy(pivot).applyMatrix4(m).negate().add(pivot)
      if (i === 0) shift.add(offset)
      m.setPosition(shift)
      if (i) m.premultiply(matrices[parents[i]])
    }

    // Avaliar os extremos da sola após as rotações, inclusive em pose manual.
    let clearance = Infinity
    for (const i of [8,14]) {
      const e = matrices[i].elements
      for (const [y,z] of sole) {
        clearance = Math.min(clearance, e[13] + .002*(y*e[5]+z*e[9]))
      }
    }
    // Preserva o meio pixel de folga original do Industrial.
    for (const m of matrices) m.elements[13] += (industrial ? .001 : 0) - clearance
    return matrices
  }

  return { matrices, pivots, parents, limits, period, update }
}

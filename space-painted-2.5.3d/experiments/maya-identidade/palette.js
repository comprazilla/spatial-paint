// Work in guide pixels before posing. Adjacent strokes share the same colour
// field, including where the thigh deposits cross the pelvic strokes.
function smooth(t) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

export function cleanPalette(rest, base, groups, unit) {
  for (const [name, start, end] of groups) {
    const torso = name === 'Tronco' || name === 'Flancos' || name === 'Costas'
    const leg = name.startsWith('Pernas')
    if (!(torso || leg || name.startsWith('Braços') || name.startsWith('Dedo '))) continue
    for (let i = 3 * start; i < 3 * end; i += 3) {
      const x = Math.abs(rest[i]) / unit
      const y = 1092 - rest[i + 1] / unit
      const z = rest[i + 2] / unit
      // Match the nape to the existing skull pigment and ease into back skin.
      const neck = 1 - smooth((y - 242) / 59)
      let cloth = 0, hem = 0
      if ((torso || leg) && y > 340 && y < 640) {
        let upper, lower
        if (y < 480) {
          const front = smooth((z + 38) / 94)
          upper = 374 + 0.0016 * x*x - front * (19 - 0.0008 * x*x)
          lower = 432 - 0.0008 * x*x - 2 * front
        } else {
          const front = smooth((z + 49) / 107)
          upper = 540 + 15 * front - 0.002 * x*x
          lower = 628 - (1 - front) * 0.006 * x*x - front * (Math.hypot(x, 14) - 14) * 0.92
          lower = Math.max(lower, upper + 17)
        }
        const inset = Math.min(y - upper, lower - y)
        cloth = smooth((inset + 1.35) / 2.7)
        hem = 1 - smooth((inset - 0.6) / 2.8)
      }
      const red = 245 - 10 * neck
      const green = 209 - 24 * neck
      const blue = 184 - 23 * neck
      base[i]     = Math.round(red   + cloth * (243 - 10 * hem - red))
      base[i + 1] = Math.round(green + cloth * (239 - 11 * hem - green))
      base[i + 2] = Math.round(blue  + cloth * (235 - 11 * hem - blue))
    }
  }
}

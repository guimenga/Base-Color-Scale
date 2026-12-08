/** Pure helpers for the color picker: HSV conversions and the OKLCH plane. */
import { maxChroma, oklchToLinear, type RGB } from '../engine/colorEngine'

export interface Hsv {
  /** 0–360 */
  h: number
  /** 0–1 */
  s: number
  /** 0–1 */
  v: number
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

export function rgbToHsv({ r, g, b }: RGB): Hsv {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

export function hsvToRgb({ h, s, v }: Hsv): RGB {
  const hh = (((h % 360) + 360) % 360) / 60
  const c = clamp01(v) * clamp01(s)
  const x = c * (1 - Math.abs((hh % 2) - 1))
  const m = clamp01(v) - c
  const [r, g, b] =
    hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return { r: r + m, g: g + m, b: b + m }
}

/** Horizontal range of the OKLCH plane (sRGB chroma tops out near 0.37). */
export const PICKER_C_MAX = 0.37

/** True if (l, c, h) is inside sRGB. Slightly looser than the engine's check so the plane edge looks clean. */
export function inSrgb(l: number, c: number, h: number): boolean {
  return oklchToLinear({ l, c, h }).every((v) => v >= -1e-3 && v <= 1 + 1e-3)
}

/** Clamps a point on the plane into sRGB by reducing chroma (same rule as the engine's gamut mapping). */
export function clampToGamut(l: number, c: number, h: number): number {
  const lc = clamp01(l)
  return Math.min(Math.max(0, c), maxChroma(lc, h))
}

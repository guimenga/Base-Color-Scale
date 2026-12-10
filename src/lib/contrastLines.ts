/** Contrast lines for the color picker's 2D area (SPEC 14b). Pure: no DOM. */
import { contrastRatio, oklchToRgb, type RGB } from '../engine/colorEngine'
import type { PickerLevel, PickerMode } from '../types/state'
import { clampToGamut, hsvToRgb, PICKER_C_MAX } from './picker'

export const LEVEL_RATIO: Record<PickerLevel, number> = { aa: 4.5, aaa: 7 }
export const WHITE: RGB = { r: 1, g: 1, b: 1 }
export const BLACK: RGB = { r: 0, g: 0, b: 0 }

/** A point in the area, both axes 0–1 from the top left. */
export interface AreaPoint {
  x: number
  y: number
}

export interface ContrastLines {
  /** Colors above this line fail on white. */
  onWhite: AreaPoint[]
  /** Colors below this line fail on black. */
  onBlack: AreaPoint[]
}

/** The color at a point of the area, as the picker shows it (OKLCH is gamut-mapped by chroma, like the plane). */
export function areaColor(mode: PickerMode, hue: number, x: number, y: number): RGB {
  if (mode === 'hsv') return hsvToRgb({ h: hue, s: x, v: 1 - y })
  const l = 1 - y
  return oklchToRgb({ l, c: clampToGamut(l, x * PICKER_C_MAX, hue), h: hue })
}

/**
 * The y where contrast on `bg` crosses `ratio` in one column. Down the area,
 * colors only get darker, so contrast on white rises and on black falls:
 * bisection finds the single crossing. Returns 0 or 1 when the whole column is
 * on one side.
 */
export function crossing(color: (y: number) => RGB, bg: RGB, ratio: number, rises: boolean): number {
  const passes = (y: number): boolean => contrastRatio(color(y), bg) >= ratio
  // On white the bottom passes; find the first passing y. On black the top passes; find the last.
  if (rises) {
    if (passes(0)) return 0
    if (!passes(1)) return 1
  } else {
    if (passes(1)) return 1
    if (!passes(0)) return 0
  }
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (passes(mid) === rises) hi = mid
    else lo = mid
  }
  return (lo + hi) / 2
}

/** Both lines for one hue, sampled at `columns + 1` points across the area. */
export function contrastLines(mode: PickerMode, hue: number, level: PickerLevel, columns = 64): ContrastLines {
  const ratio = LEVEL_RATIO[level]
  const onWhite: AreaPoint[] = []
  const onBlack: AreaPoint[] = []
  for (let i = 0; i <= columns; i++) {
    const x = i / columns
    const color = (y: number): RGB => areaColor(mode, hue, x, y)
    onWhite.push({ x, y: crossing(color, WHITE, ratio, true) })
    onBlack.push({ x, y: crossing(color, BLACK, ratio, false) })
  }
  return { onWhite, onBlack }
}

/** "0,12.5 1.56,12.4 …" for an SVG polyline in a 100 × 100 viewBox. */
export function polylinePoints(points: AreaPoint[]): string {
  return points.map((p) => `${round(p.x * 100)},${round(p.y * 100)}`).join(' ')
}

const round = (n: number): number => Math.round(n * 100) / 100

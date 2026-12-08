/** Pure display helpers. */
import { contrastRatio, rgbToHsl, rgbToOklch, type OKLCH, type RGB, type WcagLevel } from '../engine/colorEngine'
import type { InputFormat } from '../types/state'

/** "#FE6B1B" → "FE6B1B" */
export function bareHex(hex: string): string {
  return hex.replace(/^#/, '')
}

export function formatOklch(c: OKLCH): string {
  return `${c.l.toFixed(3)} ${c.c.toFixed(3)} ${c.h.toFixed(1)}`
}

export function formatHsl(rgb: RGB): string {
  const { h, s, l } = rgbToHsl(rgb)
  return `${Math.round(h)}° ${Math.round(s * 100)}% ${Math.round(l * 100)}%`
}

/** The text shown in the color input for a given format. */
export function colorInputText(rgb: RGB, hex: string, format: InputFormat): string {
  if (format === 'hex') return bareHex(hex)
  if (format === 'hsl') {
    const { h, s, l } = rgbToHsl(rgb)
    return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`
  }
  return `oklch(${formatOklch(rgbToOklch(rgb))})`
}

/** Floors to 1 decimal (lists and captions). Never compare this string. */
export function formatRatio1(ratio: number): string {
  return (Math.floor(ratio * 10) / 10).toFixed(1)
}

export function shortLevel(level: WcagLevel): string {
  return level === 'AA Large' ? 'AA L' : level
}

export type BadgeTone = 'pass' | 'large' | 'fail' | 'neutral' | 'info'

export function levelTone(level: WcagLevel): BadgeTone {
  if (level === 'AAA' || level === 'AA') return 'pass'
  if (level === 'AA Large') return 'large'
  return 'fail'
}

export interface InkPick {
  rgb: RGB
  hex: string
  /** Step name, "white" or "black". */
  label: string
  ratio: number
}

/**
 * Auto-picks an ink for a background: white first, then the darkest and the
 * lightest step of the scale, then black; the first that reaches `min` wins.
 * If none does, the candidate with the highest ratio is returned.
 */
export function pickInk(bg: RGB, candidates: { rgb: RGB; hex: string; label: string }[], min: number): InkPick {
  let best: InkPick | null = null
  for (const c of candidates) {
    const ratio = contrastRatio(bg, c.rgb)
    const pick: InkPick = { ...c, ratio }
    if (ratio >= min) return pick
    if (!best || ratio > best.ratio) best = pick
  }
  if (!best) throw new Error('pickInk needs at least one candidate')
  return best
}

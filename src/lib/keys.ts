/** Arrow-key steps for number fields: ↑/↓ = 1 step, Shift = 10×, ⌘ (Ctrl on Windows) = 0.1×. */

export interface StepKeyEvent {
  key: string
  shiftKey: boolean
  metaKey: boolean
  ctrlKey: boolean
}

/** The change for one key press, or null when the key is not ↑/↓. */
export function arrowDelta(e: StepKeyEvent, step: number): number | null {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return null
  return (e.key === 'ArrowUp' ? 1 : -1) * step * stepMultiplier(e)
}

export interface NumberRange {
  min: number
  max: number
  /** Decimals kept after a step (avoids 0.30000000000000004). */
  decimals: number
  /** Wrap around instead of clamping (hue). */
  wrap?: boolean
}

export function stepNumber(value: number, delta: number, range: NumberRange): number {
  let v = value + delta
  if (range.wrap) {
    const span = range.max - range.min
    v = ((((v - range.min) % span) + span) % span) + range.min
  } else v = Math.min(range.max, Math.max(range.min, v))
  const f = 10 ** range.decimals
  return Math.round(v * f) / f
}

/** The multiplier alone, for sliders and 2D areas that pick their own step: Shift 10, ⌘/Ctrl 0.1, else 1. */
export function stepMultiplier(e: Omit<StepKeyEvent, 'key'>): number {
  return e.shiftKey ? 10 : e.metaKey || e.ctrlKey ? 0.1 : 1
}

/** ↑/↓ on a number field: the new value, or null when the key is not ↑/↓ or the text is not a number. */
export function arrowStep(e: StepKeyEvent, text: string, step: number, range: NumberRange): number | null {
  const d = arrowDelta(e, step)
  if (d === null) return null
  const v = Number(text.replace(/[°%\s]/g, ''))
  if (text.trim() === '' || !Number.isFinite(v)) return null
  return stepNumber(v, d, range)
}

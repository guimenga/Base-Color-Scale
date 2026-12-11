/**
 * Pure edits on a ScaleConfig. Each returns a new config; none mutate.
 * Curve edits first store locked steps as overrides so they keep their color.
 */
import {
  DEFAULT_SCALE_PARAMS,
  generateScale,
  maxChroma,
  type ChromaCurve,
  type LightnessCurve,
  type NamingPreset,
  type ScaleParams,
  type ScaleResult,
  type StepOverride,
  stepNames,
} from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'

export const STEP_LIMITS = { min: 3, max: 20 } as const
export const L_STEP = 0.005
export const C_STEP = 0.002
export const H_STEP = 1
const L_GAP = 0.002
const LIGHTNESS_RANGE_GAP = 0.1
const MAX_PEAK = 0.4
const MAX_HUE_SHIFT = 180

export type Channel = 'l' | 'c' | 'h'

/** 50–950 only fits 11 steps; otherwise the scale shows as 100s (engine fallback, without a warning in the UI). */
export function effectiveNaming(params: ScaleParams): NamingPreset | 'custom' {
  if (Array.isArray(params.naming)) return 'custom'
  if (params.naming === '50-950' && params.steps !== 11) return '100s'
  return params.naming
}

function withParams(scale: ScaleConfig, params: ScaleParams): ScaleConfig {
  return { ...scale, params }
}

function cleanOverrides(overrides: Record<number, StepOverride> | undefined): Record<number, StepOverride> | undefined {
  if (!overrides) return undefined
  const out: Record<number, StepOverride> = {}
  for (const [k, ov] of Object.entries(overrides)) {
    if (ov.l !== undefined || ov.c !== undefined || ov.h !== undefined) out[Number(k)] = ov
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function setOverrides(params: ScaleParams, overrides: Record<number, StepOverride> | undefined): ScaleParams {
  const next: ScaleParams = { ...params }
  const clean = cleanOverrides(overrides)
  if (clean) next.overrides = clean
  else delete next.overrides
  return next
}

/** Stores the current OKLCH of every locked, unpinned step as a full override. */
export function snapshotLocked(scale: ScaleConfig, result: ScaleResult = generateScale(scale.params)): ScaleConfig {
  if (scale.lockedSteps.length === 0) return scale
  const overrides = { ...(scale.params.overrides ?? {}) }
  for (const i of scale.lockedSteps) {
    const st = result.steps[i]
    if (!st || st.pinned) continue
    overrides[i] = { l: st.oklch.l, c: st.oklch.c, h: st.oklch.h }
  }
  return withParams(scale, setOverrides(scale.params, overrides))
}

/** Applies a curve change after snapshotting locked steps. */
export function applyCurveChange(scale: ScaleConfig, change: (p: ScaleParams) => ScaleParams): ScaleConfig {
  const locked = snapshotLocked(scale)
  return withParams(locked, change(locked.params))
}

export function setLightnessCurve(scale: ScaleConfig, curve: LightnessCurve): ScaleConfig {
  return applyCurveChange(scale, (p) => ({ ...p, lightness: { ...p.lightness, curve } }))
}

export function setChromaCurve(scale: ScaleConfig, curve: ChromaCurve): ScaleConfig {
  return applyCurveChange(scale, (p) => ({ ...p, chroma: { ...p.chroma, curve } }))
}

export function setLightnessEnd(scale: ScaleConfig, end: 'max' | 'min', value: number): ScaleConfig {
  return applyCurveChange(scale, (p) => {
    const L = { ...p.lightness }
    if (end === 'max') L.max = clamp(value, L.min + LIGHTNESS_RANGE_GAP, 1)
    else L.min = clamp(value, 0, L.max - LIGHTNESS_RANGE_GAP)
    return { ...p, lightness: L }
  })
}

export function setChromaPeak(scale: ScaleConfig, peak: number): ScaleConfig {
  return applyCurveChange(scale, (p) => ({ ...p, chroma: { ...p.chroma, peak: clamp(peak, 0, MAX_PEAK) } }))
}

export function setHueShift(scale: ScaleConfig, shift: number): ScaleConfig {
  return applyCurveChange(scale, (p) => ({ ...p, hueShift: clamp(shift, -MAX_HUE_SHIFT, MAX_HUE_SHIFT) }))
}

/**
 * Hue shift that puts end step `end` (0 or n−1) at `hue` (unwrapped degrees
 * around the source hue). Returns null when that end is the reference step.
 */
export function hueShiftForEnd(result: ScaleResult, end: number, hue: number): number | null {
  const n = result.steps.length
  const ref = result.pinIndex ?? nearestIndex(result)
  const dt = (end - ref) / (n - 1)
  if (Math.abs(dt) < 1e-9) return null
  return (hue - result.source.oklch.h) / dt
}

/** Reference step for hue-only mode: the step with the lightness closest to the source. */
export function nearestIndex(result: ScaleResult): number {
  const L0 = result.source.oklch.l
  let best = 0
  result.steps.forEach((s, i) => {
    if (Math.abs(s.oklch.l - L0) < Math.abs(result.steps[best].oklch.l - L0)) best = i
  })
  return best
}

/** The point that controls the chroma peak: the pinned step, or the reference step in hue-only mode. */
export function peakIndex(result: ScaleResult): number {
  return result.pinIndex ?? nearestIndex(result)
}

/** Clamps an L override so lightness stays strictly between the neighbours. */
export function clampLightness(result: ScaleResult, i: number, l: number): number {
  const prev = result.steps[i - 1]
  const next = result.steps[i + 1]
  const hi = prev ? prev.oklch.l - L_GAP : 1
  const lo = next ? next.oklch.l + L_GAP : 0
  return clamp(l, Math.min(lo, hi), hi)
}

/** Clamps a C override to the sRGB limit at the step's L and H. */
export function clampChroma(l: number, h: number, c: number): number {
  return clamp(c, 0, maxChroma(l, h))
}

export function wrapHue(h: number): number {
  return ((h % 360) + 360) % 360
}

export function setOverride(scale: ScaleConfig, i: number, patch: StepOverride): ScaleConfig {
  const overrides = { ...(scale.params.overrides ?? {}) }
  overrides[i] = { ...(overrides[i] ?? {}), ...patch }
  return withParams(scale, setOverrides(scale.params, overrides))
}

/** Removes the override of step i (and its lock, since a lock is stored as an override). */
export function resetStep(scale: ScaleConfig, i: number): ScaleConfig {
  const overrides = { ...(scale.params.overrides ?? {}) }
  delete overrides[i]
  return { ...withParams(scale, setOverrides(scale.params, overrides)), lockedSteps: scale.lockedSteps.filter((s) => s !== i) }
}

export function setLocked(scale: ScaleConfig, i: number, locked: boolean): ScaleConfig {
  const others = scale.lockedSteps.filter((s) => s !== i)
  return { ...scale, lockedSteps: locked ? [...others, i].sort((a, b) => a - b) : others }
}

/** Resets one curve: preset, range/peak/shift and that channel's overrides. Locked steps keep their overrides. */
export function resetCurve(scale: ScaleConfig, channel: Channel): ScaleConfig {
  const locked = snapshotLocked(scale)
  const p = locked.params
  const overrides: Record<number, StepOverride> = {}
  for (const [k, ov] of Object.entries(p.overrides ?? {})) {
    const i = Number(k)
    overrides[i] = locked.lockedSteps.includes(i) ? ov : { ...ov, [channel]: undefined }
  }
  let next: ScaleParams = setOverrides(p, overrides)
  if (channel === 'l') next = { ...next, lightness: { ...DEFAULT_SCALE_PARAMS.lightness } }
  if (channel === 'c') next = { ...next, chroma: { ...DEFAULT_SCALE_PARAMS.chroma } }
  if (channel === 'h') next = { ...next, hueShift: DEFAULT_SCALE_PARAMS.hueShift }
  return withParams(locked, next)
}

export function resetAllCurves(scale: ScaleConfig): ScaleConfig {
  return resetCurve(resetCurve(resetCurve(scale, 'l'), 'c'), 'h')
}

/**
 * Changes the step count. Overrides and locks are indexed by step, so they are
 * cleared; a manual pin step is kept when it still exists; custom names fall
 * back to 100s.
 */
export function setStepCount(scale: ScaleConfig, steps: number): ScaleConfig {
  const n = Math.round(clamp(steps, STEP_LIMITS.min, STEP_LIMITS.max))
  if (n === scale.params.steps) return scale
  const p = scale.params
  // Imported scales keep the names of their variables (SPEC 14d); others fall back to a preset.
  const naming: ScaleParams['naming'] = scale.importedFrom
    ? resizeNames(stepNames(p.steps, p.naming), n)
    : Array.isArray(p.naming)
      ? '100s'
      : p.naming
  const pinStep = p.pinStep === 'auto' || p.pinStep < n ? p.pinStep : 'auto'
  const next: ScaleParams = setOverrides({ ...p, steps: n, naming, pinStep }, undefined)
  return { ...scale, params: next, lockedSteps: [] }
}

const numeric = (x: string): boolean => /^\d+$/.test(x)

/**
 * Keeps step names while the count changes (imported scales, SPEC 14d).
 * Adding: numeric names get the midpoint of the widest gap (50, 100 → 75), else a name past the end; others get "step-N".
 * Removing: the interior name with the closest neighbors goes; the lightest and darkest names stay.
 */
export function resizeNames(names: string[], n: number): string[] {
  const out = [...names]
  while (out.length < n) {
    const add = nextName(out)
    out.splice(add.at, 0, add.name)
  }
  while (out.length > n) {
    let drop = out.length - 2
    if (out.every(numeric)) {
      let best = Infinity
      for (let i = 1; i < out.length - 1; i++) {
        const span = Number(out[i + 1]) - Number(out[i - 1])
        if (span < best) {
          best = span
          drop = i
        }
      }
    }
    out.splice(Math.max(1, drop), 1)
  }
  return out
}

function nextName(names: string[]): { at: number; name: string } {
  const taken = new Set(names)
  if (names.every(numeric) && names.length > 1) {
    const v = names.map(Number)
    const gaps = v.slice(1).map((x, i) => ({ i: i + 1, gap: x - v[i] })).sort((a, b) => b.gap - a.gap || a.i - b.i)
    for (const g of gaps) {
      const mid = String(Math.round((v[g.i - 1] + v[g.i]) / 2))
      if (Math.abs(g.gap) >= 2 && !taken.has(mid)) return { at: g.i, name: mid }
    }
    const last = v[v.length - 1]
    let next = last + Math.max(1, Math.abs(last - v[v.length - 2]))
    while (taken.has(String(next))) next++
    return { at: names.length, name: String(next) }
  }
  let k = names.length + 1
  while (taken.has(`step-${k}`)) k++
  return { at: names.length, name: `step-${k}` }
}

export function setNaming(scale: ScaleConfig, naming: ScaleParams['naming']): ScaleConfig {
  if (Array.isArray(naming) && naming.length !== scale.params.steps) return scale
  return withParams(scale, { ...scale.params, naming })
}

/** Parses "a, b, c" into custom step names. Returns an error message or the names. */
export function parseCustomNames(text: string, steps: number): { names: string[] } | { error: string } {
  const names = text.split(',').map((s) => s.trim())
  if (names.some((s) => s.length === 0)) return { error: 'Names cannot be empty' }
  if (names.length !== steps) return { error: `Enter ${steps} names, separated by commas (${names.length} now)` }
  if (new Set(names).size !== names.length) return { error: 'Names must be unique' }
  if (names.some((s) => !/^[A-Za-z0-9_-]+$/.test(s))) return { error: 'Use letters, numbers, - and _ only' }
  return { names }
}

export function hasOverride(params: ScaleParams, i: number): boolean {
  const ov = params.overrides?.[i]
  return !!ov && (ov.l !== undefined || ov.c !== undefined || ov.h !== undefined)
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x))
}

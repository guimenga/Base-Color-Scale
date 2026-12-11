/**
 * Base Color Scale — reference color engine (v0.1)
 *
 * Pure TypeScript: no Figma API, no DOM. Runs in the plugin UI, in the main
 * thread and in tests. This is the same math used to produce the values shown
 * in the Figma designs (Round 2), so the fixtures in colorEngine.test.ts match
 * the screens.
 *
 * Conventions
 * - RGB channels are sRGB, 0–1.
 * - OKLCH: l 0–1, c ≥ 0 (sRGB tops out around 0.37), h in degrees 0–360.
 * - WCAG 2.2 is the requirement. APCA is informational only.
 * - Never round a contrast ratio before comparing it with a threshold.
 */

export type RGB = { r: number; g: number; b: number }
export type OKLCH = { l: number; c: number; h: number }
export type WcagLevel = 'AAA' | 'AA' | 'AA Large' | 'Fail'

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const clamp01 = (x: number): number => clamp(x, 0, 1)
const wrapHue = (h: number): number => ((h % 360) + 360) % 360

// ---------------------------------------------------------------------------
// sRGB transfer functions
// ---------------------------------------------------------------------------

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
}

// ---------------------------------------------------------------------------
// Parsing and formatting
// ---------------------------------------------------------------------------

/** "#RGB", "#RRGGBB", "RRGGBB" → RGB, or null. */
export function hexToRgb(hex: string): RGB | null {
  let h = hex.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((x) => x + x).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  }
}

/** RGB → "#RRGGBB" (uppercase). Channels are clamped to 0–1. */
export function rgbToHex(rgb: RGB): string {
  const to = (v: number) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')
  return ('#' + to(rgb.r) + to(rgb.g) + to(rgb.b)).toUpperCase()
}

/** h in degrees, s and l 0–1. */
export function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + wrapHue(h) / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return { r: f(0), g: f(8), b: f(4) }
}

/** Returns h in degrees, s and l 0–1. */
export function rgbToHsl(rgb: RGB): { h: number; s: number; l: number } {
  const { r, g, b } = rgb
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  let h = 0
  let s = 0
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    if (mx === r) h = ((g - b) / d) % 6
    else if (mx === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h = wrapHue(h * 60)
  }
  return { h, s, l }
}

/**
 * Accepts HEX ("#FE6B1B", "#f60", "FE6B1B"), HSL ("hsl(21 99% 55%)",
 * "hsl(21, 99%, 55%)") and OKLCH ("oklch(0.701 0.197 43.4)",
 * "oklch(70.1% 0.197 43.4)"). Alpha is ignored. Out-of-gamut OKLCH input is
 * gamut-mapped. Returns null for anything else.
 */
export function parseColor(input: string): RGB | null {
  const s = input.trim()
  const hex = hexToRgb(s)
  if (hex) return hex
  const hsl = s.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i)
  if (hsl) {
    const [h, sat, lig] = [Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100]
    if ([h, sat, lig].some((v) => Number.isNaN(v)) || sat > 1 || lig > 1) return null
    return hslToRgb(h, sat, lig)
  }
  const ok = s.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*[\d.]+%?\s*)?\)$/i)
  if (ok) {
    const l = ok[2] === '%' ? Number(ok[1]) / 100 : Number(ok[1])
    const c = Number(ok[3])
    const h = Number(ok[4])
    if ([l, c, h].some((v) => Number.isNaN(v)) || l > 1) return null
    return oklchToRgb({ l, c, h })
  }
  return null
}

// ---------------------------------------------------------------------------
// OKLab / OKLCH (Björn Ottosson's matrices)
// ---------------------------------------------------------------------------

export function rgbToOklch(rgb: RGB): OKLCH {
  const r = srgbToLinear(rgb.r)
  const g = srgbToLinear(rgb.g)
  const b = srgbToLinear(rgb.b)
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
  return { l: L, c: Math.hypot(A, B), h: wrapHue((Math.atan2(B, A) * 180) / Math.PI) }
}

/** OKLCH → linear sRGB, unclamped (values outside 0–1 mean out of gamut). */
export function oklchToLinear(lch: OKLCH): [number, number, number] {
  const a = lch.c * Math.cos((lch.h * Math.PI) / 180)
  const b = lch.c * Math.sin((lch.h * Math.PI) / 180)
  const l = (lch.l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lch.l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lch.l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

export function isInGamut(lch: OKLCH, eps = 5e-4): boolean {
  return oklchToLinear(lch).every((v) => v >= -eps && v <= 1 + eps)
}

/** Largest chroma that stays inside sRGB at this lightness and hue. */
export function maxChroma(l: number, h: number): number {
  if (l <= 0 || l >= 1) return 0
  let lo = 0
  let hi = 0.4
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (isInGamut({ l, c: mid, h })) lo = mid
    else hi = mid
  }
  return lo
}

/** Keeps lightness and hue, reduces chroma until the color fits sRGB. */
export function gamutMap(lch: OKLCH): OKLCH {
  const l = clamp01(lch.l)
  if (isInGamut({ ...lch, l })) return { ...lch, l }
  return { l, c: Math.min(lch.c, maxChroma(l, lch.h)), h: lch.h }
}

export function oklchToRgb(lch: OKLCH): RGB {
  const [r, g, b] = oklchToLinear(gamutMap(lch)).map((v) => clamp01(linearToSrgb(v)))
  return { r, g, b }
}

// ---------------------------------------------------------------------------
// Contrast
// ---------------------------------------------------------------------------

/** WCAG 2.2 relative luminance. */
export function relativeLuminance(rgb: RGB): number {
  return 0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b)
}

/** WCAG 2.2 contrast ratio, 1–21. Order of arguments does not matter. */
export function contrastRatio(a: RGB, b: RGB): number {
  const x = relativeLuminance(a)
  const y = relativeLuminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Text levels (SC 1.4.3 / 1.4.6). "AA Large" = passes only for large text. */
export function wcagTextLevel(ratio: number): WcagLevel {
  if (ratio >= 7) return 'AAA'
  if (ratio >= 4.5) return 'AA'
  if (ratio >= 3) return 'AA Large'
  return 'Fail'
}

/** Non-text contrast (SC 1.4.11): UI component boundaries, focus indicators. */
export function passesNonText(ratio: number): boolean {
  return ratio >= 3
}

/**
 * Display format. Floors to 2 decimals so a failing 4.499 never shows as
 * "4.50". Always compare the raw ratio, never this string.
 */
export function formatRatio(ratio: number): string {
  return (Math.floor(ratio * 100) / 100).toFixed(2)
}

/**
 * APCA-W3 0.0.98G-4g lightness contrast (Lc). Informational only: it is not
 * part of WCAG 2.2. Positive = dark text on light background.
 */
export function apcaContrast(text: RGB, background: RGB): number {
  const A = {
    trc: 2.4, rCo: 0.2126729, gCo: 0.7151522, bCo: 0.072175,
    normBG: 0.56, normTXT: 0.57, revTXT: 0.62, revBG: 0.65,
    blkThrs: 0.022, blkClmp: 1.414, scale: 1.14, offset: 0.027,
    deltaYmin: 0.0005, loClip: 0.1,
  }
  const y = (c: RGB) => A.rCo * Math.pow(c.r, A.trc) + A.gCo * Math.pow(c.g, A.trc) + A.bCo * Math.pow(c.b, A.trc)
  const soft = (v: number) => (v > A.blkThrs ? v : v + Math.pow(A.blkThrs - v, A.blkClmp))
  const txtY = soft(y(text))
  const bgY = soft(y(background))
  if (Math.abs(bgY - txtY) < A.deltaYmin) return 0
  if (bgY > txtY) {
    const sapc = (Math.pow(bgY, A.normBG) - Math.pow(txtY, A.normTXT)) * A.scale
    return sapc < A.loClip ? 0 : (sapc - A.offset) * 100
  }
  const sapc = (Math.pow(bgY, A.revBG) - Math.pow(txtY, A.revTXT)) * A.scale
  return sapc > -A.loClip ? 0 : (sapc + A.offset) * 100
}

const WHITE: RGB = { r: 1, g: 1, b: 1 }
const BLACK: RGB = { r: 0, g: 0, b: 0 }

// ---------------------------------------------------------------------------
// Scale generation
// ---------------------------------------------------------------------------

export type NamingPreset = '50-950' | '100s' | 'index'
export type LightnessCurve = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out'
export type ChromaCurve = 'smooth' | 'linear' | 'flat'

export interface StepOverride {
  l?: number
  c?: number
  h?: number
}

export interface ScaleParams {
  /** Any format parseColor() accepts. */
  source: string
  /** Number of steps, 3–20. */
  steps: number
  naming: NamingPreset | string[]
  /** 'pin' keeps the exact source color on one step; 'hue' only uses its hue/chroma. */
  pinMode: 'pin' | 'hue'
  /** 'auto' = step with the closest lightness, or a step index. */
  pinStep: 'auto' | number
  lightness: { max: number; min: number; curve: LightnessCurve }
  /** peak defaults to the source chroma; floor is the minimum share of peak kept at the ends. */
  chroma: { curve: ChromaCurve; peak?: number; floor: number }
  /** Total hue rotation in degrees from the lightest to the darkest step. The pinned step keeps the source hue. */
  hueShift: number
  /** Per-step overrides by index, applied after the curves. */
  overrides?: Record<number, StepOverride>
}

export const DEFAULT_SCALE_PARAMS: Omit<ScaleParams, 'source'> = {
  steps: 11,
  naming: '50-950',
  pinMode: 'pin',
  pinStep: 'auto',
  lightness: { max: 0.975, min: 0.24, curve: 'linear' },
  chroma: { curve: 'smooth', floor: 0.12 },
  hueShift: 0,
}

export interface ScaleStep {
  index: number
  name: string
  oklch: OKLCH
  /** Chroma the curve asked for, before gamut mapping. */
  requestedChroma: number
  /** Max in-gamut chroma at this step's L and H (for the sRGB-limit area in the chroma graph). */
  maxChroma: number
  rgb: RGB
  hex: string
  pinned: boolean
  gamutMapped: boolean
  overridden: boolean
  onWhite: number
  onBlack: number
  levelOnWhite: WcagLevel
  levelOnBlack: WcagLevel
}

export type ScaleWarningCode = 'SOURCE_ACHROMATIC' | 'SOURCE_OUTSIDE_LIGHTNESS_RANGE' | 'NAMING_FALLBACK'

export interface ScaleResult {
  steps: ScaleStep[]
  source: { rgb: RGB; hex: string; oklch: OKLCH }
  pinIndex: number | null
  warnings: { code: ScaleWarningCode; message: string }[]
}

const EASE: Record<LightnessCurve, (t: number) => number> = {
  linear: (t) => t,
  'ease-in': (t) => Math.pow(t, 1.4),
  'ease-out': (t) => 1 - Math.pow(1 - t, 1.4),
  'ease-in-out': (t) => t * t * (3 - 2 * t),
}

/** '50-950' only fits 11 steps; other counts fall back to '100s'. */
export function stepNames(n: number, naming: NamingPreset | string[]): string[] {
  if (Array.isArray(naming)) {
    if (naming.length !== n) throw new Error(`Custom naming has ${naming.length} names for ${n} steps`)
    return naming
  }
  if (naming === '50-950' && n === 11) return ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']
  if (naming === 'index') return Array.from({ length: n }, (_, i) => String(i + 1))
  return Array.from({ length: n }, (_, i) => String((i + 1) * 100))
}

export function generateScale(params: ScaleParams): ScaleResult {
  const srcRgb = parseColor(params.source)
  if (!srcRgb) throw new Error(`Invalid source color: ${params.source}`)
  const src = rgbToOklch(srcRgb)
  const n = Math.round(clamp(params.steps, 3, 20))
  const warnings: ScaleResult['warnings'] = []
  if (src.c < 0.02) warnings.push({ code: 'SOURCE_ACHROMATIC', message: 'The source is nearly gray, so its hue is unreliable. Set the hue by hand.' })
  if (params.naming === '50-950' && n !== 11) warnings.push({ code: 'NAMING_FALLBACK', message: '50–950 naming needs 11 steps; using 100, 200, … instead.' })
  const names = stepNames(n, params.naming)

  const { max: Lmax, min: Lmin, curve } = params.lightness
  const ease = EASE[curve]
  const t = (i: number) => i / (n - 1)
  const base = Array.from({ length: n }, (_, i) => Lmax - (Lmax - Lmin) * ease(t(i)))
  const nearest = base.reduce((best, L, i) => (Math.abs(L - src.l) < Math.abs(base[best] - src.l) ? i : best), 0)

  let k: number | null = null
  let top = Lmax
  let bottom = Lmin
  let L = base.slice()
  if (params.pinMode === 'pin') {
    k = params.pinStep === 'auto' ? nearest : Math.round(clamp(params.pinStep, 0, n - 1))
    // Keep the scale monotonic when the source sits outside the lightness range.
    if (src.l > Lmax - 1e-6 && k > 0) { top = Math.min(0.995, src.l + 0.01 * k); warnings.push({ code: 'SOURCE_OUTSIDE_LIGHTNESS_RANGE', message: 'The source is lighter than the lightest step; the range was stretched.' }) }
    if (src.l < Lmin + 1e-6 && k < n - 1) { bottom = Math.max(0.02, src.l - 0.01 * (n - 1 - k)); warnings.push({ code: 'SOURCE_OUTSIDE_LIGHTNESS_RANGE', message: 'The source is darker than the darkest step; the range was stretched.' }) }
    const kk = k
    L = base.map((b, i) => {
      if (i === kk) return src.l
      if (i < kk) return top - (top - src.l) * ((Lmax - b) / (Lmax - base[kk]))
      return src.l - (src.l - bottom) * ((base[kk] - b) / (base[kk] - Lmin))
    })
  }

  const peak = params.chroma.peak ?? src.c
  const floor = clamp01(params.chroma.floor)
  const shape = (d: number) => {
    if (params.chroma.curve === 'flat') return 1
    if (params.chroma.curve === 'linear') return Math.max(floor, 1 - (1 - floor) * Math.abs(d))
    return Math.max(floor, 1 - (1 - floor) * d * d)
  }
  const refT = t(k ?? nearest)

  const steps: ScaleStep[] = L.map((l, i) => {
    const span = l > src.l ? top - src.l : src.l - bottom
    const d = span > 1e-9 ? (l - src.l) / span : 0
    let target: OKLCH = { l, c: peak * shape(d), h: wrapHue(src.h + params.hueShift * (t(i) - refT)) }
    const ov = params.overrides?.[i]
    const overridden = !!ov && (ov.l !== undefined || ov.c !== undefined || ov.h !== undefined)
    if (ov) target = { l: ov.l ?? target.l, c: ov.c ?? target.c, h: ov.h ?? target.h }
    const pinned = i === k && !overridden
    const mc = maxChroma(target.l, target.h)
    const oklch: OKLCH = pinned ? src : { l: target.l, c: Math.min(target.c, mc), h: target.h }
    const rgb = pinned ? { ...srcRgb } : oklchToRgb(oklch)
    const onWhite = contrastRatio(rgb, WHITE)
    const onBlack = contrastRatio(rgb, BLACK)
    return {
      index: i,
      name: names[i],
      oklch,
      requestedChroma: pinned ? src.c : target.c,
      maxChroma: mc,
      rgb,
      hex: rgbToHex(rgb),
      pinned,
      gamutMapped: !pinned && target.c > mc + 1e-4,
      overridden,
      onWhite,
      onBlack,
      levelOnWhite: wcagTextLevel(onWhite),
      levelOnBlack: wcagTextLevel(onBlack),
    }
  })

  return { steps, source: { rgb: srcRgb, hex: rgbToHex(srcRgb), oklch: src }, pinIndex: k, warnings }
}

// ---------------------------------------------------------------------------
// Fitting a scale to existing colors (v0.4 import)
// ---------------------------------------------------------------------------

/** Distance in OKLab, ×100 (1 ≈ a just-noticeable difference). */
export function deltaEOk(a: OKLCH, b: OKLCH): number {
  const ar = (a.h * Math.PI) / 180
  const br = (b.h * Math.PI) / 180
  const da = a.c * Math.cos(ar) - b.c * Math.cos(br)
  const db = a.c * Math.sin(ar) - b.c * Math.sin(br)
  return Math.hypot(a.l - b.l, da, db) * 100
}

export interface FitResult {
  params: ScaleParams
  /** Largest difference between the fitted curves and the colors, before step overrides (ΔE OK ×100). */
  curveError: number
  /** Steps kept exactly as given with a step override (the curves alone don't give the same hex). */
  adjusted: number
}

const LIGHTNESS_CURVES: LightnessCurve[] = ['linear', 'ease-in', 'ease-out', 'ease-in-out']
const CHROMA_CURVES: ChromaCurve[] = ['smooth', 'linear', 'flat']
const FLOORS = [0, 0.05, 0.1, 0.12, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8]

/**
 * Scale params that reproduce existing colors (3–20, lightest first): curve presets with the
 * smallest error, pinned on the most saturated color, then a step override wherever the curves
 * don't give the same hex, so the scale matches the colors exactly.
 */
export function fitScale(colors: { name: string; hex: string }[]): FitResult {
  if (colors.length < 3 || colors.length > 20) throw new Error(`fitScale needs 3–20 colors, got ${colors.length}`)
  const rgbs = colors.map((c) => {
    const rgb = parseColor(c.hex)
    if (!rgb) throw new Error(`Invalid color: ${c.hex}`)
    return rgb
  })
  const hexes = rgbs.map(rgbToHex)
  const oks = rgbs.map(rgbToOklch)
  const n = oks.length
  const names = colors.map((c) => c.name)
  const preset = stepNames(11, '50-950')
  const naming: ScaleParams['naming'] = n === 11 && names.every((x, i) => x === preset[i]) ? '50-950' : names

  const chromatic = oks.some((o) => o.c >= 0.02)
  const k = chromatic ? oks.reduce((best, o, i) => (o.c > oks[best].c ? i : best), 0) : Math.floor((n - 1) / 2)
  const src = oks[k]
  const t = (i: number): number => i / (n - 1)
  // Hue shift: least squares on hue differences from the source, weighted by chroma (gray steps have no reliable hue).
  let num = 0
  let den = 0
  if (chromatic) {
    oks.forEach((o, i) => {
      const w = Math.min(1, o.c / 0.05)
      const x = t(i) - t(k)
      num += w * hueDelta(src.h, o.h) * x
      den += w * x * x
    })
  }
  const hueShift = den > 1e-9 ? Math.round((num / den) * 10) / 10 : 0

  const base: Omit<ScaleParams, 'lightness' | 'chroma'> = { source: hexes[k], steps: n, naming, pinMode: 'pin', pinStep: k, hueShift }
  let best: { params: ScaleParams; error: number } | null = null
  for (const curve of LIGHTNESS_CURVES) {
    for (const cc of CHROMA_CURVES) {
      for (const floor of cc === 'flat' ? [0] : FLOORS) {
        const params: ScaleParams = { ...base, lightness: { max: oks[0].l, min: oks[n - 1].l, curve }, chroma: { curve: cc, floor } }
        const steps = generateScale(params).steps
        const error = steps.reduce((sum, st, i) => sum + deltaEOk(st.oklch, oks[i]) ** 2, 0)
        if (!best || error < best.error) best = { params, error }
      }
    }
  }
  if (!best) throw new Error('fitScale found no candidate')
  const fitted = generateScale(best.params).steps
  const curveError = Math.max(...fitted.map((st, i) => deltaEOk(st.oklch, oks[i])))
  const overrides: Record<number, StepOverride> = {}
  fitted.forEach((st, i) => {
    if (st.hex !== hexes[i]) overrides[i] = { l: oks[i].l, c: oks[i].c, h: oks[i].h }
  })
  const params: ScaleParams = Object.keys(overrides).length > 0 ? { ...best.params, overrides } : best.params
  return { params, curveError, adjusted: Object.keys(overrides).length }
}

/** Convenience: a scale from an OKLCH source with default params. */
export function scaleFromOklch(source: OKLCH, overrides: Partial<Omit<ScaleParams, 'source'>> = {}): ScaleResult {
  return generateScale({ ...DEFAULT_SCALE_PARAMS, ...overrides, source: rgbToHex(oklchToRgb(source)) })
}

// ---------------------------------------------------------------------------
// Suggestions for extra scales (Add scales popover)
// ---------------------------------------------------------------------------

export const STATUS_DEFAULTS: Record<'success' | 'warning' | 'critical' | 'info', OKLCH> = {
  success: { l: 0.62, c: 0.15, h: 150 },
  warning: { l: 0.75, c: 0.16, h: 80 },
  critical: { l: 0.6, c: 0.2, h: 27 },
  /** A plain blue (v0.3). Optional in the color system. */
  info: { l: 0.6, c: 0.15, h: 250 },
}
export const NEUTRAL_CHROMA = 0.012
export const MIN_STATUS_HUE_GAP = 20

/** Signed shortest difference b − a in degrees, −180…180. */
export function hueDelta(a: number, b: number): number {
  return ((b - a + 540) % 360) - 180
}

/**
 * Color names for an OKLCH hue, the plain name first, then finer names of the same family
 * (used when the plain one is taken). Primitives are named by color; role names such as
 * success or critical are kept for the semantic variables (v0.3).
 */
const HUE_NAMES: [number, string[]][] = [
  [12, ['rose', 'raspberry', 'ruby']],
  [40, ['red', 'crimson', 'scarlet', 'cherry']],
  [65, ['orange', 'tangerine', 'coral']],
  [88, ['amber', 'gold', 'honey']],
  [110, ['yellow', 'lemon', 'mustard']],
  [135, ['lime', 'chartreuse', 'pear']],
  [165, ['green', 'emerald', 'jade', 'forest']],
  [195, ['teal', 'aqua', 'lagoon']],
  [225, ['cyan', 'turquoise', 'aquamarine']],
  [245, ['sky', 'azure', 'cerulean']],
  [270, ['blue', 'cobalt', 'sapphire', 'royal']],
  [290, ['indigo', 'iris', 'ultramarine']],
  [310, ['violet', 'lavender', 'amethyst']],
  [330, ['purple', 'plum', 'grape']],
  [350, ['magenta', 'fuchsia', 'orchid']],
  [360, ['pink', 'blush', 'flamingo']],
]

/** Candidate names for a hue in degrees: the plain color name first, then finer ones. */
export function hueNames(h: number): string[] {
  const hue = wrapHue(h)
  const found = HUE_NAMES.find(([end]) => hue < end)
  return [...(found ? found[1] : HUE_NAMES[0][1])]
}

/** The slot a suggestion is meant for in the color system. */
export type SuggestionRole = 'neutral' | 'success' | 'warning' | 'critical' | 'info'

export interface ScaleSuggestion {
  /** Scale (and primitive) name: "neutral", a color name for status scales, or the harmony name. */
  name: string
  /** For neutral and status suggestions: the role it fills. Harmony suggestions have none. */
  role?: SuggestionRole
  kind: 'neutral' | 'status' | 'harmony'
  source: OKLCH
  hex: string
  selectedByDefault: boolean
  warning?: { code: 'HUE_TOO_CLOSE_TO_BRAND'; message: string; suggestedHue: number }
}

export function suggestScales(brand: OKLCH): ScaleSuggestion[] {
  const make = (name: string, kind: ScaleSuggestion['kind'], src: OKLCH, selected: boolean, role?: SuggestionRole): ScaleSuggestion => ({
    name, ...(role ? { role } : {}), kind, source: src, hex: rgbToHex(oklchToRgb(src)), selectedByDefault: selected,
  })
  const out: ScaleSuggestion[] = [make('neutral', 'neutral', { l: 0.62, c: NEUTRAL_CHROMA, h: Math.round(brand.h) }, true, 'neutral')]
  for (const [role, src] of Object.entries(STATUS_DEFAULTS) as [keyof typeof STATUS_DEFAULTS, OKLCH][]) {
    const name = role
    // Status scales are named by color (green, amber, red, blue); the role stays for the semantic variables.
    // info is optional in the color system (v0.3), so it's offered but not ticked.
    const s = make(hueNames(src.h)[0], 'status', src, role !== 'info', role)
    const gap = hueDelta(brand.h, src.h)
    if (Math.abs(gap) < MIN_STATUS_HUE_GAP && brand.c >= 0.04) {
      const dir = gap === 0 ? -1 : Math.sign(gap)
      let hue = Math.round(wrapHue(brand.h + dir * 25) / 5) * 5
      while (Math.abs(hueDelta(brand.h, hue)) < MIN_STATUS_HUE_GAP) hue = wrapHue(hue + dir * 5)
      s.warning = {
        code: 'HUE_TOO_CLOSE_TO_BRAND',
        message: `${name} is ${Math.round(Math.abs(gap))}° from brand`,
        suggestedHue: hue,
      }
    }
    out.push(s)
  }
  const harmony: [string, number][] = [['complementary', 180], ['analogous-a', -30], ['analogous-b', 30], ['triadic-a', 120], ['triadic-b', -120]]
  for (const [name, dh] of harmony) out.push(make(name, 'harmony', { l: brand.l, c: brand.c, h: wrapHue(brand.h + dh) }, false))
  return out
}

// ---------------------------------------------------------------------------
// Semantic roles (color system) with auto-pick
// ---------------------------------------------------------------------------

/**
 * Step indices refer to the 11-step template and are remapped for other step counts,
 * unless `exact` is set (a step picked by hand on the actual scale).
 */
export type ColorRef = { scale: string; step: number; exact?: boolean } | 'white' | 'black'

export interface ModeRule {
  surface: ColorRef
  ink: ColorRef
  /** If the pair is below minRatio, move this part one step at a time in this direction. */
  adjust?: { part: 'surface' | 'ink'; direction: 1 | -1 }
}

export interface RoleSpec {
  name: string
  group: 'surfaces' | 'brand' | 'status' | 'lines' | 'custom'
  /** 'pair' = surface + text; 'line' = a border/ring (ink) on a background (surface). */
  kind: 'pair' | 'line'
  /** 4.5 for text, 3 for UI boundaries and focus (SC 1.4.11), 0 for decorative lines. */
  minRatio: number
  light: ModeRule
  dark: ModeRule
}

const R = (scale: string, step: number): ColorRef => ({ scale, step })

export const DEFAULT_ROLES: RoleSpec[] = [
  { name: 'background', group: 'surfaces', kind: 'pair', minRatio: 4.5, light: { surface: R('neutral', 0), ink: R('neutral', 10) }, dark: { surface: R('neutral', 10), ink: R('neutral', 0) } },
  { name: 'card', group: 'surfaces', kind: 'pair', minRatio: 4.5, light: { surface: 'white', ink: R('neutral', 10) }, dark: { surface: R('neutral', 9), ink: R('neutral', 0) } },
  { name: 'muted', group: 'surfaces', kind: 'pair', minRatio: 4.5, light: { surface: R('neutral', 1), ink: R('neutral', 6), adjust: { part: 'ink', direction: 1 } }, dark: { surface: R('neutral', 8), ink: R('neutral', 4), adjust: { part: 'ink', direction: -1 } } },
  { name: 'brand', group: 'brand', kind: 'pair', minRatio: 4.5, light: { surface: R('brand', 4), ink: R('brand', 10), adjust: { part: 'ink', direction: 1 } }, dark: { surface: R('brand', 4), ink: R('brand', 10), adjust: { part: 'ink', direction: 1 } } },
  { name: 'brand-subtle', group: 'brand', kind: 'pair', minRatio: 4.5, light: { surface: R('brand', 1), ink: R('brand', 8), adjust: { part: 'ink', direction: 1 } }, dark: { surface: R('brand', 9), ink: R('brand', 2), adjust: { part: 'ink', direction: -1 } } },
  { name: 'link', group: 'brand', kind: 'pair', minRatio: 4.5, light: { surface: 'white', ink: R('brand', 6), adjust: { part: 'ink', direction: 1 } }, dark: { surface: R('neutral', 9), ink: R('brand', 4), adjust: { part: 'ink', direction: -1 } } },
  { name: 'success', group: 'status', kind: 'pair', minRatio: 4.5, light: { surface: R('success', 6), ink: R('success', 0), adjust: { part: 'surface', direction: 1 } }, dark: { surface: R('success', 4), ink: R('success', 10), adjust: { part: 'surface', direction: -1 } } },
  { name: 'warning', group: 'status', kind: 'pair', minRatio: 4.5, light: { surface: R('warning', 3), ink: R('warning', 10), adjust: { part: 'surface', direction: -1 } }, dark: { surface: R('warning', 4), ink: R('warning', 10), adjust: { part: 'surface', direction: -1 } } },
  { name: 'critical', group: 'status', kind: 'pair', minRatio: 4.5, light: { surface: R('critical', 6), ink: R('critical', 0), adjust: { part: 'surface', direction: 1 } }, dark: { surface: R('critical', 4), ink: R('critical', 10), adjust: { part: 'surface', direction: -1 } } },
  { name: 'border', group: 'lines', kind: 'line', minRatio: 0, light: { surface: 'white', ink: R('neutral', 2) }, dark: { surface: R('neutral', 9), ink: R('neutral', 8) } },
  { name: 'input', group: 'lines', kind: 'line', minRatio: 3, light: { surface: 'white', ink: R('neutral', 4), adjust: { part: 'ink', direction: 1 } }, dark: { surface: R('neutral', 9), ink: R('neutral', 6), adjust: { part: 'ink', direction: -1 } } },
  { name: 'ring', group: 'lines', kind: 'line', minRatio: 3, light: { surface: R('neutral', 0), ink: R('brand', 4), adjust: { part: 'ink', direction: 1 } }, dark: { surface: R('neutral', 10), ink: R('brand', 4), adjust: { part: 'ink', direction: -1 } } },
]

/** The optional info role (v0.3): like success, on an "info" scale. Not in DEFAULT_ROLES, so resolving the defaults never needs that scale. */
export const INFO_ROLE: RoleSpec = {
  name: 'info',
  group: 'status',
  kind: 'pair',
  minRatio: 4.5,
  light: { surface: R('info', 6), ink: R('info', 0), adjust: { part: 'surface', direction: 1 } },
  dark: { surface: R('info', 4), ink: R('info', 10), adjust: { part: 'surface', direction: -1 } },
}

export interface ResolvedColor {
  ref: ColorRef
  /** e.g. "brand/400" or "white" */
  label: string
  rgb: RGB
  hex: string
}

export interface ResolvedMode {
  surface: ResolvedColor
  ink: ResolvedColor
  ratio: number
  passes: boolean
  /** Text level for pairs; for lines 'Pass' / 'Fail' / 'Decorative'. */
  level: WcagLevel | 'Pass' | 'Fail' | 'Decorative'
  adjusted: null | { part: 'surface' | 'ink'; from: string; to: string; ratioBefore: number }
}

export interface ResolvedRole {
  spec: RoleSpec
  light: ResolvedMode
  dark: ResolvedMode
}

/** Maps an index on the 11-step template to an index on an n-step scale. */
export function mapTemplateStep(step: number, n: number): number {
  return Math.round((step * (n - 1)) / 10)
}

/**
 * `scales` is keyed by the names the roles use (brand, neutral, success, warning, critical).
 * `labels` optionally maps those keys to the names shown in labels (e.g. critical → "destructive").
 */
export function resolveRole(spec: RoleSpec, scales: Record<string, ScaleStep[]>, labels: Record<string, string> = {}): ResolvedRole {
  const get = (ref: ColorRef, offset = 0): ResolvedColor | null => {
    if (ref === 'white') return { ref, label: 'white', rgb: WHITE, hex: '#FFFFFF' }
    if (ref === 'black') return { ref, label: 'black', rgb: BLACK, hex: '#000000' }
    const sc = scales[ref.scale]
    if (!sc) throw new Error(`Missing scale "${ref.scale}" for role "${spec.name}"`)
    const i = (ref.exact ? ref.step : mapTemplateStep(ref.step, sc.length)) + offset
    if (i < 0 || i >= sc.length) return null
    const st = sc[i]
    return { ref: { scale: ref.scale, step: i, exact: true }, label: `${labels[ref.scale] ?? ref.scale}/${st.name}`, rgb: st.rgb, hex: st.hex }
  }
  const resolveMode = (rule: ModeRule): ResolvedMode => {
    const s0 = get(rule.surface)
    const i0 = get(rule.ink)
    if (!s0 || !i0) throw new Error(`Role "${spec.name}" points to a step that does not exist`)
    let surface = s0
    let ink = i0
    const ratio0 = contrastRatio(surface.rgb, ink.rgb)
    let ratio = ratio0
    let adjusted: ResolvedMode['adjusted'] = null
    if (rule.adjust && ratio < spec.minRatio) {
      const { part, direction } = rule.adjust
      const from = part === 'surface' ? surface.label : ink.label
      for (let o = direction; ; o += direction) {
        const next = get(part === 'surface' ? rule.surface : rule.ink, o)
        if (!next) break
        if (part === 'surface') surface = next
        else ink = next
        ratio = contrastRatio(surface.rgb, ink.rgb)
        if (ratio >= spec.minRatio) break
      }
      const to = part === 'surface' ? surface.label : ink.label
      if (to !== from) adjusted = { part, from, to, ratioBefore: ratio0 }
    }
    const passes = ratio >= spec.minRatio
    const level: ResolvedMode['level'] =
      spec.kind === 'pair' ? wcagTextLevel(ratio) : spec.minRatio === 0 ? 'Decorative' : passes ? 'Pass' : 'Fail'
    return { surface, ink, ratio, passes, level, adjusted }
  }
  return { spec, light: resolveMode(spec.light), dark: resolveMode(spec.dark) }
}

export function resolveRoles(scales: Record<string, ScaleStep[]>, roles: RoleSpec[] = DEFAULT_ROLES, labels: Record<string, string> = {}): ResolvedRole[] {
  return roles.map((r) => resolveRole(r, scales, labels))
}

// ---------------------------------------------------------------------------
// Naming helpers for variables
// ---------------------------------------------------------------------------

/** pattern like "color/{scale}/{step}" */
export function variableName(pattern: string, scale: string, step: string): string {
  return pattern.split('{scale}').join(scale).split('{step}').join(step)
}

/** "color/brand/50" → "var(--color-brand-50)" (Figma WEB code syntax) */
export function webCodeSyntax(variablePath: string): string {
  return `var(--${variablePath.replace(/\//g, '-').replace(/\s+/g, '-').toLowerCase()})`
}

/** Figma variable COLOR value. */
export function toFigmaColor(rgb: RGB): { r: number; g: number; b: number; a: number } {
  return { r: rgb.r, g: rgb.g, b: rgb.b, a: 1 }
}

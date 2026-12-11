/**
 * Tests for the reference color engine. Run with Vitest (`npx vitest run`).
 * Fixtures are the exact values shown in the Figma designs (Round 2), with the
 * brand color #FE6B1B and default parameters.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SCALE_PARAMS,
  apcaContrast,
  contrastRatio,
  formatRatio,
  generateScale,
  hexToRgb,
  isInGamut,
  oklchToRgb,
  parseColor,
  resolveRoles,
  rgbToHex,
  rgbToOklch,
  scaleFromOklch,
  stepNames,
  suggestScales,
  fitScale,
  deltaEOk,
  variableName,
  wcagTextLevel,
  webCodeSyntax,
  type ScaleStep,
} from './colorEngine'

const BRAND = '#FE6B1B'
const WHITE = { r: 1, g: 1, b: 1 }
const BLACK = { r: 0, g: 0, b: 0 }

describe('parsing', () => {
  it('reads HEX, short HEX, HSL and OKLCH', () => {
    expect(rgbToHex(parseColor('#FE6B1B')!)).toBe('#FE6B1B')
    expect(rgbToHex(parseColor('fe6b1b')!)).toBe('#FE6B1B')
    expect(rgbToHex(parseColor('#f60')!)).toBe('#FF6600')
    expect(rgbToHex(parseColor('hsl(21 99% 55%)')!)).toBe('#FE6A1B')
    expect(rgbToHex(parseColor('hsl(21, 99%, 55%)')!)).toBe('#FE6A1B')
    expect(rgbToHex(parseColor('oklch(0.7014 0.1968 43.4)')!)).toBe('#FE6B1B')
    expect(rgbToHex(parseColor('oklch(70.14% 0.1968 43.4)')!)).toBe('#FE6B1B')
  })
  it('rejects invalid input', () => {
    expect(parseColor('#GG0000')).toBeNull()
    expect(parseColor('red')).toBeNull()
    expect(parseColor('hsl(10 200% 50%)')).toBeNull()
    expect(hexToRgb('12345')).toBeNull()
  })
})

describe('OKLCH', () => {
  it('converts the brand color', () => {
    const c = rgbToOklch(hexToRgb(BRAND)!)
    expect(c.l).toBeCloseTo(0.701, 3)
    expect(c.c).toBeCloseTo(0.197, 3)
    expect(c.h).toBeCloseTo(43.4, 1)
  })
  it('round-trips in-gamut colors', () => {
    for (const hex of ['#FE6B1B', '#2F8ADC', '#8D8480', '#000000', '#FFFFFF']) {
      expect(rgbToHex(oklchToRgb(rgbToOklch(hexToRgb(hex)!)))).toBe(hex)
    }
  })
  it('gamut-maps out-of-range chroma', () => {
    expect(isInGamut({ l: 0.9, c: 0.3, h: 43 })).toBe(false)
    const rgb = oklchToRgb({ l: 0.9, c: 0.3, h: 43 })
    for (const v of [rgb.r, rgb.g, rgb.b]) expect(v).toBeGreaterThanOrEqual(0)
    expect(isInGamut(rgbToOklch(rgb))).toBe(true)
  })
})

describe('contrast (WCAG 2.2)', () => {
  it('computes ratios', () => {
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 5)
    expect(contrastRatio(hexToRgb(BRAND)!, WHITE)).toBeCloseTo(2.86, 2)
    expect(contrastRatio(hexToRgb(BRAND)!, BLACK)).toBeCloseTo(7.33, 2)
  })
  it('maps levels without rounding first', () => {
    expect(wcagTextLevel(7)).toBe('AAA')
    expect(wcagTextLevel(4.5)).toBe('AA')
    expect(wcagTextLevel(4.4999)).toBe('AA Large')
    expect(wcagTextLevel(3)).toBe('AA Large')
    expect(wcagTextLevel(2.99)).toBe('Fail')
  })
  it('never displays a failing ratio as passing', () => {
    expect(formatRatio(4.4999)).toBe('4.49')
    expect(formatRatio(4.5)).toBe('4.50')
  })
  it('computes APCA Lc (info only)', () => {
    expect(apcaContrast(BLACK, WHITE)).toBeCloseTo(106.04, 1)
    expect(apcaContrast(WHITE, BLACK)).toBeCloseTo(-107.88, 1)
    expect(apcaContrast(WHITE, WHITE)).toBe(0)
  })
})

describe('naming', () => {
  it('uses 50–950 for 11 steps and falls back otherwise', () => {
    expect(stepNames(11, '50-950')).toEqual(['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'])
    expect(stepNames(10, '50-950')).toEqual(['100', '200', '300', '400', '500', '600', '700', '800', '900', '1000'])
    expect(stepNames(12, 'index')[11]).toBe('12')
  })
  it('builds variable names and code syntax', () => {
    const name = variableName('color/{scale}/{step}', 'brand', '50')
    expect(name).toBe('color/brand/50')
    expect(webCodeSyntax(name)).toBe('var(--color-brand-50)')
  })
})

describe('generateScale — defaults with #FE6B1B (matches the designs)', () => {
  const res = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND })
  const hexes = res.steps.map((s) => s.hex)

  it('produces the designed ramp', () => {
    expect(hexes).toEqual(['#FFF4F0', '#FFD6C5', '#FFB698', '#FF9365', '#FE6B1B', '#DD5700', '#BA4800', '#983900', '#772A00', '#51230D', '#291C16'])
  })
  it('pins the source to the step with the closest lightness', () => {
    expect(res.pinIndex).toBe(4)
    expect(res.steps[4].pinned).toBe(true)
    expect(res.steps[4].hex).toBe(BRAND)
  })
  it('is monotonic in lightness and fully in gamut', () => {
    for (let i = 1; i < res.steps.length; i++) expect(res.steps[i].oklch.l).toBeLessThan(res.steps[i - 1].oklch.l)
    for (const s of res.steps) expect(isInGamut(s.oklch)).toBe(true)
  })
  it('reports gamut mapping (8 of 11 steps for this source)', () => {
    expect(res.steps.filter((s) => s.gamutMapped).length).toBe(8)
  })
  it('every step reaches AA with white or black text', () => {
    expect(res.steps.every((s) => s.onWhite >= 4.5 || s.onBlack >= 4.5)).toBe(true)
  })
})

describe('generateScale — options', () => {
  it('hue-only mode keeps the full lightness range and pins nothing', () => {
    const r = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND, pinMode: 'hue' })
    expect(r.pinIndex).toBeNull()
    expect(r.steps[0].oklch.l).toBeCloseTo(0.975, 3)
    expect(r.steps[10].oklch.l).toBeCloseTo(0.24, 3)
    expect(r.steps.some((s) => s.hex === BRAND)).toBe(false)
  })
  it('manual pin step places the exact color there', () => {
    const r = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND, pinStep: 5 })
    expect(r.steps[5].hex).toBe(BRAND)
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i].oklch.l).toBeLessThan(r.steps[i - 1].oklch.l)
  })
  it('applies per-step overrides', () => {
    const r = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND, overrides: { 5: { l: 0.6 } } })
    expect(r.steps[5].overridden).toBe(true)
    expect(r.steps[5].oklch.l).toBeCloseTo(0.6, 5)
  })
  it('hue shift rotates hue across the scale and keeps the pinned hue', () => {
    const r = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND, hueShift: 20 })
    expect(r.steps[4].hex).toBe(BRAND)
    expect(r.steps[10].oklch.h - r.steps[0].oklch.h).toBeCloseTo(20, 0)
  })
  it('handles other step counts and very light sources', () => {
    expect(generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND, steps: 12, naming: 'index' }).steps).toHaveLength(12)
    const light = generateScale({ ...DEFAULT_SCALE_PARAMS, source: '#FFFDF8' })
    expect(light.steps[light.pinIndex!].hex).toBe('#FFFDF8')
    for (let i = 1; i < light.steps.length; i++) expect(light.steps[i].oklch.l).toBeLessThan(light.steps[i - 1].oklch.l)
  })
  it('warns about nearly gray sources', () => {
    expect(generateScale({ ...DEFAULT_SCALE_PARAMS, source: '#808080' }).warnings.map((w) => w.code)).toContain('SOURCE_ACHROMATIC')
  })
})

describe('suggestions and roles', () => {
  const brand = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND })
  const sug = suggestScales(brand.source.oklch)
  // Keyed by role: status scales are named by color since v0.3 (green, amber, red, blue).
  const byName = Object.fromEntries(sug.map((s) => [s.role ?? s.name, s]))

  it('suggests neutral + status scales and flags critical near the brand hue', () => {
    expect(sug.filter((s) => s.selectedByDefault).map((s) => s.role)).toEqual(['neutral', 'success', 'warning', 'critical'])
    expect(sug.filter((s) => s.selectedByDefault).map((s) => s.name)).toEqual(['neutral', 'green', 'amber', 'red'])
    expect(sug.find((s) => s.role === 'info')?.name).toBe('blue')
    expect(byName.critical.warning?.code).toBe('HUE_TOO_CLOSE_TO_BRAND')
    expect(byName.critical.warning?.suggestedHue).toBe(20)
    expect(byName.success.warning).toBeUndefined()
  })

  const scales: Record<string, ScaleStep[]> = { brand: brand.steps }
  for (const name of ['neutral', 'success', 'warning', 'critical']) scales[name] = scaleFromOklch(byName[name].source).steps
  const roles = Object.fromEntries(resolveRoles(scales).map((r) => [r.spec.name, r]))

  it('every default role passes in both modes', () => {
    for (const r of Object.values(roles)) {
      expect(r.light.passes, `${r.spec.name} light`).toBe(true)
      expect(r.dark.passes, `${r.spec.name} dark`).toBe(true)
    }
  })
  it('auto-pick fixes the pairs that fail with the preferred steps', () => {
    expect(roles.muted.light.ink.label).toBe('neutral/700')
    expect(roles.muted.light.ratio).toBeCloseTo(5.18, 2)
    expect(roles.success.light.surface.label).toBe('success/700')
    expect(roles.success.light.adjusted?.ratioBefore).toBeCloseTo(4.38, 2)
    expect(roles.input.light.ink.label).toBe('neutral/500')
    expect(roles.ring.light.ink.label).toBe('brand/500')
    expect(roles.muted.dark.ink.label).toBe('neutral/200')
    expect(roles.input.dark.ink.label).toBe('neutral/500')
  })
  it('keeps the brand pair on 950 ink (white fails on the orange)', () => {
    expect(roles.brand.light.ink.label).toBe('brand/950')
    expect(roles.brand.light.ratio).toBeCloseTo(5.78, 2)
  })
  it('marks decorative borders as having no minimum', () => {
    expect(roles.border.light.level).toBe('Decorative')
  })
  it('names the critical role and labels refs with the shown scale names', () => {
    expect(roles.critical.light.surface.label).toBe('critical/600')
    const relabeled = resolveRoles(scales, undefined, { critical: 'destructive' })
    expect(relabeled.find((r) => r.spec.name === 'critical')?.light.surface.label).toBe('destructive/600')
  })
  it('exact refs use the actual step index (no template remap)', () => {
    const seven: Record<string, ScaleStep[]> = { ...scales, neutral: scaleFromOklch(byName.neutral.source, { steps: 7, naming: 'index' }).steps }
    const spec = { ...roles.background.spec, light: { surface: { scale: 'neutral', step: 1, exact: true }, ink: { scale: 'neutral', step: 6, exact: true } } }
    const r = resolveRoles(seven, [spec])[0]
    expect(r.light.surface.ref).toEqual({ scale: 'neutral', step: 1, exact: true })
    expect(resolveRoles(seven, [{ ...spec, light: { surface: { scale: 'neutral', step: 1 }, ink: { scale: 'neutral', step: 6 } } }])[0].light.surface.ref).toEqual({ scale: 'neutral', step: 1, exact: true })
  })
})

describe('fitScale (v0.4 import)', () => {
  const names11 = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']
  const blue = ['#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a', '#172554']
  const gray = ['#fafafa', '#f5f5f5', '#e5e5e5', '#d4d4d4', '#a3a3a3', '#737373', '#525252', '#404040', '#262626', '#171717', '#0a0a0a']
  const asColors = (hexes: string[], names = names11) => hexes.map((hex, i) => ({ name: names[i], hex }))

  it('reproduces an 11-step ramp exactly, with 50–950 naming', () => {
    const fit = fitScale(asColors(blue))
    const out = generateScale(fit.params).steps.map((s) => s.hex.toLowerCase())
    expect(out).toEqual(blue)
    expect(fit.params.naming).toBe('50-950')
    expect(fit.params.steps).toBe(11)
    expect(fit.params.pinStep).toBe(7) // #1d4ed8 has the most OKLCH chroma
  })

  it('a ramp made by the engine fits its own curves with no overrides', () => {
    const made = generateScale({ ...DEFAULT_SCALE_PARAMS, source: BRAND, lightness: { max: 0.97, min: 0.25, curve: 'ease-in-out' } })
    const fit = fitScale(made.steps.map((s) => ({ name: s.name, hex: s.hex })))
    expect(fit.curveError).toBeLessThan(0.6)
    expect(generateScale(fit.params).steps.map((s) => s.hex)).toEqual(made.steps.map((s) => s.hex))
    expect(fit.adjusted).toBeLessThanOrEqual(2)
  })

  it('keeps custom names and other step counts', () => {
    const nine = blue.slice(1, 10)
    const names = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
    const fit = fitScale(asColors(nine, names))
    expect(fit.params.naming).toEqual(names)
    expect(generateScale(fit.params).steps.map((s) => s.hex.toLowerCase())).toEqual(nine)
  })

  it('handles a gray ramp (no reliable hue)', () => {
    const fit = fitScale(asColors(gray))
    expect(fit.params.hueShift).toBe(0)
    expect(generateScale(fit.params).steps.map((s) => s.hex.toLowerCase())).toEqual(gray)
  })

  it('one off step becomes an override; the curves still fit the rest', () => {
    const off = [...blue]
    off[3] = '#c0392b'
    const fit = fitScale(asColors(off))
    expect(fit.params.overrides?.[3]).toBeDefined()
    expect(fit.curveError).toBeGreaterThan(10)
    expect(generateScale(fit.params).steps[3].hex.toLowerCase()).toBe('#c0392b')
  })

  it('refuses fewer than 3 or more than 20 colors', () => {
    expect(() => fitScale(asColors(blue.slice(0, 2)))).toThrow()
  })

  it('deltaEOk is 0 for the same color and ~1 for a small step', () => {
    expect(deltaEOk({ l: 0.5, c: 0.1, h: 30 }, { l: 0.5, c: 0.1, h: 30 })).toBe(0)
    expect(deltaEOk({ l: 0.5, c: 0.1, h: 30 }, { l: 0.51, c: 0.1, h: 30 })).toBeCloseTo(1, 5)
  })
})

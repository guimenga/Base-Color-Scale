import { describe, expect, it } from 'vitest'

import { generateScale, hexToRgb } from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'
import { colorInputText, formatRatio1, pickInk } from './format'
import { uniqueName, validateScaleName } from './names'
import {
  applyCurveChange,
  clampLightness,
  effectiveNaming,
  hueShiftForEnd,
  parseCustomNames,
  resetCurve,
  resetStep,
  setLightnessEnd,
  setLocked,
  setOverride,
  setStepCount,
} from './scaleEdits'
import { createScaleConfig, defaultParams, defaultState, migrateState } from './state'

const brand = (): ScaleConfig => createScaleConfig({ id: 'a', name: 'brand', inputFormat: 'hex', params: defaultParams('#FE6B1B') })

describe('scale names', () => {
  it('accepts slugs and rejects everything else', () => {
    expect(validateScaleName('brand', [])).toBeNull()
    expect(validateScaleName('brand-2', [])).toBeNull()
    expect(validateScaleName('', [])).toBe('empty')
    expect(validateScaleName('Brand', [])).toBe('format')
    expect(validateScaleName('brand--x', [])).toBe('format')
    expect(validateScaleName('-brand', [])).toBe('format')
    expect(validateScaleName('my brand', [])).toBe('format')
    expect(validateScaleName('brand', ['brand'])).toBe('taken')
  })
  it('appends -2, -3 … to make names unique', () => {
    expect(uniqueName('brand', [])).toBe('brand')
    expect(uniqueName('brand', ['brand'])).toBe('brand-2')
    expect(uniqueName('brand', ['brand', 'brand-2'])).toBe('brand-3')
  })
})

describe('state migration', () => {
  it('round-trips a valid state', () => {
    const s = defaultState()
    s.scales = [brand()]
    s.activeView = { kind: 'scale', scaleId: 'a' }
    s.scales[0].params.overrides = { 5: { l: 0.6 } }
    s.scales[0].lockedSteps = [5]
    s.output.variables.scaleIds = ['a']
    const back = migrateState(JSON.stringify(s))
    expect(back).toEqual(s)
  })
  it('returns null for unreadable or unknown versions', () => {
    expect(migrateState('{oops')).toBeNull()
    expect(migrateState(JSON.stringify({ version: 2, scales: [] }))).toBeNull()
    expect(migrateState('null')).toBeNull()
  })
  it('drops invalid scales and repairs the active view', () => {
    const s = defaultState()
    const bad = { ...brand(), id: 'b', name: 'bad', params: { ...defaultParams('#FE6B1B'), source: 'nope' } }
    const raw = JSON.stringify({ ...s, scales: [bad, brand()], activeView: { kind: 'scale', scaleId: 'b' } })
    const back = migrateState(raw)
    expect(back?.scales.map((x) => x.id)).toEqual(['a'])
    expect(back?.activeView).toEqual({ kind: 'scale', scaleId: 'a' })
  })
  it('drops out-of-range overrides and locks', () => {
    const s = defaultState()
    const sc = brand()
    sc.params.overrides = { 3: { c: 0.1 }, 40: { l: 0.5 } }
    sc.lockedSteps = [3, 40]
    s.scales = [sc]
    const back = migrateState(JSON.stringify(s))
    expect(back?.scales[0].params.overrides).toEqual({ 3: { c: 0.1 } })
    expect(back?.scales[0].lockedSteps).toEqual([3])
  })
})

describe('scale edits', () => {
  it('shows 100s when 50–950 does not fit', () => {
    const s = setStepCount(brand(), 9)
    expect(s.params.naming).toBe('50-950')
    expect(effectiveNaming(s.params)).toBe('100s')
    expect(effectiveNaming(setStepCount(s, 11).params)).toBe('50-950')
  })
  it('clears overrides and locks when the step count changes', () => {
    let s = setOverride(brand(), 2, { l: 0.8 })
    s = setLocked(s, 2, true)
    s = setStepCount(s, 12)
    expect(s.params.overrides).toBeUndefined()
    expect(s.lockedSteps).toEqual([])
  })
  it('keeps locked steps when a curve changes', () => {
    const s = setLocked(brand(), 7, true)
    const before = generateScale(s.params).steps[7].hex
    const after = setLightnessEnd(s, 'min', 0.15)
    expect(generateScale(after.params).steps[7].hex).toBe(before)
    expect(generateScale(after.params).steps[8].hex).not.toBe(generateScale(s.params).steps[8].hex)
  })
  it('does not snapshot unlocked steps', () => {
    const s = applyCurveChange(brand(), (p) => ({ ...p, hueShift: 10 }))
    expect(s.params.overrides).toBeUndefined()
  })
  it('clamps lightness overrides between neighbours', () => {
    const res = generateScale(brand().params)
    expect(clampLightness(res, 5, 0.99)).toBeLessThan(res.steps[4].oklch.l)
    expect(clampLightness(res, 5, 0.01)).toBeGreaterThan(res.steps[6].oklch.l)
    expect(clampLightness(res, 0, 2)).toBe(1)
  })
  it('derives the hue shift from an end point', () => {
    const res = generateScale(brand().params)
    const shift = hueShiftForEnd(res, 10, res.source.oklch.h + 12)
    expect(shift).toBeCloseTo(12 / 0.6, 6)
  })
  it('resets one channel but keeps locked steps', () => {
    let s = setOverride(brand(), 2, { l: 0.9, c: 0.05 })
    s = setOverride(s, 6, { c: 0.1 })
    s = setLocked(s, 6, true)
    s = resetCurve(s, 'c')
    expect(s.params.overrides?.[2]).toEqual({ l: 0.9 })
    expect(s.params.overrides?.[6]?.c).toBeDefined()
  })
  it('reset step removes the override and the lock', () => {
    let s = setOverride(brand(), 3, { h: 50 })
    s = setLocked(s, 3, true)
    s = resetStep(s, 3)
    expect(s.params.overrides).toBeUndefined()
    expect(s.lockedSteps).toEqual([])
  })
  it('validates custom names', () => {
    expect(parseCustomNames('a, b, c', 3)).toEqual({ names: ['a', 'b', 'c'] })
    expect('error' in parseCustomNames('a, b', 3)).toBe(true)
    expect('error' in parseCustomNames('a, a, b', 3)).toBe(true)
    expect('error' in parseCustomNames('a, , b', 3)).toBe(true)
  })
})

describe('format helpers', () => {
  it('formats the input in each format', () => {
    const rgb = hexToRgb('#FE6B1B')
    if (!rgb) throw new Error('bad hex')
    expect(colorInputText(rgb, '#FE6B1B', 'hex')).toBe('FE6B1B')
    expect(colorInputText(rgb, '#FE6B1B', 'hsl')).toBe('hsl(21 99% 55%)')
    expect(colorInputText(rgb, '#FE6B1B', 'oklch')).toBe('oklch(0.701 0.197 43.4)')
  })
  it('floors to one decimal', () => {
    expect(formatRatio1(4.49)).toBe('4.4')
    expect(formatRatio1(2.999)).toBe('2.9')
  })
  it('auto-picks 950 ink on the brand 400 (white fails)', () => {
    const res = generateScale(brand().params)
    const s = res.steps
    const cands = [
      { rgb: { r: 1, g: 1, b: 1 }, hex: '#FFFFFF', label: 'white' },
      { rgb: s[10].rgb, hex: s[10].hex, label: s[10].name },
      { rgb: s[0].rgb, hex: s[0].hex, label: s[0].name },
    ]
    const ink = pickInk(s[4].rgb, cands, 4.5)
    expect(ink.label).toBe('950')
    expect(ink.ratio).toBeGreaterThanOrEqual(4.5)
  })
})

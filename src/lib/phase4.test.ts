import { describe, expect, it } from 'vitest'

import { generateScale, scaleFromOklch } from '../engine/colorEngine'
import type { PluginState } from '../types/state'
import { arrowDelta, stepNumber } from './keys'
import { addScales, applySuggestedHue, deleteScale, duplicateScale, moveScale, newScaleConfig, suggestionsFor } from './scales'
import { setOverride, setLightnessEnd } from './scaleEdits'
import { createScaleConfig, defaultParams, defaultState } from './state'
import { planVariables } from './variables'

const BRAND = '#FE6B1B'
const key = (k: string, mods: Partial<{ shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }> = {}) => ({ key: k, shiftKey: false, metaKey: false, ctrlKey: false, ...mods })

function docWith(names: string[]): PluginState {
  const doc = defaultState()
  doc.scales = names.map((n, i) => createScaleConfig({ id: String(i), name: n, inputFormat: 'hex', params: defaultParams(BRAND) }))
  doc.activeView = { kind: 'scale', scaleId: '0' }
  doc.output.variables.scaleIds = doc.scales.map((s) => s.id)
  return doc
}

describe('arrow-key steps', () => {
  it('↑/↓ = 1 step, Shift = 10×, ⌘ or Ctrl = 0.1×', () => {
    expect(arrowDelta(key('ArrowUp'), 1)).toBe(1)
    expect(arrowDelta(key('ArrowDown'), 1)).toBe(-1)
    expect(arrowDelta(key('ArrowUp', { shiftKey: true }), 1)).toBe(10)
    expect(arrowDelta(key('ArrowDown', { metaKey: true }), 0.01)).toBeCloseTo(-0.001, 10)
    expect(arrowDelta(key('ArrowUp', { ctrlKey: true }), 1)).toBeCloseTo(0.1, 10)
    expect(arrowDelta(key('ArrowLeft'), 1)).toBeNull()
  })
  it('clamps, wraps hue and rounds away float noise', () => {
    expect(stepNumber(0.2, 0.1, { min: 0, max: 1, decimals: 3 })).toBe(0.3)
    expect(stepNumber(0.995, 0.1, { min: 0, max: 1, decimals: 3 })).toBe(1)
    expect(stepNumber(355, 10, { min: 0, max: 360, decimals: 1, wrap: true })).toBe(5)
    expect(stepNumber(3, -10, { min: 0, max: 360, decimals: 1, wrap: true })).toBe(353)
  })
})

describe('add scales', () => {
  const brand = generateScale(defaultParams(BRAND))
  const sug = suggestionsFor(brand.source.oklch)

  it('the 4 default suggestions give the fixture ramps', () => {
    const doc = docWith(['brand'])
    const picked = sug.filter((s) => s.selectedByDefault)
    expect(picked.map((s) => s.role)).toEqual(['neutral', 'success', 'warning', 'critical'])
    expect(picked.map((s) => s.name)).toEqual(['neutral', 'green', 'amber', 'red'])
    for (const s of picked) {
      const config = newScaleConfig(s.name, s.name, s.hex, doc.scales[0], ['brand'])
      expect(generateScale(config.params).steps.map((x) => x.hex), s.name).toEqual(scaleFromOklch(s.source).steps.map((x) => x.hex))
    }
  })

  it('"Use 20°" moves critical to the suggested hue and drops the warning', () => {
    const d = sug.find((s) => s.role === 'critical')
    expect(d?.warning?.message).toBe('critical is 16° from brand')
    const fixed = d ? applySuggestedHue(d) : null
    expect(fixed?.source.h).toBe(20)
    expect(fixed?.warning).toBeUndefined()
    expect(fixed?.hueFixed).toBe(true)
    expect(fixed?.name).toBe('red')
    expect(fixed?.role).toBe('critical')
  })

  it('harmony scales are unchecked by default', () => {
    expect(sug.filter((s) => s.kind === 'harmony').every((s) => !s.selectedByDefault)).toBe(true)
  })

  it('copies steps, naming and curve presets but not overrides; names stay unique', () => {
    const doc = docWith(['brand'])
    let t = setOverride(doc.scales[0], 2, { l: 0.5 })
    t = setLightnessEnd(t, 'max', 0.95)
    t = { ...t, params: { ...t.params, steps: 9, naming: '100s', chroma: { ...t.params.chroma, peak: 0.1 } } }
    const c = newScaleConfig('n', 'brand', '#00AA55', t, ['brand'])
    expect(c.name).toBe('brand-2')
    expect(c.params.steps).toBe(9)
    expect(c.params.naming).toBe('100s')
    expect(c.params.lightness.max).toBe(0.95)
    expect(c.params.overrides).toBeUndefined()
    expect(c.params.chroma.peak).toBeUndefined()
    expect(c.params.pinStep).toBe('auto')
  })

  it('5 scales plan 55 variables', () => {
    let doc = docWith(['brand'])
    const picked = sug.filter((s) => s.selectedByDefault)
    doc = addScales(doc, picked.map((s, i) => newScaleConfig(`s${i}`, s.name, s.hex, doc.scales[0], doc.scales.map((x) => x.name))))
    expect(doc.activeView).toEqual({ kind: 'scale', scaleId: 's0' })
    const scales = doc.scales.map((config) => ({ config, result: generateScale(config.params) }))
    const plan = planVariables(scales, doc.output.variables, { collections: [], variables: [] }, null)
    expect(plan.counts.new).toBe(55)
  })
})

describe('scale list', () => {
  it('duplicates after the original without variable ids', () => {
    const doc = docWith(['brand', 'neutral'])
    doc.scales[0].variableIds = { '50': 'V1' }
    const next = duplicateScale(doc, '0', 'x')
    expect(next.scales.map((s) => s.name)).toEqual(['brand', 'brand-2', 'neutral'])
    expect(next.scales[1].variableIds).toBeUndefined()
    expect(next.scales[0].variableIds).toEqual({ '50': 'V1' })
    expect(next.output.variables.scaleIds).toContain('x')
    expect(next.activeView).toEqual({ kind: 'scale', scaleId: 'x' })
  })
  it('moves up and down, ignoring the ends', () => {
    const doc = docWith(['a', 'b', 'c'])
    expect(moveScale(doc, '1', -1).scales.map((s) => s.name)).toEqual(['b', 'a', 'c'])
    expect(moveScale(doc, '1', 1).scales.map((s) => s.name)).toEqual(['a', 'c', 'b'])
    expect(moveScale(doc, '0', -1)).toBe(doc)
  })
  it('deleting the active scale selects the next, then the previous, then the new-scale view', () => {
    let doc = docWith(['a', 'b'])
    doc = deleteScale(doc, '0')
    expect(doc.activeView).toEqual({ kind: 'scale', scaleId: '1' })
    expect(doc.output.variables.scaleIds).toEqual(['1'])
    doc = deleteScale(doc, '1')
    expect(doc.activeView).toEqual({ kind: 'new' })
    const two = { ...docWith(['a', 'b']), activeView: { kind: 'scale' as const, scaleId: '1' } }
    expect(deleteScale(two, '1').activeView).toEqual({ kind: 'scale', scaleId: '0' })
  })
})

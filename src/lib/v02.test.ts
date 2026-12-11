import { describe, expect, it } from 'vitest'

import { contrastRatio, generateScale } from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'
import type { FileCollection, VariablesInfo } from '../types/variables'
import { areaColor, BLACK, contrastLines, crossing, polylinePoints, WHITE } from './contrastLines'
import { newScaleConfig } from './scales'
import { defaultState, migrateState } from './state'
import { applyVariableIds, driftPayload, variableDrift } from './variables'

describe('contrast lines (SPEC 14b)', () => {
  it('the white line separates failing (above) from passing (below) colors', () => {
    const lines = contrastLines('hsv', 30, 'aa', 16)
    for (const p of lines.onWhite) {
      if (p.y <= 0.01 || p.y >= 0.99) continue
      expect(contrastRatio(areaColor('hsv', 30, p.x, p.y - 0.01), WHITE)).toBeLessThan(4.5)
      expect(contrastRatio(areaColor('hsv', 30, p.x, p.y + 0.01), WHITE)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('the black line separates passing (above) from failing (below) colors', () => {
    const lines = contrastLines('oklch', 260, 'aaa', 16)
    for (const p of lines.onBlack) {
      if (p.y <= 0.01 || p.y >= 0.99) continue
      expect(contrastRatio(areaColor('oklch', 260, p.x, p.y - 0.01), BLACK)).toBeGreaterThanOrEqual(7)
      expect(contrastRatio(areaColor('oklch', 260, p.x, p.y + 0.01), BLACK)).toBeLessThan(7)
    }
  })

  it('AAA lines sit further out than AA lines', () => {
    const aa = contrastLines('hsv', 200, 'aa', 8)
    const aaa = contrastLines('hsv', 200, 'aaa', 8)
    aa.onWhite.forEach((p, i) => expect(aaa.onWhite[i].y).toBeGreaterThanOrEqual(p.y - 1e-6))
    aa.onBlack.forEach((p, i) => expect(aaa.onBlack[i].y).toBeLessThanOrEqual(p.y + 1e-6))
  })

  it('a column that passes everywhere puts the line on the edge', () => {
    // Pure black column (x = 0 is white→black gray in HSV); on white the top fails, so it is not 0.
    expect(crossing(() => BLACK, WHITE, 4.5, true)).toBe(0)
    expect(crossing(() => WHITE, WHITE, 4.5, true)).toBe(1)
  })

  it('formats polyline points in a 100 × 100 box', () => {
    expect(polylinePoints([{ x: 0, y: 0.125 }, { x: 1, y: 0.5 }])).toBe('0,12.5 100,50')
  })
})

function scale(name: string): ScaleConfig {
  return newScaleConfig(`id-${name}`, name, '#FE6B1B', null, [])
}

describe('variables sync status (SPEC 14b)', () => {
  const target: FileCollection = { id: 'col', name: 'Primitives', modes: [{ modeId: 'm', name: 'Value' }] }
  const config = scale('brand')
  const result = generateScale(config.params)
  const s500 = result.steps[5]
  const s600 = result.steps[6]
  const withRecords: ScaleConfig = {
    ...config,
    variableIds: { [s500.name]: 'v500', [s600.name]: 'v600' },
    variableValues: { [s500.name]: s500.hex, [s600.name]: s600.hex },
  }
  const info = (v500: VariablesInfo['variables'][number]['values'][string]): VariablesInfo => ({
    collections: [target],
    variables: [
      { id: 'v500', name: 'color/brand/500', collectionId: 'col', type: 'COLOR', values: { m: v500 }, hiddenFromPublishing: false, scopes: [] },
      { id: 'v600', name: 'color/brand/600', collectionId: 'col', type: 'COLOR', values: { m: { kind: 'color', hex: s600.hex } }, hiddenFromPublishing: false, scopes: [] },
    ],
  })

  it('flags a value changed in Figma, and nothing else', () => {
    const rows = variableDrift([{ config: withRecords, result }], info({ kind: 'color', hex: '#123456' }), target)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ variableId: 'v500', recorded: s500.hex, current: '#123456', hex: s500.hex, name: 'color/brand/500' })
  })

  it('flags a variable that became an alias', () => {
    const rows = variableDrift([{ config: withRecords, result }], info({ kind: 'alias', id: 'x' }), target)
    expect(rows[0].current).toBeNull()
    expect(driftPayload(rows, target, defaultState().output.variables, defaultState())?.items[0]).toMatchObject({ overwriteAlias: true, write: true, variableId: 'v500' })
  })

  it('ignores scales without records and values that already match the plugin', () => {
    const noRecords: ScaleConfig = { ...withRecords, variableValues: undefined }
    expect(variableDrift([{ config: noRecords, result }], info({ kind: 'color', hex: '#123456' }), target)).toEqual([])
    const stale: ScaleConfig = { ...withRecords, variableValues: { [s500.name]: '#000000' } }
    expect(variableDrift([{ config: stale, result }], info({ kind: 'color', hex: s500.hex }), target)).toEqual([])
  })

  it('records written values with the ids and drops them with removed steps', () => {
    const state = { ...defaultState(), scales: [config] }
    const written = applyVariableIds(state, { [config.id]: { '500': 'v500' } }, {}, { [config.id]: { '500': '#ABCDEF' } })
    expect(written.scales[0].variableValues).toEqual({ '500': '#ABCDEF' })
    const removed = applyVariableIds(written, {}, { [config.id]: ['500'] })
    expect(removed.scales[0].variableValues).toBeUndefined()
    expect(removed.scales[0].variableIds).toEqual({})
  })

  it('keeps records and the picker level through migration', () => {
    const state = { ...defaultState(), scales: [{ ...withRecords, variableValues: { '500': '#ABCDEF', bad: 'red' } }] }
    state.ui.pickerLevel = 'aaa'
    const back = migrateState(JSON.stringify(state))
    expect(back?.scales[0].variableValues).toEqual({ '500': '#ABCDEF' })
    expect(back?.ui.pickerLevel).toBe('aaa')
    const old = JSON.parse(JSON.stringify(state)) as { ui: Record<string, unknown> }
    delete old.ui.pickerLevel
    expect(migrateState(JSON.stringify(old))?.ui.pickerLevel).toBe('aa')
  })
})

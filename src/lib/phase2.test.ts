import { describe, expect, it } from 'vitest'

import { generateScale, hexToRgb, rgbToHex } from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'
import { contrastGrid, contrastSummary, customBgRows, customSummaryText, formatLc, summaryText } from './contrast'
import { palettePayload } from './palette'
import { clampToGamut, hsvToRgb, inSrgb, rgbToHsv } from './picker'
import { createScaleConfig, defaultParams, defaultState, DEFAULT_OUTPUT, migrateState } from './state'

const brand = (): ScaleConfig => createScaleConfig({ id: 'a', name: 'brand', inputFormat: 'hex', params: defaultParams('#FE6B1B') })
const labelsAll = { step: true, hexOklch: true, wcag: true, contrastGrid: true, apca: false }

describe('contrast summary', () => {
  it('matches the R5 header for #FE6B1B', () => {
    const r = generateScale(brand().params)
    expect(summaryText(contrastSummary(r.steps))).toBe('11/11 reach AA with white or black · white text from 600')
  })
  it('says so when white text never reaches AA', () => {
    const r = generateScale({ ...brand().params, lightness: { max: 0.99, min: 0.8, curve: 'linear' } })
    expect(contrastSummary(r.steps).whiteFrom).toBeNull()
  })
  it('measures every step against a custom background', () => {
    const r = generateScale(brand().params)
    const bg = hexToRgb('#FFFFFF')
    if (!bg) throw new Error('hex')
    const rows = customBgRows(r.steps, bg)
    rows.forEach((row, i) => expect(row.ratio).toBeCloseTo(r.steps[i].onWhite, 10))
    expect(customSummaryText(rows, '#FFFFFF')).toBe(`${r.steps.filter((s) => s.onWhite >= 4.5).length}/11 reach AA on #FFFFFF`)
  })
  it('builds an n × n grid with rows = text, columns = background', () => {
    const r = generateScale(brand().params)
    const g = contrastGrid(r.steps)
    expect(g).toHaveLength(11)
    expect(g[3][3].ratio).toBe(1)
    expect(g[3][3].level).toBe('Fail')
    expect(g[7][1]).toMatchObject({ text: 7, bg: 1 })
    expect(g[7][1].ratio).toBeCloseTo(g[1][7].ratio, 12)
  })
  it('formats APCA as a rounded magnitude', () => {
    expect(formatLc(-91.6)).toBe('Lc 92')
    expect(formatLc(14.2)).toBe('Lc 14')
  })
})

describe('palette payload', () => {
  const config = brand()
  const result = generateScale(config.params)
  it('carries final values and the enabled labels', () => {
    const p = palettePayload([{ config, result }], DEFAULT_OUTPUT.canvas, true)
    const card = p.scales[0].cards[4]
    expect(card.name).toBe('400')
    expect(card.hex).toBe(result.steps[4].hex)
    expect(card.pinned).toBe(true)
    expect(card.lines).toEqual([result.steps[4].hex, expect.stringMatching(/^0\.\d{3} 0\.\d{3} \d+\.\d$/), 'White 2.86 Fail', 'Black 7.33 AAA'])
    expect(p.scales[0].grid?.rows).toHaveLength(11)
    expect(p.scales[0].grid?.rows[0][0]).toMatchObject({ text: '1.0', stroke: true })
    expect(p.replaceExisting).toBe(true)
    expect(p.stepName).toBe(true)
  })
  it('drops labels that are off and adds APCA when on', () => {
    const prefs = { ...DEFAULT_OUTPUT.canvas, labels: { ...labelsAll, hexOklch: false, wcag: false, contrastGrid: false, apca: true } }
    const p = palettePayload([{ config, result }], prefs, false)
    expect(p.scales[0].cards[4].lines).toEqual([expect.stringMatching(/^White Lc \d+$/), expect.stringMatching(/^Black Lc \d+$/)])
    expect(p.scales[0].grid).toBeNull()
  })
  it('combines WCAG and APCA on one line per ink', () => {
    const prefs = { ...DEFAULT_OUTPUT.canvas, labels: { ...labelsAll, hexOklch: false, apca: true } }
    const lines = palettePayload([{ config, result }], prefs, true).scales[0].cards[4].lines
    expect(lines[0]).toMatch(/^White 2\.86 Fail · Lc \d+$/)
  })
  it('binds only to variables that exist and hold the step color', () => {
    const withVars = { ...config, variableIds: { '300': 'VariableID:1:1', '400': 'VariableID:1:2', '500': 'VariableID:gone' } }
    const v = (id: string, hex: string) => ({ id, name: id, collectionId: 'c', type: 'COLOR' as const, values: { m: { kind: 'color' as const, hex } }, hiddenFromPublishing: false, scopes: [] })
    const info = { collections: [], variables: [v('VariableID:1:2', result.steps[4].hex), v('VariableID:1:1', '#123456')] }
    const cards = palettePayload([{ config: withVars, result }], DEFAULT_OUTPUT.canvas, true, info).scales[0].cards
    expect(cards[4].variableId).toBe('VariableID:1:2')
    // Value changed since: not bound, so the canvas shows the scale's color.
    expect(cards[3].variableId).toBeUndefined()
    // Deleted in Figma (not listed): not bound.
    expect(cards[5].variableId).toBeUndefined()
    // Variables not read yet: nothing is bound.
    expect(palettePayload([{ config: withVars, result }], DEFAULT_OUTPUT.canvas, true).scales[0].cards[4].variableId).toBeUndefined()
  })
  it('uses the best ink for the step name', () => {
    const cards = palettePayload([{ config, result }], DEFAULT_OUTPUT.canvas, true).scales[0].cards
    expect(cards[0].ink).toEqual({ r: 0, g: 0, b: 0 })
    expect(cards[10].ink).toEqual({ r: 1, g: 1, b: 1 })
  })
})

describe('picker helpers', () => {
  it('round-trips HSV', () => {
    for (const hex of ['#FE6B1B', '#000000', '#FFFFFF', '#808080', '#0000FF', '#C5FF36']) {
      const rgb = hexToRgb(hex)
      if (!rgb) throw new Error('hex')
      expect(rgbToHex(hsvToRgb(rgbToHsv(rgb)))).toBe(hex)
    }
  })
  it('reads pure red as h 0, s 1, v 1', () => {
    expect(rgbToHsv({ r: 1, g: 0, b: 0 })).toEqual({ h: 0, s: 1, v: 1 })
  })
  it('clamps plane points into sRGB', () => {
    const c = clampToGamut(0.9, 0.3, 140)
    expect(c).toBeLessThan(0.3)
    expect(inSrgb(0.9, c, 140)).toBe(true)
    expect(clampToGamut(0.5, -1, 20)).toBe(0)
  })
})

describe('state migration (phase 2)', () => {
  it('defaults the picker mode for older state', () => {
    const s = defaultState()
    const old = { ...s, ui: { previewTab: 'contrast', previewMode: 'light', apca: true } }
    const back = migrateState(JSON.stringify(old))
    expect(back?.ui).toEqual({ previewTab: 'contrast', previewMode: 'light', apca: true, pickerMode: 'hsv', pickerLevel: 'aa', area: 'library' })
  })
  it('keeps a stored picker mode', () => {
    const s = defaultState()
    s.ui.pickerMode = 'oklch'
    expect(migrateState(JSON.stringify(s))?.ui.pickerMode).toBe('oklch')
  })
})

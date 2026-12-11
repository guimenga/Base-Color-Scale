import { describe, expect, it } from 'vitest'

import { generateScale } from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'
import type { FileVariable, VariablesInfo } from '../types/variables'
import { findImportGroups, fitGroup, fitNote, importable, importScale } from './import'
import { addAllScales, fingerprint, palettePayload, stalePalettes } from './palette'
import { resizeNames, setStepCount } from './scaleEdits'
import { addScales, duplicateScale, newScaleConfig } from './scales'
import { defaultState, migrateState } from './state'
import { driftPayload, planVariables, primitivesPayload, variableDrift } from './variables'

const names11 = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950']
const blue = ['#EFF6FF', '#DBEAFE', '#BFDBFE', '#93C5FD', '#60A5FA', '#3B82F6', '#2563EB', '#1D4ED8', '#1E40AF', '#1E3A8A', '#172554']

function colorVar(id: string, name: string, collectionId: string, hex: string, dark?: string): FileVariable {
  const values: FileVariable['values'] = { light: { kind: 'color', hex } }
  if (dark) values.dark = { kind: 'color', hex: dark }
  return { id, name, collectionId, type: 'COLOR', values, hiddenFromPublishing: false, scopes: ['ALL_FILLS'] }
}

/** "Tokens" (one mode) with a blue ramp in shuffled order and a 2-color group; "Semantic" with aliases. */
function fileInfo(): VariablesInfo {
  const order = [5, 0, 10, 3, 7, 1, 9, 2, 8, 4, 6]
  return {
    collections: [
      { id: 'T', name: 'Tokens', modes: [{ modeId: 'light', name: 'Value' }], defaultModeId: 'light' },
      { id: 'S', name: 'Semantic', modes: [{ modeId: 'light', name: 'Light' }, { modeId: 'dark', name: 'Dark' }], defaultModeId: 'light' },
    ],
    variables: [
      ...order.map((i) => colorVar(`b${names11[i]}`, `palette/blue/${names11[i]}`, 'T', blue[i])),
      colorVar('x1', 'palette/brandish/a', 'T', '#FF0000'),
      colorVar('x2', 'palette/brandish/b', 'T', '#00FF00'),
      { id: 's1', name: 'color/background', collectionId: 'S', type: 'COLOR', values: { light: { kind: 'alias', id: 'b50' }, dark: { kind: 'alias', id: 'b950' } }, hiddenFromPublishing: false, scopes: [] },
      { id: 's2', name: 'color/text', collectionId: 'S', type: 'COLOR', values: { light: { kind: 'alias', id: 'b950' }, dark: { kind: 'alias', id: 'b50' } }, hiddenFromPublishing: false, scopes: [] },
    ],
  }
}

const gen = (c: ScaleConfig) => generateScale(c.params)

describe('finding groups (SPEC 14d A)', () => {
  it('groups by path, sorts numeric steps lightest first, and says why others are skipped', () => {
    const groups = findImportGroups(fileInfo(), defaultState())
    const blueGroup = groups.find((g) => g.group === 'palette/blue')
    expect(blueGroup?.skip).toBeUndefined()
    expect(blueGroup?.name).toBe('blue')
    expect(blueGroup?.collectionName).toBe('Tokens')
    expect(blueGroup?.steps.map((s) => s.name)).toEqual(names11)
    expect(groups.find((g) => g.group === 'palette/brandish')?.skip).toBe('count')
    expect(groups.find((g) => g.group === 'color')?.skip).toBe('aliases')
  })

  it('flags groups whose values differ between modes, and groups already linked', () => {
    const info = fileInfo()
    info.collections[0].modes.push({ modeId: 'dark', name: 'Dark' })
    info.variables[0] = colorVar(info.variables[0].id, info.variables[0].name, 'T', blue[5], '#000000')
    const g = findImportGroups(info, defaultState()).find((x) => x.group === 'palette/blue')
    expect(g?.multiMode).toBe(true)
    if (!g) throw new Error('no group')
    expect(fitNote(g, fitGroup(g))).toContain('Value mode only')

    const doc = addScales(defaultState(), [importScale(g, 'imp', [])])
    expect(findImportGroups(info, doc).find((x) => x.group === 'palette/blue')?.skip).toBe('linked')
  })

  it('counts what an empty Library can import, before any variables are read and after a group is linked', () => {
    expect(importable(null, defaultState())).toEqual({ count: 0, collections: [] })
    expect(importable(fileInfo(), defaultState())).toEqual({ count: 1, collections: ['Tokens'] })
    const g = findImportGroups(fileInfo(), defaultState()).find((x) => x.group === 'palette/blue')
    if (!g) throw new Error('no group')
    const doc = addScales(defaultState(), [importScale(g, 'imp', [])])
    expect(importable(fileInfo(), doc).count).toBe(0)
  })
})

describe('importing a group', () => {
  const g = findImportGroups(fileInfo(), defaultState()).find((x) => x.group === 'palette/blue')
  if (!g) throw new Error('no group')
  const scale = importScale(g, 'imp', ['blue'])

  it('reproduces the colors exactly and links the variables', () => {
    expect(scale.name).toBe('blue-2')
    expect(gen(scale).steps.map((s) => s.hex)).toEqual(blue)
    expect(scale.variableIds?.['500']).toBe('b500')
    expect(scale.variableValues?.['500']).toBe('#3B82F6')
    expect(scale.variableNames?.['500']).toBe('palette/blue/500')
    expect(scale.importedFrom).toEqual({ collectionId: 'T', group: 'palette/blue' })
  })

  it('is up to date right after importing: nothing to write', () => {
    const info = fileInfo()
    const plan = planVariables([{ config: scale, result: gen(scale) }], defaultState().output.variables, info, null)
    expect(plan.counts).toMatchObject({ new: 0, update: 0, unchanged: 11 })
    expect(plan.rows.every((r) => r.collectionId === 'T')).toBe(true)
    expect(plan.rows[5].name).toBe('palette/blue/500')
  })

  it('an edit updates the same variables in place; a new step is created next to them', () => {
    const edited: ScaleConfig = { ...scale, params: { ...scale.params, overrides: { ...scale.params.overrides, 5: { l: 0.5, c: 0.1, h: 260 } } } }
    const plan = planVariables([{ config: edited, result: gen(edited) }], defaultState().output.variables, fileInfo(), null)
    expect(plan.counts.update).toBe(1)
    const row = plan.rows.find((r) => r.step === '500')
    expect(row).toMatchObject({ status: 'update', variableId: 'b500', name: 'palette/blue/500', changes: ['value'] })
    const payload = primitivesPayload(plan, defaultState().output.variables, 'skip', defaultState())
    expect(payload.items.find((i) => i.step === '500')?.inPlace).toEqual({ collectionId: 'T' })

    const twelve: ScaleConfig = { ...scale, params: { ...scale.params, steps: 12, naming: [...names11, '975'], overrides: undefined } }
    const p12 = planVariables([{ config: twelve, result: gen(twelve) }], defaultState().output.variables, fileInfo(), null)
    expect(p12.rows.find((r) => r.step === '975')).toMatchObject({ status: 'new', name: 'palette/blue/975', collectionId: 'T' })
  })

  it('sync status: a value changed in Figma shows as drift, rewritten in place', () => {
    const info = fileInfo()
    const v = info.variables.find((x) => x.id === 'b500')
    if (!v) throw new Error('no var')
    v.values.light = { kind: 'color', hex: '#000000' }
    const rows = variableDrift([{ config: scale, result: gen(scale) }], info, null)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ step: '500', current: '#000000', collectionId: 'T' })
    const payload = driftPayload(rows, null, defaultState().output.variables, defaultState())
    expect(payload?.collection).toEqual({ id: 'T' })
    expect(payload?.items[0].inPlace).toEqual({ collectionId: 'T' })
  })

  it('a deleted collection falls back to the plugin pattern and collection', () => {
    const info = fileInfo()
    info.collections = info.collections.filter((c) => c.id !== 'T')
    const plan = planVariables([{ config: scale, result: gen(scale) }], defaultState().output.variables, info, null)
    expect(plan.rows[0].collectionId).toBeUndefined()
    expect(plan.counts.new).toBe(11)
  })

  it('survives a save and load; copies drop the import link', () => {
    const doc = addScales(defaultState(), [scale])
    const back = migrateState(JSON.stringify(doc))
    expect(back?.scales[0].importedFrom).toEqual(scale.importedFrom)
    expect(back?.scales[0].variableNames?.['950']).toBe('palette/blue/950')
    const copy = duplicateScale(doc, 'imp', 'copy').scales.find((s) => s.id === 'copy')
    expect(copy?.importedFrom).toBeUndefined()
    expect(copy?.variableNames).toBeUndefined()
  })
})

describe('palettes on the canvas (SPEC 14d B–D)', () => {
  const a = newScaleConfig('a', 'brand', '#FE6B1B', null, [])
  const b = newScaleConfig('b', 'neutral', '#808080', null, [])
  const pg: ScaleConfig = { ...newScaleConfig('p', 'idea', '#00AA88', null, []), area: 'playground' }
  const doc = addScales(defaultState(), [a, b, pg])
  const prefs = doc.output.canvas
  const fp = (c: ScaleConfig, p = prefs) => palettePayload([{ config: c, result: gen(c) }], p, false).scales[0].fingerprint

  it('fingerprint is a stable 8-digit hash', () => {
    expect(fingerprint('abc')).toMatch(/^[0-9a-f]{8}$/)
    expect(fingerprint('abc')).toBe(fingerprint('abc'))
    expect(fingerprint('abc')).not.toBe(fingerprint('abd'))
  })

  it('every palette in the payload carries a fingerprint that follows colors, labels and layout', () => {
    const base = fp(a)
    expect(fp(a)).toBe(base)
    expect(fp({ ...a, params: { ...a.params, steps: a.params.steps + 1 } })).not.toBe(base)
    expect(fp(a, { ...prefs, labels: { ...prefs.labels, wcag: false } })).not.toBe(base)
    expect(fp(a, { ...prefs, layout: 'column' })).not.toBe(base)
  })

  it('"Add all" needs 2+ Library scales and no palette on the page; Playground is left out', () => {
    expect(addAllScales(doc, [])?.map((s) => s.id)).toEqual(['a', 'b'])
    expect(addAllScales(doc, null)).toBeNull()
    expect(addAllScales(doc, [{ scaleId: 'p', fingerprint: null }])).toBeNull()
    expect(addAllScales(addScales(defaultState(), [a, pg]), [])).toBeNull()
  })

  it('flags palettes drawn from an older state, not up-to-date or pre-v0.4 ones', () => {
    const scales = [a, b].map((config) => ({ config, result: gen(config) }))
    const edited = { ...a, params: { ...a.params, steps: 9 } }
    const onPage = [
      { scaleId: 'a', fingerprint: fp(a) },
      { scaleId: 'b', fingerprint: null },
    ]
    expect(stalePalettes(scales, onPage, prefs, null)).toEqual([])
    const after = [{ config: edited, result: gen(edited) }, scales[1]]
    expect(stalePalettes(after, onPage, prefs, null).map((s) => s.id)).toEqual(['a'])
    // A copy that is current doesn't hide an older copy of the same scale.
    expect(stalePalettes(scales, [...onPage, { scaleId: 'a', fingerprint: 'deadbeef' }], prefs, null).map((s) => s.id)).toEqual(['a'])
  })
})

describe('imported scales keep their step names (SPEC 14d)', () => {
  it('adds midpoints in the widest gap and drops the most crowded interior name', () => {
    expect(resizeNames(names11, 12)).toEqual(['50', '100', '150', '200', '300', '400', '500', '600', '700', '800', '900', '950'])
    expect(resizeNames(names11, 13).slice(0, 5)).toEqual(['50', '100', '150', '200', '250'])
    expect(resizeNames(names11, 10)).toEqual(['50', '200', '300', '400', '500', '600', '700', '800', '900', '950'])
    expect(resizeNames(['1', '2', '3'], 4)).toEqual(['1', '2', '3', '4'])
    expect(resizeNames(['light', 'base', 'dark'], 4)).toEqual(['light', 'base', 'dark', 'step-4'])
    expect(resizeNames(['light', 'mid', 'base', 'dark'], 3)).toEqual(['light', 'mid', 'dark'])
  })

  it('a step added to an imported scale keeps every link and plans one new variable in its collection', () => {
    const info = fileInfo()
    const g = findImportGroups(info, defaultState()).find((x) => x.group === 'palette/blue')
    if (!g) throw new Error('group')
    const scale = setStepCount(importScale(g, 'imp', [], fitGroup(g)), 12)
    const result = gen(scale)
    expect(result.steps.map((s) => s.name)).toContain('150')
    expect(result.steps.map((s) => s.name).filter((n) => names11.includes(n))).toEqual(names11)
    const plan = planVariables([{ config: scale, result }], defaultState().output.variables, info, null)
    const created = plan.rows.filter((r) => r.status === 'new')
    expect(created.map((r) => r.name)).toEqual(['palette/blue/150'])
    expect(created[0].collectionId).toBe('T')
  })

  it('other scales still fall back to a preset', () => {
    const plain = newScaleConfig('a', 'brand', '#FE6B1B', null, [])
    expect(setStepCount(plain, 12).params.naming).toBe('50-950')
  })
})

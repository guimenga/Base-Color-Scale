import { describe, expect, it } from 'vitest'

import { generateScale, webCodeSyntax } from '../engine/colorEngine'
import type { ScaleConfig } from '../types/state'
import type { FileVariable, VariablesInfo } from '../types/variables'
import { createScaleConfig, defaultParams, defaultState, DEFAULT_OUTPUT } from './state'
import { applyVariableIds, findCollection, patternError, planVariables, primitivesPayload, uniqueCollectionName, writeLabel } from './variables'

const scale = (id: string, name: string, hex: string): ScaleConfig => createScaleConfig({ id, name, inputFormat: 'hex', params: defaultParams(hex) })
const prefs = { ...DEFAULT_OUTPUT.variables }
const withResult = (c: ScaleConfig) => ({ config: c, result: generateScale(c.params) })

function fileVar(id: string, name: string, hex: string, extra: Partial<FileVariable> = {}): FileVariable {
  return {
    id,
    name,
    collectionId: 'C1',
    type: 'COLOR',
    values: { m1: { kind: 'color', hex } },
    hiddenFromPublishing: true,
    scopes: [],
    webSyntax: webCodeSyntax(name),
    ...extra,
  }
}

describe('name pattern', () => {
  it('needs {step}, and {scale} with several scales', () => {
    expect(patternError('color/{scale}/{step}', 5)).toBeNull()
    expect(patternError('brand/{step}', 1)).toBeNull()
    expect(patternError('brand/{step}', 2)).toMatch(/needs \{scale\}/)
    expect(patternError('color/{scale}', 1)).toMatch(/needs \{step\}/)
    expect(patternError('/color/{step}', 1)).toMatch(/start or end/)
    expect(patternError('color/{step}/', 1)).toMatch(/start or end/)
    expect(patternError('color//{step}', 1)).toMatch(/empty group/)
    expect(patternError('  ', 1)).toBe('Enter a name pattern')
  })
})

describe('collections', () => {
  const info: VariablesInfo = { collections: [{ id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] }], variables: [] }
  it('finds by name and makes unique names', () => {
    expect(findCollection(info, 'Primitives')?.id).toBe('C1')
    expect(findCollection(info, 'Tokens')).toBeNull()
    expect(uniqueCollectionName(info, 'Primitives')).toBe('Primitives 2')
    expect(uniqueCollectionName(info, 'Tokens')).toBe('Tokens')
  })
})

describe('variables plan', () => {
  const brand = scale('a', 'brand', '#FE6B1B')
  const r = generateScale(brand.params)

  it('creates everything in a new collection', () => {
    const plan = planVariables([withResult(brand)], prefs, null, null)
    expect(plan.collection).toEqual({ id: null, name: 'Primitives', modeCount: 1 })
    expect(plan.rows.map((x) => x.name)).toContain('color/brand/400')
    expect(plan.counts).toEqual({ new: 11, update: 0, unchanged: 0, alias: 0, type: 0 })
    expect(writeLabel(plan.counts)).toBe('Create 11 variables')
  })

  it('matches by stored id first (a renamed scale renames its variables), then by name', () => {
    const renamed = { ...brand, name: 'orange', variableIds: { '400': 'V400' } }
    const info: VariablesInfo = {
      collections: [{ id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] }],
      variables: [fileVar('V400', 'color/brand/400', r.steps[4].hex), fileVar('V500', 'color/orange/500', r.steps[5].hex)],
    }
    const plan = planVariables([withResult(renamed)], prefs, info, info.collections[0])
    const row400 = plan.rows.find((x) => x.step === '400')
    expect(row400).toMatchObject({ status: 'update', variableId: 'V400', changes: ['name', 'code syntax'], name: 'color/orange/400' })
    expect(plan.rows.find((x) => x.step === '500')).toMatchObject({ status: 'unchanged', variableId: 'V500' })
    expect(plan.counts).toMatchObject({ new: 9, update: 1, unchanged: 1 })
    expect(writeLabel(plan.counts)).toBe('Create 9, update 1')
  })

  it('reports value, publishing, scopes and code syntax changes', () => {
    const info: VariablesInfo = {
      collections: [{ id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] }],
      variables: [fileVar('V1', 'color/brand/50', '#000000', { hiddenFromPublishing: false, scopes: ['ALL_FILLS'], webSyntax: undefined })],
    }
    const row = planVariables([withResult(brand)], prefs, info, info.collections[0]).rows[0]
    expect(row.changes).toEqual(['value', 'publishing', 'scopes', 'code syntax'])
    const noSyntax = planVariables([withResult(brand)], { ...prefs, codeSyntax: false }, info, info.collections[0]).rows[0]
    expect(noSyntax.changes).not.toContain('code syntax')
  })

  it('needs every mode to match', () => {
    const v = fileVar('V1', 'color/brand/50', r.steps[0].hex)
    v.values.m2 = { kind: 'color', hex: '#123456' }
    const info: VariablesInfo = { collections: [{ id: 'C1', name: 'P', modes: [{ modeId: 'm1', name: 'Light' }, { modeId: 'm2', name: 'Dark' }] }], variables: [v] }
    const plan = planVariables([withResult(brand)], prefs, info, info.collections[0])
    expect(plan.rows[0].changes).toEqual(['value'])
    expect(plan.collection.modeCount).toBe(2)
  })

  it('flags non-color and alias variables as conflicts', () => {
    const info: VariablesInfo = {
      collections: [{ id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] }],
      variables: [
        fileVar('V1', 'color/brand/50', '#000000', { type: 'FLOAT', values: { m1: { kind: 'other' } } }),
        fileVar('V2', 'color/brand/100', '#000000', { values: { m1: { kind: 'alias', id: 'X' } } }),
      ],
    }
    const plan = planVariables([withResult(brand)], prefs, info, info.collections[0])
    expect(plan.rows[0]).toMatchObject({ status: 'conflict', reason: 'type' })
    expect(plan.rows[1]).toMatchObject({ status: 'conflict', reason: 'alias', variableId: 'V2' })
    expect(plan.counts).toMatchObject({ alias: 1, type: 1, new: 9 })
    expect(writeLabel(plan.counts)).toBe('Create 9, update 1')

    const state = defaultState()
    const skip = primitivesPayload(plan, prefs, 'skip', state)
    expect(skip.items.map((i) => i.step)).not.toContain('50')
    expect(skip.items.map((i) => i.step)).not.toContain('100')
    const over = primitivesPayload(plan, prefs, 'overwrite', state)
    expect(over.items.find((i) => i.step === '100')).toMatchObject({ variableId: 'V2', overwriteAlias: true, write: true })
    expect(over.items.map((i) => i.step)).not.toContain('50')
  })

  it('ignores variables in other collections', () => {
    const info: VariablesInfo = {
      collections: [
        { id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] },
        { id: 'C2', name: 'Other', modes: [{ modeId: 'm9', name: 'Value' }] },
      ],
      variables: [fileVar('V1', 'color/brand/50', r.steps[0].hex, { collectionId: 'C2' })],
    }
    expect(planVariables([withResult(brand)], prefs, info, info.collections[0]).counts.new).toBe(11)
  })

  it('reports variables whose step is gone', () => {
    const shorter = { ...brand, params: { ...brand.params, steps: 10 }, variableIds: { '50': 'V50', '950': 'V950', '999': 'Vmissing' } }
    const info: VariablesInfo = {
      collections: [{ id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] }],
      variables: [fileVar('V50', 'color/brand/50', '#000000'), fileVar('V950', 'color/brand/950', '#000000')],
    }
    const plan = planVariables([withResult(shorter)], prefs, info, info.collections[0])
    // 10 steps are named 100…1000, so 50 and 950 are gone; the id that no longer exists in the file is ignored.
    expect(plan.removed).toEqual([
      {
        scaleId: 'a',
        scaleName: 'brand',
        variables: [
          { id: 'V50', step: '50', name: 'color/brand/50' },
          { id: 'V950', step: '950', name: 'color/brand/950' },
        ],
      },
    ])
  })

  it('records unchanged rows without writing them', () => {
    const info: VariablesInfo = {
      collections: [{ id: 'C1', name: 'Primitives', modes: [{ modeId: 'm1', name: 'Value' }] }],
      variables: [fileVar('V1', 'color/brand/50', r.steps[0].hex)],
    }
    const plan = planVariables([withResult(brand)], prefs, info, info.collections[0])
    const p = primitivesPayload(plan, prefs, 'skip', defaultState())
    expect(p.collection).toEqual({ id: 'C1' })
    expect(p.items[0]).toMatchObject({ step: '50', variableId: 'V1', write: false })
    expect(p.items[1]).toMatchObject({ step: '100', write: true })
    expect(p.items[1].variableId).toBeUndefined()
  })
})

describe('applyVariableIds', () => {
  it('adds new ids and drops removed steps', () => {
    const s = defaultState()
    s.scales = [{ ...scale('a', 'brand', '#FE6B1B'), variableIds: { '50': 'old50', '975': 'gone' } }, scale('b', 'neutral', '#808080')]
    const next = applyVariableIds(s, { a: { '50': 'new50', '100': 'v100' } }, { a: ['975'] })
    expect(next.scales[0].variableIds).toEqual({ '50': 'new50', '100': 'v100' })
    expect(next.scales[1]).toBe(s.scales[1])
    expect(JSON.stringify(applyVariableIds(JSON.parse(JSON.stringify(s)), { a: { '50': 'new50', '100': 'v100' } }, { a: ['975'] }))).toBe(JSON.stringify(next))
  })
})

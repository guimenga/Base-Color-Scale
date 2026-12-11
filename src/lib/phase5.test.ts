import { describe, expect, it } from 'vitest'

import { formatRatio, generateScale } from '../engine/colorEngine'
import type { PluginState } from '../types/state'
import type { VariablesInfo } from '../types/variables'
import { addScales, newScaleConfig, suggestionsFor } from './scales'
import { applySystemIds, planSemantic, primitivesNote, semanticLabel, semanticPayload } from './semantic'
import { createScaleConfig, defaultParams, defaultState, migrateState } from './state'
import {
  autoPickNote,
  autoPickRole,
  editRole,
  migrateSystem,
  missingSlots,
  resetAllRoles,
  resetRole,
  resolveSlots,
  semanticVars,
  setSlot,
  systemModel,
} from './system'

const gen = (c: { params: Parameters<typeof generateScale>[0] }) => generateScale(c.params)

function fullDoc(criticalName = 'critical'): PluginState {
  let doc = defaultState()
  const brand = createScaleConfig({ id: 'b', name: 'brand', inputFormat: 'hex', params: defaultParams('#FE6B1B') })
  doc.scales = [brand]
  doc.output.variables.scaleIds = ['b']
  const sug = suggestionsFor(gen(brand).source.oklch).filter((s) => s.selectedByDefault)
  doc = addScales(
    doc,
    // Named by role here, to test name matching (files from before v0.3 have scales named success, critical…).
    sug.map((s, i) => newScaleConfig(`s${i}`, s.role === 'critical' ? criticalName : (s.role ?? s.name), s.hex, brand, doc.scales.map((x) => x.name))),
  )
  return doc
}

describe('slots', () => {
  it('match by name, with destructive filling critical', () => {
    const slots = resolveSlots(fullDoc('destructive'))
    expect(slots.critical?.name).toBe('destructive')
    expect(missingSlots(slots)).toEqual([])
  })
  it('brand falls back to the first unused scale; others stay missing', () => {
    const doc = defaultState()
    doc.scales = [createScaleConfig({ id: 'o', name: 'orange', inputFormat: 'hex', params: defaultParams('#FE6B1B') })]
    const slots = resolveSlots(doc)
    expect(slots.brand?.name).toBe('orange')
    expect(missingSlots(slots)).toEqual(['neutral', 'success', 'warning', 'critical'])
  })
  it('a picked scale wins over name matching', () => {
    const doc = setSlot(fullDoc(), 'brand', 's1')
    expect(resolveSlots(doc).brand?.name).toBe('success')
  })
})

describe('roles in the system', () => {
  const doc = fullDoc()
  const model = systemModel(doc, gen)
  const role = (n: string) => {
    const r = model.roles.find((x) => x.spec.name === n)
    if (!r) throw new Error(n)
    return r
  }

  it('default roles match the engine fixtures', () => {
    expect(model.roles).toHaveLength(12)
    expect(role('muted').light.ink.label).toBe('neutral/700')
    expect(role('success').light.surface.label).toBe('success/700')
    expect(role('critical').light.passes).toBe(true)
  })

  it('auto-pick note', () => {
    expect(autoPickNote(role('success'), 'light', formatRatio)).toMatch(/^success\/600 gave 4\.3\d:1 \(below AA\), so the surface moved to 700\.$/)
    expect(autoPickNote(role('background'), 'light', formatRatio)).toBeNull()
  })

  it('a hand edit that fails stays Fail and is never auto-fixed', () => {
    const edited = editRole(doc, role('success'), 'light', 'surface', { scale: 'success', step: 3, exact: true })
    const r = systemModel(edited, gen).roles.find((x) => x.spec.name === 'success')
    expect(edited.system?.editedRoles).toEqual(['success'])
    expect(r?.light.surface.label).toBe('success/300')
    expect(r?.light.passes).toBe(false)
    expect(r?.light.adjusted).toBeNull()
    // The other mode keeps what it showed.
    expect(r?.dark.surface.label).toBe(role('success').dark.surface.label)
  })

  it('Auto-pick re-enables the default direction; Reset restores the default steps', () => {
    const edited = editRole(doc, role('success'), 'light', 'surface', { scale: 'success', step: 3, exact: true })
    const editedRole = systemModel(edited, gen).roles.find((x) => x.spec.name === 'success')
    if (!editedRole) throw new Error('missing')
    const picked = systemModel(autoPickRole(edited, editedRole), gen).roles.find((x) => x.spec.name === 'success')
    expect(picked?.light.passes).toBe(true)
    expect(picked?.light.adjusted?.from).toBe('success/300')
    const reset = resetRole(edited, 'success')
    expect(reset.system?.editedRoles).toEqual([])
    expect(systemModel(reset, gen).roles.find((x) => x.spec.name === 'success')?.light.surface.label).toBe('success/700')
    expect(resetAllRoles(edited).system?.editedRoles).toEqual([])
  })

  it('names the semantic variables as in SPEC §13', () => {
    const names = model.roles.flatMap((r) => semanticVars(r.spec).map((v) => v.name))
    expect(names).toEqual([
      'color/background',
      'color/foreground',
      'color/card',
      'color/card-foreground',
      'color/muted',
      'color/muted-foreground',
      'color/brand',
      'color/brand-foreground',
      'color/brand-subtle',
      'color/brand-subtle-foreground',
      'color/link',
      'color/success',
      'color/success-foreground',
      'color/warning',
      'color/warning-foreground',
      'color/critical',
      'color/critical-foreground',
      'color/border',
      'color/input',
      'color/ring',
    ])
    expect(semanticVars(role('ring').spec)[0].scopes).toEqual(['STROKE_COLOR', 'EFFECT_COLOR'])
  })
})

describe('semantic plan', () => {
  const doc = fullDoc()
  const model = systemModel(doc, gen)

  it('on an empty file: creates everything, primitives first, white in the neutral group', () => {
    const plan = planSemantic(doc, model, { collections: [], variables: [] }, gen)
    expect(plan.exists).toBe(false)
    expect(plan.counts.new).toBe(20)
    expect(plan.primitives.counts.new).toBe(55)
    expect(plan.base.map((b) => b.name)).toEqual(['color/neutral/white'])
    expect(semanticLabel(plan)).toBe('Create semantic collection')
    expect(primitivesNote(plan)).toBe('This will first create 56 primitives in Primitives (new).')
    const payload = semanticPayload(doc, plan, false)
    const card = payload.items.find((i) => i.name === 'color/card')
    expect(card?.light).toEqual({ kind: 'base', which: 'white' })
    expect(card?.dark).toEqual({ kind: 'step', scaleId: 's0', step: '900' })
  })

  it('is up to date when every alias already points to the right primitive', () => {
    const plan0 = planSemantic(doc, model, { collections: [], variables: [] }, gen)
    // Simulate the file after a write.
    const info: VariablesInfo = { collections: [{ id: 'P', name: 'Primitives', modes: [{ modeId: 'v', name: 'Value' }] }, { id: 'S', name: 'Semantic', modes: [{ modeId: 'l', name: 'Light' }, { modeId: 'd', name: 'Dark' }] }], variables: [] }
    const primIds = new Map<string, string>()
    for (const r of plan0.primitives.rows) {
      const id = `p-${r.name}`
      primIds.set(`${r.scaleId}:${r.step}`, id)
      info.variables.push({ id, name: r.name, collectionId: 'P', type: 'COLOR', values: { v: { kind: 'color', hex: r.hex } }, hiddenFromPublishing: true, scopes: [], webSyntax: `var(--${r.name.replace(/\//g, '-')})` })
    }
    info.variables.push({ id: 'w', name: 'color/neutral/white', collectionId: 'P', type: 'COLOR', values: { v: { kind: 'color', hex: '#FFFFFF' } }, hiddenFromPublishing: true, scopes: [], webSyntax: 'var(--color-neutral-white)' })
    const idOf = (t: { kind: 'base' } | { kind: 'step'; scaleId: string; step: string }): string => (t.kind === 'base' ? 'w' : primIds.get(`${t.scaleId}:${t.step}`) ?? '')
    for (const r of plan0.rows) {
      info.variables.push({ id: `s-${r.name}`, name: r.name, collectionId: 'S', type: 'COLOR', values: { l: { kind: 'alias', id: idOf(r.light) }, d: { kind: 'alias', id: idOf(r.dark) } }, hiddenFromPublishing: false, scopes: [...r.scopes], webSyntax: `var(--${r.name.replace(/\//g, '-')})` })
    }
    const plan = planSemantic(doc, model, info, gen)
    expect(plan.counts.unchanged).toBe(20)
    expect(plan.primitivesToWrite).toBe(0)
    expect(semanticLabel(plan)).toBeNull()
  })

  it('stores semantic ids and survives a reload', () => {
    const next = applySystemIds(doc, { variableIds: { 'color/background': 'X' }, baseIds: { white: 'W' } })
    const back = migrateState(JSON.stringify(next))
    expect(back?.system?.variableIds).toEqual({ 'color/background': 'X' })
    expect(back?.system?.baseIds).toEqual({ white: 'W' })
    // 12 roles in use plus the optional info role, stored for when an info scale is added (v0.3).
    expect(back?.system?.roles).toHaveLength(13)
  })

  it('migrates an old stored system: unknown roles dropped, missing ones restored', () => {
    const sys = migrateSystem({ roles: [{ name: 'destructive' }], editedRoles: ['destructive'] })
    expect(sys?.roles.map((r) => r.name)).toContain('critical')
    expect(sys?.roles.map((r) => r.name)).not.toContain('destructive')
    expect(sys?.editedRoles).toEqual([])
  })
})

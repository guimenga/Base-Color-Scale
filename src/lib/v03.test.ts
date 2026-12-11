import { describe, expect, it } from 'vitest'

import { formatRatio, generateScale, hueNames, STATUS_DEFAULTS, suggestScales } from '../engine/colorEngine'
import type { PluginState, ScaleConfig } from '../types/state'
import { areaOf, copyToPlayground, inArea, moveToLibrary, newScaleName, setArea } from './areas'
import { addScales, applySuggestedHue, deleteScale, duplicateScale, hueScaleName, moveScale, newScaleConfig, suggestionNames, suggestionsFor } from './scales'
import { planSemantic } from './semantic'
import { defaultState, migrateState } from './state'
import {
  addCustomRole,
  customRoleSpec,
  fillEmptySlots,
  removeCustomRole,
  resetRole,
  resolveSlots,
  scaleKey,
  semanticVars,
  setSlot,
  systemModel,
  validateRoleName,
} from './system'

const gen = (c: ScaleConfig) => generateScale(c.params)

function make(name: string, source: string, area?: 'playground'): ScaleConfig {
  const c = newScaleConfig(name, name, source, null, [])
  if (area) c.area = area
  return c
}

/** brand, neutral, success, warning, critical and accent in Library; teal and alt in Playground. */
function doc(): PluginState {
  const d = defaultState()
  d.scales = [
    make('brand', '#FE6B1B'),
    make('neutral', '#808080'),
    make('success', '#1E9E4A'),
    make('teal', '#14B8A6', 'playground'),
    make('warning', '#E8A500'),
    make('critical', '#D93025'),
    make('accent', '#5B5BD6'),
    make('alt', '#DD5700', 'playground'),
  ]
  d.output.variables.scaleIds = d.scales.filter((s) => !s.area).map((s) => s.id)
  d.activeView = { kind: 'scale', scaleId: 'brand' }
  return d
}

describe('Library and Playground (SPEC 14c)', () => {
  it('splits scales by area; a missing area is Library', () => {
    const d = doc()
    expect(inArea(d, 'library').map((s) => s.name)).toEqual(['brand', 'neutral', 'success', 'warning', 'critical', 'accent'])
    expect(inArea(d, 'playground').map((s) => s.name)).toEqual(['teal', 'alt'])
  })

  it('switching area opens its first scale, or the new-scale form', () => {
    const d = setArea(doc(), 'playground')
    expect(d.ui.area).toBe('playground')
    expect(d.activeView).toEqual({ kind: 'scale', scaleId: 'teal' })
    const empty = setArea({ ...doc(), scales: doc().scales.filter((s) => !s.area) }, 'playground')
    expect(empty.activeView).toEqual({ kind: 'new' })
    expect(newScaleName(empty, 'playground')).toBe('test')
    expect(newScaleName(empty, 'library')).toBe('brand-2')
  })

  it('moving to Library moves the scale, checks it for variables and shows it', () => {
    const d = moveToLibrary(setArea(doc(), 'playground'), 'teal')
    const teal = d.scales.find((s) => s.id === 'teal')
    expect(teal && areaOf(teal)).toBe('library')
    expect(d.scales).toHaveLength(8)
    expect(d.output.variables.scaleIds).toContain('teal')
    expect(d.ui.area).toBe('library')
    expect(d.activeView).toEqual({ kind: 'scale', scaleId: 'teal' })
  })

  it('copying to Playground drops the variable links', () => {
    const base = doc()
    base.scales[0] = { ...base.scales[0], variableIds: { '50': 'v1' }, variableValues: { '50': '#FFF4F0' } }
    const d = copyToPlayground(base, 'brand', 'copy')
    const copy = d.scales.find((s) => s.id === 'copy')
    expect(copy?.name).toBe('brand-2')
    expect(copy?.area).toBe('playground')
    expect(copy?.variableIds).toBeUndefined()
    expect(copy?.variableValues).toBeUndefined()
    expect(d.output.variables.scaleIds).not.toContain('copy')
    expect(d.ui.area).toBe('playground')
  })

  it('duplicating a Playground scale keeps it out of variables', () => {
    const d = duplicateScale(doc(), 'teal', 'teal2')
    expect(d.scales.find((s) => s.id === 'teal2')?.area).toBe('playground')
    expect(d.output.variables.scaleIds).not.toContain('teal2')
  })

  it('moves a scale past the next scale of its own area', () => {
    const d = moveScale(doc(), 'success', 1)
    expect(inArea(d, 'library').map((s) => s.name)).toEqual(['brand', 'neutral', 'warning', 'success', 'critical', 'accent'])
    expect(moveScale(doc(), 'alt', 1).scales.map((s) => s.id)).toEqual(doc().scales.map((s) => s.id))
  })

  it('deleting the active scale selects a neighbour of the same area', () => {
    const d = deleteScale({ ...doc(), activeView: { kind: 'scale', scaleId: 'teal' }, ui: { ...doc().ui, area: 'playground' } }, 'teal')
    expect(d.activeView).toEqual({ kind: 'scale', scaleId: 'alt' })
  })

  it('migration keeps the area, and only Library scales are checked for variables', () => {
    const d = doc()
    d.output.variables.scaleIds = []
    d.activeView = { kind: 'scale', scaleId: 'alt' }
    const back = migrateState(JSON.stringify(d))
    expect(back?.scales.find((s) => s.id === 'alt')?.area).toBe('playground')
    expect(back?.ui.area).toBe('playground')
    expect(back?.output.variables.scaleIds).toEqual(['brand', 'neutral', 'success', 'warning', 'critical', 'accent'])
  })

  it('roles use Library scales only', () => {
    const d = doc()
    d.scales = d.scales.map((s) => (s.name === 'brand' ? { ...s, area: 'playground' as const } : s))
    d.system = { roles: [], editedRoles: [], slots: { brand: 'brand' } }
    // The picked brand is in Playground, so the first free Library scale fills the slot.
    expect(resolveSlots(d).brand?.name).toBe('accent')
  })
})

describe('Preview as (SPEC 14c)', () => {
  it('swaps a scale into a slot without touching the saved system', () => {
    const d = doc()
    const teal = d.scales.find((s) => s.id === 'teal')
    if (!teal) throw new Error('no teal')
    const saved = systemModel(d, gen)
    const preview = systemModel(d, gen, { slot: 'brand', scale: teal })
    expect(preview.slots.brand?.id).toBe('teal')
    expect(saved.slots.brand?.id).toBe('brand')
    const brand = preview.roles.find((r) => r.spec.name === 'brand')
    expect(brand?.light.surface.label.startsWith('teal/')).toBe(true)
    // Auto-pick runs on the swapped scale: every pair still reaches its minimum.
    for (const r of preview.roles) for (const m of [r.light, r.dark]) if (r.spec.minRatio > 0) expect(m.passes).toBe(true)
  })
})

describe('custom roles (SPEC 14c)', () => {
  const withSystem = (): PluginState => ({ ...doc(), system: { roles: [], editedRoles: [] } })

  it('makes the semantic variables of each kind', () => {
    const names = (kind: 'pair' | 'text' | 'line') => semanticVars(customRoleSpec({ name: 'accent', kind, scaleId: 'accent' }), kind === 'text').map((v) => [v.name, v.scopes.join(',')])
    expect(names('pair')).toEqual([
      ['color/accent', 'FRAME_FILL,SHAPE_FILL'],
      ['color/accent-foreground', 'TEXT_FILL,SHAPE_FILL'],
    ])
    expect(names('text')).toEqual([['color/accent', 'TEXT_FILL,SHAPE_FILL']])
    expect(names('line')).toEqual([['color/accent', 'STROKE_COLOR']])
  })

  it('refuses names whose variables another role uses', () => {
    const d = addCustomRole(migrateWith(), { name: 'accent', kind: 'pair', scaleId: 'accent' })
    expect(validateRoleName('accent', 'text', d.system)).toBe('taken')
    expect(validateRoleName('accent-foreground', 'line', d.system)).toBe('taken')
    expect(validateRoleName('foreground', 'text', d.system)).toBe('taken')
    expect(validateRoleName('brand', 'pair', d.system)).toBe('taken')
    expect(validateRoleName('Accent', 'pair', d.system)).toBe('format')
    expect(validateRoleName('', 'pair', d.system)).toBe('empty')
    expect(validateRoleName('info', 'pair', d.system)).toBe('taken') // built-in since v0.3
    expect(validateRoleName('promo', 'pair', d.system)).toBeNull()
  })

  it('auto-picks custom roles to their minimum in both modes', () => {
    let d = migrateWith()
    d = addCustomRole(d, { name: 'accent', kind: 'pair', scaleId: 'accent' })
    d = addCustomRole(d, { name: 'accent-text', kind: 'text', scaleId: 'accent' })
    d = addCustomRole(d, { name: 'accent-line', kind: 'line', scaleId: 'accent' })
    const roles = systemModel(d, gen).roles.filter((r) => r.spec.group === 'custom')
    expect(roles.map((r) => r.spec.name)).toEqual(['accent', 'accent-text', 'accent-line'])
    for (const r of roles) for (const m of [r.light, r.dark]) expect(m.ratio).toBeGreaterThanOrEqual(r.spec.minRatio)
    const pair = roles[0]
    expect(`${pair.light.surface.label} · ${pair.light.ink.label} ${formatRatio(pair.light.ratio)}`).toBe('accent/600 · accent/50 4.98')
    const text = roles[1]
    expect(text.light.surface.label).toBe('neutral/50')
  })

  it('adds the custom variables to the semantic plan', () => {
    let d = migrateWith()
    d = addCustomRole(d, { name: 'accent', kind: 'pair', scaleId: 'accent' })
    d = addCustomRole(d, { name: 'accent-text', kind: 'text', scaleId: 'accent' })
    const model = systemModel(d, gen)
    const plan = planSemantic(d, model, null, gen)
    const names = plan.rows.map((r) => r.name)
    expect(names).toContain('color/accent')
    expect(names).toContain('color/accent-foreground')
    expect(names).toContain('color/accent-text')
    expect(names).not.toContain('color/accent-text-foreground')
    expect(plan.primitives.rows.some((r) => r.scaleId === 'accent')).toBe(true)
  })

  it('skips a custom role whose scale is gone or in Playground, and can remove it', () => {
    let d = addCustomRole(migrateWith(), { name: 'teal-role', kind: 'pair', scaleId: 'teal' })
    const model = systemModel(d, gen)
    expect(model.skipped).toEqual(['teal-role'])
    expect(model.roles.some((r) => r.spec.name === 'teal-role')).toBe(false)
    d = removeCustomRole(d, 'teal-role')
    expect(d.system?.custom).toEqual([])
    expect(d.system?.roles.some((r) => r.name === 'teal-role')).toBe(false)
  })

  it('reset goes back to the starting steps', () => {
    let d = addCustomRole(migrateWith(), { name: 'accent', kind: 'pair', scaleId: 'accent' })
    d = { ...d, system: d.system && { ...d.system, roles: d.system.roles.map((r) => (r.name === 'accent' ? { ...r, light: { surface: 'white', ink: 'black' } } : r)), editedRoles: ['accent'] } }
    d = resetRole(d, 'accent')
    expect(d.system?.roles.find((r) => r.name === 'accent')).toEqual(customRoleSpec({ name: 'accent', kind: 'pair', scaleId: 'accent' }))
    expect(d.system?.editedRoles).toEqual([])
  })

  it('custom roles survive a save and load', () => {
    const d = addCustomRole(migrateWith(), { name: 'accent', kind: 'line', scaleId: 'accent' })
    const back = migrateState(JSON.stringify(d))
    expect(back?.system?.custom).toEqual([{ name: 'accent', kind: 'line', scaleId: 'accent' }])
    const spec = back?.system?.roles.find((r) => r.name === 'accent')
    expect(spec?.group).toBe('custom')
    expect(spec?.light.ink).toEqual({ scale: scaleKey('accent'), step: 5 })
  })

  function migrateWith(): PluginState {
    const d = withSystem()
    const back = migrateState(JSON.stringify({ ...d, system: { roles: [], editedRoles: [] } }))
    if (!back) throw new Error('migration failed')
    return back
  }
})

describe('optional info scale (v0.3)', () => {
  it('is suggested as a plain blue, not ticked', () => {
    const info = suggestScales({ l: 0.68, c: 0.2, h: 45 }).find((s) => s.role === 'info')
    expect(info?.name).toBe('blue')
    expect(info?.selectedByDefault).toBe(false)
    expect(info?.kind).toBe('status')
    expect(STATUS_DEFAULTS.info.h).toBe(250)
  })

  it('is not required: without it the system is complete and has no info role', () => {
    const m = systemModel(doc(), gen)
    expect(m.missing).toEqual([])
    expect(m.slots.info).toBeNull()
    expect(m.roles.map((r) => r.spec.name)).not.toContain('info')
  })

  it('an "info" scale fills the slot and adds the info pair, in Status', () => {
    const d = doc()
    d.scales.push(make('info', '#2F6FDB'))
    const m = systemModel(d, gen)
    expect(m.slots.info?.name).toBe('info')
    const info = m.roles.find((r) => r.spec.name === 'info')
    expect(info?.spec.group).toBe('status')
    expect(info?.light.ratio).toBeGreaterThanOrEqual(4.5)
    expect(info?.dark.ratio).toBeGreaterThanOrEqual(4.5)
    expect(semanticVars(info!.spec).map((v) => v.name)).toEqual(['color/info', 'color/info-foreground'])
    const plan = planSemantic(d, m, null, gen)
    expect(plan.rows.map((r) => r.name)).toContain('color/info')
  })

  it('any Library scale can be picked for it, and Preview as can show one there', () => {
    const picked = systemModel(setSlot(doc(), 'info', 'accent'), gen)
    expect(picked.roles.find((r) => r.spec.name === 'info')?.light.surface.label).toMatch(/^accent\//)
    const d = doc()
    const teal = d.scales.find((s) => s.name === 'teal')!
    const preview = systemModel(d, gen, { slot: 'info', scale: teal })
    expect(preview.roles.find((r) => r.spec.name === 'info')?.light.surface.label).toMatch(/^teal\//)
    expect(resolveSlots(d).info).toBeNull()
  })

  it('"None" keeps the slot empty, even with a scale named info', () => {
    const d = doc()
    d.scales.push(make('info', '#2F6FDB'))
    expect(resolveSlots(setSlot(d, 'info', 'none')).info).toBeNull()
    expect(systemModel(setSlot(d, 'info', 'none'), gen).roles.map((r) => r.spec.name)).not.toContain('info')
  })
})

describe('primitives named by color (v0.3 review)', () => {
  it('hue names: plain name first, then finer ones of the same family', () => {
    expect(hueNames(150)[0]).toBe('green')
    expect(hueNames(80)[0]).toBe('amber')
    expect(hueNames(27)[0]).toBe('red')
    expect(hueNames(250)[0]).toBe('blue')
    expect(hueNames(27).slice(0, 2)).toEqual(['red', 'crimson'])
    expect(hueNames(-10)).toEqual(hueNames(350))
  })

  it('a taken name moves to a finer one, then to a number', () => {
    expect(hueScaleName(27, ['brand'])).toBe('red')
    expect(hueScaleName(27, ['Red'])).toBe('crimson')
    expect(hueScaleName(27, ['red', 'crimson', 'scarlet', 'cherry'])).toBe('red-2')
  })

  it('suggestions get unique color names; role names stay out of primitives', () => {
    const sug = suggestionsFor({ l: 0.68, c: 0.2, h: 45 })
    const names = suggestionNames(sug.filter((s) => s.kind !== 'harmony'), ['brand', 'green'])
    expect(names).toMatchObject({ neutral: 'neutral', success: 'emerald', warning: 'amber', critical: 'red', info: 'blue' })
    expect(Object.values(names)).not.toContain('success')
  })

  it('"Use 20°" renames a status suggestion to its new hue', () => {
    const critical = suggestionsFor({ l: 0.62, c: 0.2, h: 45 }).find((s) => s.role === 'critical')!
    expect(critical.name).toBe('red')
    const close = suggestionsFor({ l: 0.62, c: 0.2, h: 160 }).find((s) => s.role === 'success')!
    const moved = applySuggestedHue(close)
    expect(moved.name).toBe(hueNames(moved.source.h)[0])
    expect(moved.role).toBe('success')
  })

  it('added scales fill their empty slots, so roles work with color names', () => {
    const d = defaultState()
    const brand = make('brand', '#FE6B1B')
    d.scales = [brand]
    d.output.variables.scaleIds = [brand.id]
    const configs = [make('neutral', '#808080'), make('green', '#1E9E4A'), make('amber', '#E8A500'), make('red', '#D93025')]
    const roles = ['neutral', 'success', 'warning', 'critical'] as const
    const out = fillEmptySlots(addScales(d, configs), configs.map((c, i) => ({ slot: roles[i], scaleId: c.id })))
    const m = systemModel(out, gen)
    expect(m.missing).toEqual([])
    expect(m.slots.success?.name).toBe('green')
    expect(m.slots.critical?.name).toBe('red')
    const plan = planSemantic(out, m, null, gen)
    expect(plan.rows.map((r) => r.name)).toContain('color/success')
    const prims = plan.primitives.rows.map((r) => r.name)
    expect(prims.some((n) => n.startsWith('color/red/'))).toBe(true)
    expect(prims.some((n) => /^color\/(success|warning|critical)\//.test(n))).toBe(false)
  })

  it("doesn't take a slot that's already filled", () => {
    const d = doc()
    const extra = make('green', '#1E9E4A')
    const out = fillEmptySlots(addScales(d, [extra]), [{ slot: 'success', scaleId: extra.id }])
    expect(resolveSlots(out).success?.name).toBe('success')
  })
})

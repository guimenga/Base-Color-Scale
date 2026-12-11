/** Plans the semantic collection (SPEC §13): aliases to primitives in Light and Dark. Pure; the main thread only carries it out. */
import { variableName, webCodeSyntax, type ColorRef, type RGB, type ScaleResult } from '../engine/colorEngine'
import type { PluginState, ScaleConfig, VariablePrefs } from '../types/state'
import type { AliasTarget, BaseItem, FileCollection, SemanticItem, SemanticPayload, SystemIds, VariablesInfo, VariablesPlan } from '../types/variables'
import { ALL_SLOTS, customRole, defaultSystem, semanticCodeSyntax, semanticVars, usedBase, type SystemModel } from './system'
import { findCollection, planVariables, primitivesPayload } from './variables'

export const SEMANTIC_NAME = 'Semantic'
export const SPLIT_NAMES = { light: 'Semantic Light', dark: 'Semantic Dark' } as const

const BASE_RGB: Record<'white' | 'black', RGB> = { white: { r: 1, g: 1, b: 1 }, black: { r: 0, g: 0, b: 0 } }
const BASE_HEX: Record<'white' | 'black', string> = { white: '#FFFFFF', black: '#000000' }

export type SemanticStatus = 'new' | 'update' | 'unchanged' | 'conflict'

export interface SemanticRow extends SemanticItem {
  status: SemanticStatus
}

export interface SemanticPlan {
  /** Two collections exist already ("Semantic Light" + "Semantic Dark") and no "Semantic". */
  split: boolean
  /** The semantic collection(s) already exist. */
  exists: boolean
  rows: SemanticRow[]
  counts: Record<SemanticStatus, number>
  /** Primitives of the scales the roles use. */
  primitives: VariablesPlan
  base: (BaseItem & { status: 'new' | 'update' | 'unchanged' })[]
  /** Primitives (and base colors) to create or update first. */
  primitivesToWrite: number
}

/** Every scale a role uses (whole scales are exported as primitives), in rail order. */
function usedScales(doc: PluginState, model: SystemModel): ScaleConfig[] {
  const ids = new Set<string>()
  for (const r of model.roles) {
    for (const m of [r.light, r.dark]) {
      for (const c of [m.surface, m.ink]) {
        if (c.ref === 'white' || c.ref === 'black') continue
        const s = model.scaleFor(c.ref.scale)
        if (s) ids.add(s.id)
      }
    }
  }
  for (const s of ALL_SLOTS) {
    const c = model.slots[s]
    if (c) ids.add(c.id)
  }
  return doc.scales.filter((s) => ids.has(s.id))
}

function targetOf(ref: ColorRef, model: SystemModel): AliasTarget | null {
  if (ref === 'white' || ref === 'black') return { kind: 'base', which: ref }
  const config = model.scaleFor(ref.scale)
  const step = model.steps[ref.scale]?.[ref.step]
  return config && step ? { kind: 'step', scaleId: config.id, step: step.name } : null
}

export function planSemantic(
  doc: PluginState,
  model: SystemModel,
  info: VariablesInfo | null,
  generate: (c: ScaleConfig) => ScaleResult,
): SemanticPlan {
  const prefs: VariablePrefs = doc.output.variables
  const scales = usedScales(doc, model).map((config) => ({ config, result: generate(config) }))
  const primTarget = findCollection(info, prefs.collectionName)
  const primitives = planVariables(scales, prefs, info, primTarget)

  // Base colors live in the neutral group, e.g. color/neutral/white.
  const neutral = model.slots.neutral
  const inPrim = primTarget && info ? info.variables.filter((v) => v.collectionId === primTarget.id) : []
  const base: SemanticPlan['base'] = neutral
    ? usedBase(model.roles).map((which) => {
        const name = variableName(prefs.namePattern.trim(), neutral.name, which)
        const id = doc.system?.baseIds?.[which]
        const v = inPrim.find((x) => x.id === id) ?? inPrim.find((x) => x.name === name && x.type === 'COLOR')
        const item: BaseItem = { which, name, rgb: BASE_RGB[which], ...(v ? { variableId: v.id } : {}) }
        if (!v) return { ...item, status: 'new' as const }
        const vals = Object.values(v.values)
        const same =
          v.name === name &&
          vals.length > 0 &&
          vals.every((x) => x.kind === 'color' && x.hex === BASE_HEX[which]) &&
          v.scopes.length === 0 &&
          v.hiddenFromPublishing === prefs.hideFromPublishing &&
          (!prefs.codeSyntax || v.webSyntax === webCodeSyntax(name))
        return { ...item, status: same ? ('unchanged' as const) : ('update' as const) }
      })
    : []

  // Expected alias ids, when the primitive already exists and needs no new variable.
  const primId = (t: AliasTarget): string | undefined => {
    if (t.kind === 'base') return base.find((b) => b.which === t.which)?.variableId
    return primitives.rows.find((r) => r.scaleId === t.scaleId && r.step === t.step && r.reason !== 'type')?.variableId
  }

  const single = findCollection(info, SEMANTIC_NAME)
  const lightCol = findCollection(info, SPLIT_NAMES.light)
  const darkCol = findCollection(info, SPLIT_NAMES.dark)
  const split = !single && lightCol !== null && darkCol !== null
  const exists = split || single !== null
  const ids = doc.system?.variableIds ?? {}
  const vars = info?.variables ?? []

  const rows: SemanticRow[] = []
  for (const role of model.roles) {
    for (const sv of semanticVars(role.spec, customRole(doc.system, role.spec.name)?.kind === 'text')) {
      const light = targetOf(role.light[sv.part].ref, model)
      const dark = targetOf(role.dark[sv.part].ref, model)
      if (!light || !dark) continue
      const item: SemanticItem = { name: sv.name, role: sv.role, scopes: sv.scopes, light, dark }
      const check = (col: FileCollection | null, key: string, modes: { mode: string; target: AliasTarget }[]): SemanticStatus => {
        if (!col) return 'new'
        const inCol = vars.filter((v) => v.collectionId === col.id)
        const v = inCol.find((x) => x.id === ids[key]) ?? inCol.find((x) => x.name === sv.name)
        if (!v) return 'new'
        if (v.type !== 'COLOR') return 'conflict'
        const ok =
          v.name === sv.name &&
          v.webSyntax === semanticCodeSyntax(sv.name) &&
          v.scopes.length === sv.scopes.length &&
          sv.scopes.every((s) => v.scopes.includes(s)) &&
          modes.every(({ mode, target }) => {
            const m = col.modes.find((x) => x.name === mode)
            const val = m ? v.values[m.modeId] : undefined
            const want = primId(target)
            return val !== undefined && val.kind === 'alias' && want !== undefined && val.id === want
          })
        return ok ? 'unchanged' : 'update'
      }
      let status: SemanticStatus
      if (split) {
        const a = check(lightCol, `light:${sv.name}`, [{ mode: 'Light', target: light }])
        const b = check(darkCol, `dark:${sv.name}`, [{ mode: 'Dark', target: dark }])
        status = a === 'conflict' || b === 'conflict' ? 'conflict' : a === b ? a : 'update'
      } else {
        status = check(single, sv.name, [
          { mode: 'Light', target: light },
          { mode: 'Dark', target: dark },
        ])
      }
      rows.push({ ...item, status })
    }
  }

  const count = (s: SemanticStatus): number => rows.filter((r) => r.status === s).length
  return {
    split,
    exists,
    rows,
    counts: { new: count('new'), update: count('update'), unchanged: count('unchanged'), conflict: count('conflict') },
    primitives,
    base,
    primitivesToWrite: primitives.counts.new + primitives.counts.update + base.filter((b) => b.status !== 'unchanged').length,
  }
}

/** Footer label, or null when everything is up to date. */
export function semanticLabel(plan: SemanticPlan): string | null {
  const c = plan.counts
  if (!plan.exists) return 'Create semantic collection'
  if (c.new + c.update === 0 && plan.primitivesToWrite === 0) return null
  return 'Update semantic collection'
}

/** The confirmation line when primitives are written first (SPEC §13). */
export function primitivesNote(plan: SemanticPlan): string | null {
  const p = plan.primitives.counts
  const b = plan.base.filter((x) => x.status !== 'unchanged')
  const created = p.new + b.filter((x) => x.status === 'new').length
  const updated = p.update + b.filter((x) => x.status === 'update').length
  if (created + updated === 0) return null
  const parts = [created > 0 ? `create ${created}` : '', updated > 0 ? `update ${updated}` : ''].filter(Boolean).join(' and ')
  return `This will first ${parts} ${created + updated === 1 ? 'primitive' : 'primitives'} in ${plan.primitives.collection.name}${plan.primitives.collection.id ? '' : ' (new)'}.`
}

export function semanticPayload(doc: PluginState, plan: SemanticPlan, split: boolean): SemanticPayload {
  return {
    // Same-named alias primitives are left alone here; roles that need them are skipped and reported.
    primitives: primitivesPayload(plan.primitives, doc.output.variables, 'skip', doc),
    base: plan.base.map(({ status: _s, ...b }) => b),
    split: split || plan.split,
    items: plan.rows.filter((r) => r.status !== 'conflict').map(({ status: _s, ...item }) => item),
    ids: doc.system?.variableIds ?? {},
    state: doc,
  }
}

/** Stores semantic and base ids in the state (shared by the main thread and the UI). */
export function applySystemIds(state: PluginState, ids: SystemIds | undefined): PluginState {
  if (!ids) return state
  const sys = state.system ?? defaultSystem()
  return { ...state, system: { ...sys, variableIds: ids.variableIds, baseIds: ids.baseIds } }
}

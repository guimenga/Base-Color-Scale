/**
 * Pure planning for "Add to library" (SPEC §12): validates the name pattern,
 * matches scale steps with the variables already in the file and builds the
 * payload. The main thread only executes the plan.
 */
import { variableName, webCodeSyntax, type ScaleResult } from '../engine/colorEngine'
import type { PluginState, ScaleConfig, VariablePrefs } from '../types/state'
import type {
  FileCollection,
  PlanRow,
  PrimitivesPayload,
  RemovedGroup,
  RemovedStepMap,
  VariableIdMap,
  VariablesInfo,
  VariablesPlan,
} from '../types/variables'

/** Returns a message when the pattern cannot be used, else null. */
export function patternError(pattern: string, scaleCount: number): string | null {
  const p = pattern.trim()
  if (p === '') return 'Enter a name pattern'
  if (!p.includes('{step}')) return 'The pattern needs {step}'
  if (scaleCount > 1 && !p.includes('{scale}')) return 'With more than one scale, the pattern needs {scale}'
  if (p.startsWith('/') || p.endsWith('/')) return 'No “/” at the start or end'
  if (p.includes('//')) return 'No empty group (“//”)'
  return null
}

export function findCollection(info: VariablesInfo | null, name: string): FileCollection | null {
  return info?.collections.find((c) => c.name === name) ?? null
}

/** A collection name that is not taken yet ("Primitives", "Primitives 2", …). */
export function uniqueCollectionName(info: VariablesInfo | null, base: string): string {
  if (!findCollection(info, base)) return base
  let i = 2
  while (findCollection(info, `${base} ${i}`)) i++
  return `${base} ${i}`
}

export function planVariables(
  scales: { config: ScaleConfig; result: ScaleResult }[],
  prefs: VariablePrefs,
  info: VariablesInfo | null,
  target: FileCollection | null,
): VariablesPlan {
  const inTarget = target && info ? info.variables.filter((v) => v.collectionId === target.id) : []
  const used = new Set<string>()
  const rows: PlanRow[] = []

  for (const { config, result } of scales) {
    for (const step of result.steps) {
      const name = variableName(prefs.namePattern.trim(), config.name, step.name)
      const base = { scaleId: config.id, scaleName: config.name, step: step.name, name, hex: step.hex, rgb: step.rgb, changes: [] as string[] }
      const storedId = config.variableIds?.[step.name]
      const v =
        inTarget.find((x) => x.id === storedId && !used.has(x.id)) ?? inTarget.find((x) => x.name === name && !used.has(x.id)) ?? null
      if (!v) {
        rows.push({ ...base, status: 'new' })
        continue
      }
      used.add(v.id)
      if (v.type !== 'COLOR') {
        rows.push({ ...base, status: 'conflict', reason: 'type' })
        continue
      }
      const values = Object.values(v.values)
      if (values.some((x) => x.kind === 'alias')) {
        rows.push({ ...base, status: 'conflict', reason: 'alias', variableId: v.id })
        continue
      }
      const changes: string[] = []
      if (v.name !== name) changes.push('name')
      if (values.length === 0 || values.some((x) => x.kind !== 'color' || x.hex !== step.hex)) changes.push('value')
      if (v.hiddenFromPublishing !== prefs.hideFromPublishing) changes.push('publishing')
      if (v.scopes.length > 0) changes.push('scopes')
      if (prefs.codeSyntax && v.webSyntax !== webCodeSyntax(name)) changes.push('code syntax')
      rows.push({ ...base, status: changes.length > 0 ? 'update' : 'unchanged', variableId: v.id, changes })
    }
  }

  const removed: RemovedGroup[] = []
  const exists = new Map((info?.variables ?? []).map((v) => [v.id, v]))
  for (const { config, result } of scales) {
    const names = new Set(result.steps.map((s) => s.name))
    const gone = Object.entries(config.variableIds ?? {})
      .filter(([step, id]) => !names.has(step) && exists.has(id))
      .map(([step, id]) => ({ id, step, name: exists.get(id)?.name ?? step }))
    if (gone.length > 0) removed.push({ scaleId: config.id, scaleName: config.name, variables: gone })
  }

  const count = (f: (r: PlanRow) => boolean): number => rows.filter(f).length
  return {
    collection: { id: target?.id ?? null, name: target?.name ?? prefs.collectionName, modeCount: target?.modes.length ?? 1 },
    rows,
    removed,
    counts: {
      new: count((r) => r.status === 'new'),
      update: count((r) => r.status === 'update'),
      unchanged: count((r) => r.status === 'unchanged'),
      alias: count((r) => r.reason === 'alias'),
      type: count((r) => r.reason === 'type'),
    },
  }
}

/** "Create 55 variables", "Update 11 variables", "Create 44, update 11", or null when there is nothing to write. Aliases count as updates. */
export function writeLabel(counts: VariablesPlan['counts']): string | null {
  const create = counts.new
  const update = counts.update + counts.alias
  const plural = (n: number): string => (n === 1 ? 'variable' : 'variables')
  if (create > 0 && update > 0) return `Create ${create}, update ${update}`
  if (create > 0) return `Create ${create} ${plural(create)}`
  if (update > 0) return `Update ${update} ${plural(update)}`
  return null
}

export function primitivesPayload(
  plan: VariablesPlan,
  prefs: VariablePrefs,
  aliases: 'skip' | 'overwrite',
  state: PluginState,
): PrimitivesPayload {
  const items = plan.rows
    .filter((r) => r.reason !== 'type' && !(r.reason === 'alias' && aliases === 'skip'))
    .map((r) => ({
      scaleId: r.scaleId,
      step: r.step,
      name: r.name,
      rgb: r.rgb,
      ...(r.variableId ? { variableId: r.variableId } : {}),
      write: r.status !== 'unchanged',
      ...(r.reason === 'alias' ? { overwriteAlias: true } : {}),
    }))
  return {
    collection: plan.collection.id ? { id: plan.collection.id } : { newName: plan.collection.name },
    items,
    codeSyntax: prefs.codeSyntax,
    hideFromPublishing: prefs.hideFromPublishing,
    state,
  }
}

/**
 * Stores written variable ids (and drops deleted ones) in the state. Used by
 * both threads so the saved JSON and the UI's state stay identical.
 */
export function applyVariableIds(state: PluginState, ids: VariableIdMap, removed: RemovedStepMap = {}): PluginState {
  return {
    ...state,
    scales: state.scales.map((s) => {
      const add = ids[s.id]
      const drop = removed[s.id]
      if (!add && !drop) return s
      const next: Record<string, string> = {}
      for (const [step, id] of Object.entries(s.variableIds ?? {})) if (!drop?.includes(step)) next[step] = id
      Object.assign(next, add ?? {})
      return { ...s, variableIds: next }
    }),
  }
}

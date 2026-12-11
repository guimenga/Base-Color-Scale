/**
 * Pure planning for "Add to library" (SPEC §12): validates the name pattern,
 * matches scale steps with the variables already in the file and builds the
 * payload. The main thread only executes the plan.
 */
import { variableName, webCodeSyntax, type RGB, type ScaleResult } from '../engine/colorEngine'
import type { PluginState, ScaleConfig, VariablePrefs } from '../types/state'
import type {
  FileCollection,
  FileVariable,
  FileVariableValue,
  PlanRow,
  PrimitivesPayload,
  RemovedGroup,
  RemovedStepMap,
  VariableIdMap,
  VariableValueMap,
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

/** An imported scale's own collection, if it still exists (v0.4). */
export function importedCollection(config: ScaleConfig, info: VariablesInfo | null): FileCollection | null {
  const id = config.importedFrom?.collectionId
  return id ? info?.collections.find((c) => c.id === id) ?? null : null
}

/** The variable name of an imported scale's step: the existing name, or the group path plus the step for new steps. */
export function importedVariableName(config: ScaleConfig, step: string): string {
  return config.variableNames?.[step] ?? `${config.importedFrom?.group ?? config.name}/${step}`
}

/** The color in a collection's default mode (imported scales compare and write only that mode). */
export function defaultModeValue(v: FileVariable, collection: FileCollection): FileVariableValue | undefined {
  const mode = collection.defaultModeId ?? collection.modes[0]?.modeId
  return mode ? v.values[mode] : undefined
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
    const own = importedCollection(config, info)
    if (own && info) {
      // Imported (v0.4): match in its own collection and change only the default-mode value, in place.
      const inOwn = info.variables.filter((v) => v.collectionId === own.id)
      for (const step of result.steps) {
        const name = importedVariableName(config, step.name)
        const base = { scaleId: config.id, scaleName: config.name, step: step.name, name, hex: step.hex, rgb: step.rgb, changes: [] as string[], collectionId: own.id }
        const storedId = config.variableIds?.[step.name]
        const v = inOwn.find((x) => x.id === storedId && !used.has(x.id)) ?? inOwn.find((x) => x.name === name && !used.has(x.id)) ?? null
        if (!v) {
          rows.push({ ...base, status: 'new' })
          continue
        }
        used.add(v.id)
        const row = { ...base, name: v.name, variableId: v.id }
        if (v.type !== 'COLOR') {
          rows.push({ ...row, status: 'conflict', reason: 'type' })
          continue
        }
        const value = defaultModeValue(v, own)
        if (value?.kind === 'alias') {
          rows.push({ ...row, status: 'conflict', reason: 'alias' })
          continue
        }
        const changed = value?.kind !== 'color' || value.hex !== step.hex
        rows.push({ ...row, status: changed ? 'update' : 'unchanged', changes: changed ? ['value'] : [] })
      }
      continue
    }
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
      ...(r.collectionId ? { inPlace: { collectionId: r.collectionId } } : {}),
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
export function applyVariableIds(state: PluginState, ids: VariableIdMap, removed: RemovedStepMap = {}, values: VariableValueMap = {}): PluginState {
  return {
    ...state,
    scales: state.scales.map((s) => {
      const add = ids[s.id]
      const drop = removed[s.id]
      const written = values[s.id]
      if (!add && !drop && !written) return s
      const next: Record<string, string> = {}
      for (const [step, id] of Object.entries(s.variableIds ?? {})) if (!drop?.includes(step)) next[step] = id
      Object.assign(next, add ?? {})
      const nextValues: Record<string, string> = {}
      for (const [step, hex] of Object.entries(s.variableValues ?? {})) if (!drop?.includes(step)) nextValues[step] = hex
      Object.assign(nextValues, written ?? {})
      const out: ScaleConfig = { ...s, variableIds: next }
      if (Object.keys(nextValues).length > 0) out.variableValues = nextValues
      else delete out.variableValues
      return out
    }),
  }
}

/** A variable whose value was changed in Figma since the plugin wrote it (SPEC 14b). */
export interface DriftRow {
  scaleId: string
  scaleName: string
  step: string
  variableId: string
  /** The variable's name in the file. */
  name: string
  /** Hex the plugin last wrote. */
  recorded: string
  /** Hex in the file now, or null when it is now an alias (or not a color). */
  current: string | null
  /** The plugin's value now: what a rewrite writes. */
  rgb: RGB
  hex: string
  /** Imported scales (v0.4): their own collection, rewritten in place. */
  collectionId?: string
}

/**
 * Variables in the target collection whose value no longer matches what the
 * plugin recorded. Rows already equal to the plugin's current value are left
 * out (nothing to rewrite). Scales without records are skipped.
 */
export function variableDrift(scales: { config: ScaleConfig; result: ScaleResult }[], info: VariablesInfo | null, target: FileCollection | null): DriftRow[] {
  if (!info) return []
  const byId = new Map(info.variables.filter((v) => v.collectionId === target?.id).map((v) => [v.id, v]))
  const rows: DriftRow[] = []
  for (const { config, result } of scales) {
    // Imported scales (v0.4) live in their own collection and are compared on its default mode.
    const own = importedCollection(config, info)
    const pool = own ? new Map(info.variables.filter((v) => v.collectionId === own.id).map((v) => [v.id, v])) : byId
    for (const step of result.steps) {
      const recorded = config.variableValues?.[step.name]
      const id = config.variableIds?.[step.name]
      const v = id ? pool.get(id) : undefined
      if (!recorded || !id || !v) continue
      let current: string | null
      if (own) {
        const value = defaultModeValue(v, own)
        current = v.type === 'COLOR' && value?.kind === 'color' ? value.hex : null
      } else {
        const values = Object.values(v.values)
        const first = values[0]
        current = v.type === 'COLOR' && first?.kind === 'color' && values.every((x) => x.kind === 'color' && x.hex === first.hex) ? first.hex : null
      }
      if (current === recorded || current === step.hex) continue
      rows.push({ scaleId: config.id, scaleName: config.name, step: step.name, variableId: id, name: v.name, recorded, current, rgb: step.rgb, hex: step.hex, ...(own ? { collectionId: own.id } : {}) })
    }
  }
  return rows
}

/** Rewrites just the drifted variables with the plugin's values (SPEC 14b). */
export function driftPayload(rows: DriftRow[], target: FileCollection | null, prefs: VariablePrefs, state: PluginState): PrimitivesPayload | null {
  // Only imported rows and no primitives collection: any of their collections serves as the payload's.
  const id = target?.id ?? rows.find((r) => r.collectionId)?.collectionId
  if (!id) return null
  return {
    collection: { id },
    items: rows.map((r) => ({
      scaleId: r.scaleId,
      step: r.step,
      name: r.name,
      rgb: r.rgb,
      variableId: r.variableId,
      write: true,
      ...(r.current === null ? { overwriteAlias: true } : {}),
      ...(r.collectionId ? { inPlace: { collectionId: r.collectionId } } : {}),
    })),
    codeSyntax: prefs.codeSyntax,
    hideFromPublishing: prefs.hideFromPublishing,
    state,
  }
}

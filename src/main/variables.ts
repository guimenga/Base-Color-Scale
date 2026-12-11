/**
 * Primitives (SPEC §12): reads local variables for the preview, writes what the
 * UI planned, and deletes variables only after the user confirmed in the UI.
 * Only local collections are read or written.
 */
import { rgbToHex, toFigmaColor, webCodeSyntax } from '../engine/colorEngine'
import { applyVariableIds } from '../lib/variables'
import type { OperationResult } from '../types/events'
import type { DeleteVariablesPayload, FileVariableValue, PrimitivesPayload, RemovedStepMap, VariableIdMap, VariableValueMap, VariablesInfo } from '../types/variables'
import { saveDocumentState } from './state'

export function isAlias(v: VariableValue): v is VariableAlias {
  return typeof v === 'object' && v !== null && 'type' in v && v.type === 'VARIABLE_ALIAS'
}

function isColor(v: VariableValue): v is RGB | RGBA {
  return typeof v === 'object' && v !== null && 'r' in v && 'g' in v && 'b' in v
}

function readValue(v: VariableValue): FileVariableValue {
  if (isAlias(v)) return { kind: 'alias', id: v.id }
  if (isColor(v)) return { kind: 'color', hex: rgbToHex({ r: v.r, g: v.g, b: v.b }) }
  return { kind: 'other' }
}

export async function readVariables(): Promise<VariablesInfo> {
  const [collections, variables] = await Promise.all([figma.variables.getLocalVariableCollectionsAsync(), figma.variables.getLocalVariablesAsync()])
  return {
    collections: collections.map((c) => ({ id: c.id, name: c.name, modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })), defaultModeId: c.defaultModeId })),
    variables: variables.map((v) => {
      const values: Record<string, FileVariableValue> = {}
      for (const [modeId, value] of Object.entries(v.valuesByMode)) values[modeId] = readValue(value)
      const out = {
        id: v.id,
        name: v.name,
        collectionId: v.variableCollectionId,
        type: v.resolvedType,
        values,
        hiddenFromPublishing: v.hiddenFromPublishing,
        scopes: [...v.scopes],
      }
      return v.codeSyntax.WEB !== undefined ? { ...out, webSyntax: v.codeSyntax.WEB } : out
    }),
  }
}

function countText(created: number, updated: number, skipped: number): string {
  const plural = (n: number): string => (n === 1 ? 'variable' : 'variables')
  let text: string
  if (created > 0 && updated > 0) text = `Created ${created}, updated ${updated} variables`
  else if (created > 0) text = `Created ${created} ${plural(created)}`
  else if (updated > 0) text = `Updated ${updated} ${plural(updated)}`
  else text = 'Variables already up to date'
  return skipped > 0 ? `${text} · skipped ${skipped}` : text
}

export interface PrimitivesOutcome {
  collection: VariableCollection
  ids: VariableIdMap
  /** Hex now in each variable the plugin wrote or matched. */
  values: VariableValueMap
  created: number
  updated: number
  skipped: number
  warnings: string[]
}

/** Writes primitives without saving the state or closing the undo step (shared with the semantic write). */
export async function writePrimitivesCore(p: PrimitivesPayload): Promise<PrimitivesOutcome | { error: string }> {
  let collection: VariableCollection
  if ('id' in p.collection) {
    const found = await figma.variables.getVariableCollectionByIdAsync(p.collection.id)
    if (!found || found.remote) return { error: 'The collection no longer exists. Pick another one.' }
    collection = found
  } else {
    collection = figma.variables.createVariableCollection(p.collection.newName)
    collection.renameMode(collection.modes[0].modeId, 'Value')
  }

  // Fresh look at the collections, in case they changed since the UI planned.
  const local = await figma.variables.getLocalVariablesAsync()
  interface Target {
    collection: VariableCollection
    byName: Map<string, Variable>
    byId: Map<string, Variable>
    vars: Variable[]
  }
  const targetFor = (c: VariableCollection): Target => {
    const vars = local.filter((v) => v.variableCollectionId === c.id)
    return { collection: c, vars, byName: new Map(vars.map((v) => [v.name, v])), byId: new Map(vars.map((v) => [v.id, v])) }
  }
  const main = targetFor(collection)
  // Imported scales (v0.4) write back to their own collection.
  const own = new Map<string, Target | null>()
  const ownTarget = async (id: string): Promise<Target | null> => {
    if (!own.has(id)) {
      const c = await figma.variables.getVariableCollectionByIdAsync(id)
      own.set(id, c && !c.remote ? targetFor(c) : null)
    }
    return own.get(id) ?? null
  }

  const ids: VariableIdMap = {}
  const values: VariableValueMap = {}
  const record = (item: PrimitivesPayload['items'][number], id: string): void => {
    ids[item.scaleId] = { ...ids[item.scaleId], [item.step]: id }
    values[item.scaleId] = { ...values[item.scaleId], [item.step]: rgbToHex(item.rgb) }
  }
  const warnings: string[] = []
  let created = 0
  let updated = 0
  let skipped = 0

  for (const item of p.items) {
    try {
      const t = item.inPlace ? await ownTarget(item.inPlace.collectionId) : main
      if (!t) {
        skipped++
        warnings.push(`${item.name}: its collection no longer exists`)
        continue
      }
      let v = item.variableId ? t.byId.get(item.variableId) ?? null : null
      if (!v) {
        const same = t.byName.get(item.name)
        if (same) {
          const alias = Object.values(same.valuesByMode).some(isAlias)
          if (same.resolvedType !== 'COLOR' || (alias && !item.overwriteAlias)) {
            skipped++
            warnings.push(`${item.name} already exists and was skipped`)
            continue
          }
          v = same
        }
      }
      if (!item.write && v) {
        record(item, v.id)
        continue
      }
      const color = toFigmaColor(item.rgb)
      if (item.inPlace) {
        // In place: the default mode only; name, scopes, publishing and code syntax stay the user's.
        if (!v) {
          v = figma.variables.createVariable(item.name, t.collection, 'COLOR')
          // A new step copies the settings of a variable in the same group.
          const group = item.name.slice(0, item.name.lastIndexOf('/') + 1)
          const sibling = t.vars.find((x) => group !== '' && x.name.startsWith(group))
          if (sibling) {
            v.scopes = [...sibling.scopes]
            v.hiddenFromPublishing = sibling.hiddenFromPublishing
          }
          for (const mode of t.collection.modes) v.setValueForMode(mode.modeId, color)
          created++
        } else {
          v.setValueForMode(t.collection.defaultModeId, color)
          updated++
        }
        record(item, v.id)
        continue
      }
      if (!v) {
        v = figma.variables.createVariable(item.name, collection, 'COLOR')
        created++
      } else {
        if (v.name !== item.name) v.name = item.name
        updated++
      }
      for (const mode of collection.modes) v.setValueForMode(mode.modeId, color)
      v.scopes = []
      v.hiddenFromPublishing = p.hideFromPublishing
      if (p.codeSyntax) v.setVariableCodeSyntax('WEB', webCodeSyntax(item.name))
      record(item, v.id)
    } catch (err) {
      skipped++
      warnings.push(`${item.name}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return { collection, ids, values, created, updated, skipped, warnings }
}

export async function writePrimitives(p: PrimitivesPayload): Promise<OperationResult> {
  const out = await writePrimitivesCore(p)
  if ('error' in out) return { action: 'primitives', ok: false, message: out.error }
  const { ids, values, created, updated, skipped, warnings } = out
  saveDocumentState(applyVariableIds(p.state, ids, {}, values))
  figma.commitUndo()
  return { action: 'primitives', ok: true, message: countText(created, updated, skipped), created, updated, skipped, warnings, ids, values }
}

export async function deleteVariables(p: DeleteVariablesPayload): Promise<OperationResult> {
  const removed: RemovedStepMap = {}
  let deleted = 0
  for (const item of p.variables) {
    const v = await figma.variables.getVariableByIdAsync(item.id)
    if (v && !v.remote) {
      v.remove()
      deleted++
    }
    removed[item.scaleId] = [...(removed[item.scaleId] ?? []), item.step]
  }
  saveDocumentState(applyVariableIds(p.state, {}, removed))
  figma.commitUndo()
  return { action: 'delete-variables', ok: true, message: `Deleted ${deleted} ${deleted === 1 ? 'variable' : 'variables'}`, removed }
}

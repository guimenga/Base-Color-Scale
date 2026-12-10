/**
 * Semantic collection (SPEC §13): Light and Dark modes whose values alias the
 * primitives. Primitives and the white/black base colors are written first, in
 * the same undo step. Only local collections are written.
 */
import { toFigmaColor, webCodeSyntax } from '../engine/colorEngine'
import { applySystemIds, SEMANTIC_NAME, SPLIT_NAMES } from '../lib/semantic'
import { semanticCodeSyntax } from '../lib/system'
import { applyVariableIds } from '../lib/variables'
import type { OperationResult } from '../types/events'
import type { AliasTarget, SemanticPayload, SystemIds } from '../types/variables'
import { saveDocumentState } from './state'
import { isAlias, writePrimitivesCore } from './variables'

interface Target {
  collection: VariableCollection
  /** Key prefix for stored ids: "" or "light:" / "dark:". */
  prefix: string
  modes: { modeId: string; mode: 'light' | 'dark' }[]
}

function modeError(err: unknown): OperationResult {
  return {
    action: 'semantic',
    ok: false,
    modeLimit: true,
    message: `Figma didn't allow a second mode${err instanceof Error && err.message ? ` (${err.message})` : ''}.`,
  }
}

/** Finds or creates the semantic collection(s) and their Light/Dark modes, before anything else is written. */
async function prepareTargets(split: boolean): Promise<Target[] | OperationResult> {
  const local = await figma.variables.getLocalVariableCollectionsAsync()
  const byName = (name: string): VariableCollection | undefined => local.find((c) => c.name === name)

  if (split) {
    const one = (name: string, mode: 'light' | 'dark'): Target => {
      const label = mode === 'light' ? 'Light' : 'Dark'
      let c = byName(name)
      if (!c) {
        c = figma.variables.createVariableCollection(name)
        c.renameMode(c.modes[0].modeId, label)
      }
      const m = c.modes.find((x) => x.name === label) ?? c.modes[0]
      return { collection: c, prefix: `${mode}:`, modes: [{ modeId: m.modeId, mode }] }
    }
    return [one(SPLIT_NAMES.light, 'light'), one(SPLIT_NAMES.dark, 'dark')]
  }

  const existing = byName(SEMANTIC_NAME)
  if (!existing) {
    const c = figma.variables.createVariableCollection(SEMANTIC_NAME)
    c.renameMode(c.modes[0].modeId, 'Light')
    try {
      const dark = c.addMode('Dark')
      return [{ collection: c, prefix: '', modes: [{ modeId: c.modes[0].modeId, mode: 'light' }, { modeId: dark, mode: 'dark' }] }]
    } catch (err) {
      // Only the empty collection created a moment ago is removed; nothing else was written.
      c.remove()
      return modeError(err)
    }
  }
  const c = existing
  let light = c.modes.find((m) => m.name === 'Light')?.modeId
  let dark = c.modes.find((m) => m.name === 'Dark')?.modeId
  try {
    if (!light && c.modes.length === 1 && !dark) {
      c.renameMode(c.modes[0].modeId, 'Light')
      light = c.modes[0].modeId
    }
    if (!light) light = c.addMode('Light')
    if (!dark) dark = c.addMode('Dark')
  } catch (err) {
    return modeError(err)
  }
  return [{ collection: c, prefix: '', modes: [{ modeId: light, mode: 'light' }, { modeId: dark, mode: 'dark' }] }]
}

export async function writeSemantic(p: SemanticPayload): Promise<OperationResult> {
  const targets = await prepareTargets(p.split)
  if (!Array.isArray(targets)) return targets

  const prim = await writePrimitivesCore(p.primitives)
  if ('error' in prim) return { action: 'semantic', ok: false, message: prim.error }
  const warnings = [...prim.warnings]

  // White/black in the neutral group of the primitives collection.
  const primVars = (await figma.variables.getLocalVariablesAsync()).filter((v) => v.variableCollectionId === prim.collection.id)
  const baseIds: SystemIds['baseIds'] = {}
  let baseWritten = 0
  for (const b of p.base) {
    let v = (b.variableId ? primVars.find((x) => x.id === b.variableId) : undefined) ?? primVars.find((x) => x.name === b.name)
    if (v && (v.resolvedType !== 'COLOR' || (Object.values(v.valuesByMode).some(isAlias) && v.id !== b.variableId))) {
      warnings.push(`${b.name} already exists and was skipped`)
      continue
    }
    if (!v) v = figma.variables.createVariable(b.name, prim.collection, 'COLOR')
    else if (v.name !== b.name) v.name = b.name
    for (const m of prim.collection.modes) v.setValueForMode(m.modeId, toFigmaColor(b.rgb))
    v.scopes = []
    v.hiddenFromPublishing = p.primitives.hideFromPublishing
    if (p.primitives.codeSyntax) v.setVariableCodeSyntax('WEB', webCodeSyntax(b.name))
    baseIds[b.which] = v.id
    baseWritten++
  }

  const primitiveId = (t: AliasTarget): string | undefined => (t.kind === 'base' ? baseIds[t.which] : prim.ids[t.scaleId]?.[t.step])
  const cache = new Map<string, Variable | null>()
  const variable = async (id: string): Promise<Variable | null> => {
    if (!cache.has(id)) cache.set(id, await figma.variables.getVariableByIdAsync(id))
    return cache.get(id) ?? null
  }

  const variableIds: Record<string, string> = {}
  let created = 0
  let updated = 0
  let skipped = 0
  const all = await figma.variables.getLocalVariablesAsync()
  for (const t of targets) {
    const inCol = all.filter((v) => v.variableCollectionId === t.collection.id)
    for (const item of p.items) {
      const key = `${t.prefix}${item.name}`
      try {
        const aliases: { modeId: string; target: Variable }[] = []
        for (const m of t.modes) {
          const id = primitiveId(item[m.mode])
          const target = id ? await variable(id) : null
          if (target) aliases.push({ modeId: m.modeId, target })
        }
        if (aliases.length !== t.modes.length) {
          skipped++
          warnings.push(`${item.name}: its primitive was skipped, so it was not written`)
          continue
        }
        let v = inCol.find((x) => x.id === p.ids[key]) ?? inCol.find((x) => x.name === item.name) ?? null
        if (v && v.resolvedType !== 'COLOR') {
          skipped++
          warnings.push(`${item.name} already exists and is not a color, so it was skipped`)
          continue
        }
        if (!v) {
          v = figma.variables.createVariable(item.name, t.collection, 'COLOR')
          created++
        } else {
          if (v.name !== item.name) v.name = item.name
          updated++
        }
        for (const a of aliases) v.setValueForMode(a.modeId, figma.variables.createVariableAlias(a.target))
        v.scopes = [...item.scopes]
        v.hiddenFromPublishing = false
        v.setVariableCodeSyntax('WEB', semanticCodeSyntax(item.name))
        variableIds[key] = v.id
      } catch (err) {
        skipped++
        warnings.push(`${item.name}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }

  const system: SystemIds = { variableIds, baseIds }
  saveDocumentState(applySystemIds(applyVariableIds(p.state, prim.ids, {}, prim.values), system))
  figma.commitUndo()

  const primCount = prim.created + prim.updated + baseWritten
  const names = targets.map((t) => t.collection.name).join(' + ')
  let message = `${names}: ${created > 0 ? `created ${created}` : ''}${created > 0 && updated > 0 ? ', ' : ''}${updated > 0 ? `updated ${updated}` : ''}${created + updated === 0 ? 'nothing to write' : ''}`
  if (primCount > 0) message += ` · ${prim.collection.name}: ${primCount} written`
  if (skipped > 0 || prim.skipped > 0) message += ` · skipped ${skipped + prim.skipped}`
  return { action: 'semantic', ok: true, message, created, updated, skipped: skipped + prim.skipped, warnings, ids: prim.ids, values: prim.values, system }
}

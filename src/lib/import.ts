/**
 * v0.4 import (SPEC 14d A): finds color groups in this file's local collections and turns them
 * into Library scales fitted to their colors. Pure: nothing is read from or written to the file here.
 */
import { fitScale, hexToRgb, relativeLuminance, type FitResult } from '../engine/colorEngine'
import type { PluginState, ScaleConfig } from '../types/state'
import type { FileVariable, VariablesInfo } from '../types/variables'
import { uniqueName } from './names'
import { createScaleConfig } from './state'
import { defaultModeValue } from './variables'

export type SkipReason = 'aliases' | 'linked' | 'count'

export interface ImportStep {
  /** The variable's last path segment ("500"). */
  name: string
  hex: string
  variableId: string
  /** The variable's full name ("color/blue/500"). */
  variableName: string
}

export interface ImportGroup {
  /** collectionId + "|" + group path */
  key: string
  collectionId: string
  collectionName: string
  /** Path without the step ("color/blue"). */
  group: string
  /** Suggested scale name: the group's last segment ("blue"). */
  name: string
  /** Lightest first. */
  steps: ImportStep[]
  /** The collection has several modes and this group's values differ between them (the default mode is imported). */
  multiMode: boolean
  /** Name of the collection's default mode (the one imported). */
  modeName: string
  skip?: SkipReason
}

export const SKIP_TEXT: Record<SkipReason, string> = {
  aliases: 'Aliases, not colors (a semantic collection)',
  linked: 'Already linked to a scale',
  count: 'Needs 3–20 colors',
}

const isNumeric = (s: string): boolean => /^\d+(\.\d+)?$/.test(s)

/** A scale name from a path segment: lowercase a–z, 0–9 and "-". */
function slug(s: string): string {
  const out = s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
  return out === '' ? 'imported' : out
}

const luminance = (hex: string): number => {
  const rgb = hexToRgb(hex)
  return rgb ? relativeLuminance(rgb) : 0
}

/** Color groups in local collections, listed or with the reason they can't be imported. */
export function findImportGroups(info: VariablesInfo | null, doc: PluginState): ImportGroup[] {
  if (!info) return []
  const linked = new Set(doc.scales.flatMap((s) => Object.values(s.variableIds ?? {})))
  const out: ImportGroup[] = []
  for (const collection of info.collections) {
    const groups = new Map<string, FileVariable[]>()
    for (const v of info.variables) {
      if (v.collectionId !== collection.id || v.type !== 'COLOR') continue
      const cut = v.name.lastIndexOf('/')
      if (cut <= 0) continue
      const group = v.name.slice(0, cut)
      groups.set(group, [...(groups.get(group) ?? []), v])
    }
    for (const [group, vars] of groups) {
      const steps: ImportStep[] = []
      let aliases = 0
      let multiMode = false
      for (const v of vars) {
        const value = defaultModeValue(v, collection)
        if (value?.kind === 'alias') aliases++
        if (value?.kind !== 'color') continue
        if (collection.modes.length > 1 && Object.values(v.values).some((x) => x.kind !== 'color' || x.hex !== value.hex)) multiMode = true
        steps.push({ name: v.name.slice(group.length + 1), hex: value.hex, variableId: v.id, variableName: v.name })
      }
      // Numeric step names sort as numbers; others keep Figma's order. Then lightest first.
      if (steps.length > 0 && steps.every((s) => isNumeric(s.name))) steps.sort((a, b) => Number(a.name) - Number(b.name))
      if (steps.length > 1 && luminance(steps[0].hex) < luminance(steps[steps.length - 1].hex)) steps.reverse()
      const g: ImportGroup = {
        key: `${collection.id}|${group}`,
        collectionId: collection.id,
        collectionName: collection.name,
        group,
        name: slug(group.slice(group.lastIndexOf('/') + 1)),
        steps,
        multiMode,
        modeName: collection.modes.find((m) => m.modeId === (collection.defaultModeId ?? collection.modes[0]?.modeId))?.name ?? 'default',
      }
      if (aliases > steps.length) g.skip = 'aliases'
      else if (vars.some((v) => linked.has(v.id))) g.skip = 'linked'
      else if (steps.length < 3 || steps.length > 20) g.skip = 'count'
      out.push(g)
    }
  }
  return out
}

/** What an empty Library can import: the groups without a skip reason and the collections they come from. */
export function importable(info: VariablesInfo | null, doc: PluginState): { count: number; collections: string[] } {
  const ready = findImportGroups(info, doc).filter((g) => !g.skip)
  return { count: ready.length, collections: [...new Set(ready.map((g) => g.collectionName))] }
}

/** The fit for a group (only for groups without a skip reason). */
export function fitGroup(g: ImportGroup): FitResult {
  return fitScale(g.steps.map((s) => ({ name: s.name, hex: s.hex })))
}

/** "exact", "exact, 3 steps set by hand", plus which mode is imported when modes differ. */
export function fitNote(g: ImportGroup, fit: FitResult): string {
  const kept = fit.adjusted === 0 ? 'exact' : `exact, ${fit.adjusted} ${fit.adjusted === 1 ? 'step' : 'steps'} set by hand`
  return g.multiMode ? `${kept} · ${g.modeName} mode only` : kept
}

/**
 * A Library scale for a group, linked to its variables by id so sync status works at once.
 * Later writes update those variables in place (same collection, names and ids).
 */
export function importScale(g: ImportGroup, id: string, taken: string[], fit: FitResult = fitGroup(g)): ScaleConfig {
  const config = createScaleConfig({ id, name: uniqueName(g.name, taken), inputFormat: 'hex', params: fit.params })
  const ids: Record<string, string> = {}
  const values: Record<string, string> = {}
  const names: Record<string, string> = {}
  for (const s of g.steps) {
    ids[s.name] = s.variableId
    values[s.name] = s.hex
    names[s.name] = s.variableName
  }
  return { ...config, variableIds: ids, variableValues: values, variableNames: names, importedFrom: { collectionId: g.collectionId, group: g.group } }
}

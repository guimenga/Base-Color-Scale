/** Pure helpers for the list of scales: add, duplicate, move, delete (SPEC §9, R4). */
import { hueNames, oklchToRgb, rgbToHex, suggestScales, type OKLCH, type ScaleSuggestion } from '../engine/colorEngine'
import type { PluginState, ScaleConfig } from '../types/state'
import { areaOf } from './areas'
import { uniqueName } from './names'
import { createScaleConfig, defaultParams } from './state'

/**
 * A new scale from a source color. It copies the template's steps, naming and
 * curve presets (range, curves, chroma floor, hue shift), but not its edits
 * (overrides, locks, chroma peak), and pins to the closest step.
 */
export function newScaleConfig(id: string, name: string, source: string, template: ScaleConfig | null, taken: string[]): ScaleConfig {
  const params = defaultParams(source)
  if (template) {
    const t = template.params
    params.steps = t.steps
    params.naming = Array.isArray(t.naming) ? [...t.naming] : t.naming
    params.lightness = { ...t.lightness }
    params.chroma = { curve: t.chroma.curve, floor: t.chroma.floor }
    params.hueShift = t.hueShift
  }
  params.pinMode = 'pin'
  params.pinStep = 'auto'
  return createScaleConfig({ id, name: uniqueName(name, taken), inputFormat: template?.inputFormat ?? 'hex', params })
}

/** Appends scales, checks them for variables and selects the first one. */
export function addScales(doc: PluginState, configs: ScaleConfig[]): PluginState {
  if (configs.length === 0) return doc
  return {
    ...doc,
    scales: [...doc.scales, ...configs],
    activeView: { kind: 'scale', scaleId: configs[0].id },
    output: { ...doc.output, variables: { ...doc.output.variables, scaleIds: [...doc.output.variables.scaleIds, ...configs.map((c) => c.id)] } },
  }
}

/** A copy right after the original, with a unique name and no variable links. */
export function duplicateScale(doc: PluginState, id: string, newId: string): PluginState {
  const i = doc.scales.findIndex((s) => s.id === id)
  if (i < 0) return doc
  const src = doc.scales[i]
  const copy: ScaleConfig = {
    ...(JSON.parse(JSON.stringify(src)) as ScaleConfig),
    id: newId,
    name: uniqueName(src.name, doc.scales.map((s) => s.name)),
  }
  delete copy.variableIds
  delete copy.variableValues
  delete copy.importedFrom
  delete copy.variableNames
  const scales = [...doc.scales.slice(0, i + 1), copy, ...doc.scales.slice(i + 1)]
  const next: PluginState = { ...doc, scales, activeView: { kind: 'scale', scaleId: newId } }
  // Playground copies never write variables.
  return areaOf(src) === 'library' ? addToVariables(next, newId) : next
}

function addToVariables(doc: PluginState, id: string): PluginState {
  return { ...doc, output: { ...doc.output, variables: { ...doc.output.variables, scaleIds: [...doc.output.variables.scaleIds, id] } } }
}

/** Moves a scale up (−1) or down (+1) in the rail, past the next scale of the same area. */
export function moveScale(doc: PluginState, id: string, delta: -1 | 1): PluginState {
  const i = doc.scales.findIndex((s) => s.id === id)
  if (i < 0) return doc
  const area = areaOf(doc.scales[i])
  let j = i + delta
  while (j >= 0 && j < doc.scales.length && areaOf(doc.scales[j]) !== area) j += delta
  if (j < 0 || j >= doc.scales.length) return doc
  const scales = [...doc.scales]
  ;[scales[i], scales[j]] = [scales[j], scales[i]]
  return { ...doc, scales }
}

/** Removes a scale. If it was active, the next one of its area (or the previous) becomes active; with none left, the new-scale view. */
export function deleteScale(doc: PluginState, id: string): PluginState {
  const gone = doc.scales.find((s) => s.id === id)
  if (!gone) return doc
  const scales = doc.scales.filter((s) => s.id !== id)
  const area = areaOf(gone)
  let activeView = doc.activeView
  if (activeView.kind === 'scale' && activeView.scaleId === id) {
    const same = doc.scales.filter((s) => areaOf(s) === area)
    const k = same.findIndex((s) => s.id === id)
    const next = same[k + 1] ?? same[k - 1]
    activeView = next ? { kind: 'scale', scaleId: next.id } : { kind: 'new' }
  }
  if (activeView.kind === 'system' && !scales.some((s) => areaOf(s) === 'library')) activeView = { kind: 'new' }
  return {
    ...doc,
    scales,
    activeView,
    output: { ...doc.output, variables: { ...doc.output.variables, scaleIds: doc.output.variables.scaleIds.filter((x) => x !== id) } },
  }
}

export interface Suggestion extends ScaleSuggestion {
  /** The hue was moved away from the brand ("Use 20°"). */
  hueFixed: boolean
}

/** Engine suggestions (neutral, status, harmony) for a brand color. */
export function suggestionsFor(brand: OKLCH): Suggestion[] {
  return suggestScales(brand).map((s) => ({ ...s, hueFixed: false }))
}

/** Applies "Use 20°": same lightness and chroma at the suggested hue. A status scale's color name follows the new hue. */
export function applySuggestedHue(s: Suggestion): Suggestion {
  if (!s.warning) return s
  const source = { ...s.source, h: s.warning.suggestedHue }
  const name = s.kind === 'status' ? hueNames(source.h)[0] : s.name
  return { name, ...(s.role ? { role: s.role } : {}), kind: s.kind, selectedByDefault: s.selectedByDefault, source, hex: rgbToHex(oklchToRgb(source)), hueFixed: true }
}

/** A color name for a hue that no scale uses yet: the plain name, else a finer one, else numbered. */
export function hueScaleName(h: number, taken: string[]): string {
  const names = hueNames(h)
  const lower = new Set(taken.map((t) => t.toLowerCase()))
  return names.find((n) => !lower.has(n)) ?? uniqueName(names[0], taken)
}

/** Key of a suggestion in the Add scales list: its role, or its name for harmony. */
export const suggestionKey = (s: ScaleSuggestion): string => s.role ?? s.name

/** The names suggestions get when added, in order, so two of them never clash with each other or with existing scales. */
export function suggestionNames(items: ScaleSuggestion[], taken: string[]): Record<string, string> {
  const names = [...taken]
  const out: Record<string, string> = {}
  for (const s of items) {
    const name = s.kind === 'status' ? hueScaleName(s.source.h, names) : uniqueName(s.name, names)
    names.push(name)
    out[suggestionKey(s)] = name
  }
  return out
}

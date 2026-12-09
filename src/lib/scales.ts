/** Pure helpers for the list of scales: add, duplicate, move, delete (SPEC §9, R4). */
import { oklchToRgb, rgbToHex, suggestScales, type OKLCH, type ScaleSuggestion } from '../engine/colorEngine'
import type { PluginState, ScaleConfig } from '../types/state'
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
  const scales = [...doc.scales.slice(0, i + 1), copy, ...doc.scales.slice(i + 1)]
  return addToVariables({ ...doc, scales, activeView: { kind: 'scale', scaleId: newId } }, newId)
}

function addToVariables(doc: PluginState, id: string): PluginState {
  return { ...doc, output: { ...doc.output, variables: { ...doc.output.variables, scaleIds: [...doc.output.variables.scaleIds, id] } } }
}

/** Moves a scale up (−1) or down (+1) in the rail. */
export function moveScale(doc: PluginState, id: string, delta: -1 | 1): PluginState {
  const i = doc.scales.findIndex((s) => s.id === id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= doc.scales.length) return doc
  const scales = [...doc.scales]
  ;[scales[i], scales[j]] = [scales[j], scales[i]]
  return { ...doc, scales }
}

/** Removes a scale. If it was active, the next one (or the previous) becomes active; with none left, the new-scale view. */
export function deleteScale(doc: PluginState, id: string): PluginState {
  const i = doc.scales.findIndex((s) => s.id === id)
  if (i < 0) return doc
  const scales = doc.scales.filter((s) => s.id !== id)
  let activeView = doc.activeView
  if (activeView.kind === 'scale' && activeView.scaleId === id) {
    const next = scales[i] ?? scales[i - 1]
    activeView = next ? { kind: 'scale', scaleId: next.id } : { kind: 'new' }
  }
  if (activeView.kind === 'system' && scales.length === 0) activeView = { kind: 'new' }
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

/** Applies "Use 20°": same lightness and chroma at the suggested hue. */
export function applySuggestedHue(s: Suggestion): Suggestion {
  if (!s.warning) return s
  const source = { ...s.source, h: s.warning.suggestedHue }
  return { name: s.name, kind: s.kind, selectedByDefault: s.selectedByDefault, source, hex: rgbToHex(oklchToRgb(source)), hueFixed: true }
}

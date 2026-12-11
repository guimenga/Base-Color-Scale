/** Library and Playground (SPEC 14c): which scales belong where, and moving between them. Pure. */
import type { ActiveView, PluginState, ScaleArea, ScaleConfig } from '../types/state'
import { uniqueName } from './names'

export const areaOf = (s: ScaleConfig): ScaleArea => s.area ?? 'library'

export function inArea(doc: PluginState, area: ScaleArea): ScaleConfig[] {
  return doc.scales.filter((s) => areaOf(s) === area)
}

export const libraryScales = (doc: PluginState): ScaleConfig[] => inArea(doc, 'library')

/** The view an area opens on: its first scale, or the new-scale form. */
export function firstView(doc: PluginState, area: ScaleArea): ActiveView {
  const first = inArea(doc, area)[0]
  return first ? { kind: 'scale', scaleId: first.id } : { kind: 'new' }
}

/** Shows another area in the rail. */
export function setArea(doc: PluginState, area: ScaleArea): PluginState {
  if (doc.ui.area === area) return doc
  return { ...doc, ui: { ...doc.ui, area }, activeView: firstView(doc, area) }
}

/** The default name for a new scale in an area ("brand", or "test" in Playground), made unique. */
export function newScaleName(doc: PluginState, area: ScaleArea): string {
  return uniqueName(area === 'playground' ? 'test' : 'brand', doc.scales.map((s) => s.name))
}

/** Moves a Playground scale to Library (not a copy), checks it for variables and shows it there. */
export function moveToLibrary(doc: PluginState, id: string): PluginState {
  const scale = doc.scales.find((s) => s.id === id)
  if (!scale || areaOf(scale) === 'library') return doc
  const moved: ScaleConfig = { ...scale }
  delete moved.area
  const ids = doc.output.variables.scaleIds
  return {
    ...doc,
    scales: doc.scales.map((s) => (s.id === id ? moved : s)),
    activeView: { kind: 'scale', scaleId: id },
    ui: { ...doc.ui, area: 'library' },
    output: { ...doc.output, variables: { ...doc.output.variables, scaleIds: ids.includes(id) ? ids : [...ids, id] } },
  }
}

/** A Playground copy of a scale, without variable links, shown in Playground. */
export function copyToPlayground(doc: PluginState, id: string, newId: string): PluginState {
  const scale = doc.scales.find((s) => s.id === id)
  if (!scale) return doc
  const copy: ScaleConfig = {
    ...(JSON.parse(JSON.stringify(scale)) as ScaleConfig),
    id: newId,
    name: uniqueName(scale.name, doc.scales.map((s) => s.name)),
    area: 'playground',
  }
  delete copy.variableIds
  delete copy.variableValues
  delete copy.importedFrom
  delete copy.variableNames
  return { ...doc, scales: [...doc.scales, copy], activeView: { kind: 'scale', scaleId: newId }, ui: { ...doc.ui, area: 'playground' } }
}

/**
 * Pure helpers for PluginState: defaults, creation and validation/migration of
 * the JSON stored in the document. No Figma API, no DOM.
 */
import { DEFAULT_SCALE_PARAMS, parseColor, type ScaleParams, type StepOverride } from '../engine/colorEngine'
import type { InputFormat, OutputPrefs, PluginState, PreviewTab, ScaleConfig } from '../types/state'
import { firstView } from './areas'
import { migrateSystem } from './system'

export const STATE_VERSION = 1

export const DEFAULT_OUTPUT: OutputPrefs = {
  canvas: {
    layout: 'grid',
    scope: 'selected',
    labels: { step: true, hexOklch: true, wcag: true, contrastGrid: true, apca: false },
  },
  variables: {
    collectionName: 'Primitives',
    namePattern: 'color/{scale}/{step}',
    codeSyntax: true,
    hideFromPublishing: true,
    scaleIds: [],
  },
}

export function defaultState(): PluginState {
  return {
    version: STATE_VERSION,
    scales: [],
    activeView: { kind: 'new' },
    system: null,
    output: structuredCloneSafe(DEFAULT_OUTPUT),
    ui: { previewTab: 'in-use', previewMode: 'light', apca: false, pickerMode: 'hsv', pickerLevel: 'aa', area: 'library' },
  }
}

export function defaultParams(source: string): ScaleParams {
  return {
    ...DEFAULT_SCALE_PARAMS,
    lightness: { ...DEFAULT_SCALE_PARAMS.lightness },
    chroma: { ...DEFAULT_SCALE_PARAMS.chroma },
    source,
  }
}

export function createScaleConfig(input: { id: string; name: string; inputFormat: InputFormat; params: ScaleParams }): ScaleConfig {
  return { id: input.id, name: input.name, inputFormat: input.inputFormat, params: input.params, lockedSteps: [] }
}

export function newId(): string {
  const c: { randomUUID?: () => string } | undefined = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// ---------------------------------------------------------------------------
// Validation / migration
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const oneOf = <T extends string>(v: unknown, options: readonly T[]): v is T => isStr(v) && (options as readonly string[]).includes(v)

const PREVIEW_TABS: readonly PreviewTab[] = ['in-use', 'curves', 'contrast', 'variables', 'ui']

function readOverrides(v: unknown, steps: number): Record<number, StepOverride> | undefined {
  if (!isObj(v)) return undefined
  const out: Record<number, StepOverride> = {}
  for (const [k, raw] of Object.entries(v)) {
    const i = Number(k)
    if (!Number.isInteger(i) || i < 0 || i >= steps || !isObj(raw)) continue
    const ov: StepOverride = {}
    if (isNum(raw.l)) ov.l = raw.l
    if (isNum(raw.c)) ov.c = raw.c
    if (isNum(raw.h)) ov.h = raw.h
    if (ov.l !== undefined || ov.c !== undefined || ov.h !== undefined) out[i] = ov
  }
  return out
}

function readParams(v: unknown): ScaleParams | null {
  if (!isObj(v)) return null
  if (!isStr(v.source) || parseColor(v.source) === null) return null
  if (!isNum(v.steps) || v.steps < 3 || v.steps > 20) return null
  const steps = Math.round(v.steps)
  let naming: ScaleParams['naming']
  if (oneOf(v.naming, ['50-950', '100s', 'index'] as const)) naming = v.naming
  else if (Array.isArray(v.naming) && v.naming.every(isStr) && v.naming.length === steps) naming = v.naming
  else return null
  if (!oneOf(v.pinMode, ['pin', 'hue'] as const)) return null
  const pinStep = v.pinStep === 'auto' ? 'auto' : isNum(v.pinStep) ? Math.round(v.pinStep) : null
  if (pinStep === null) return null
  const L = v.lightness
  if (!isObj(L) || !isNum(L.max) || !isNum(L.min) || !oneOf(L.curve, ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const)) return null
  const C = v.chroma
  if (!isObj(C) || !oneOf(C.curve, ['smooth', 'linear', 'flat'] as const) || !isNum(C.floor)) return null
  if (C.peak !== undefined && !isNum(C.peak)) return null
  if (!isNum(v.hueShift)) return null
  const params: ScaleParams = {
    source: v.source,
    steps,
    naming,
    pinMode: v.pinMode,
    pinStep,
    lightness: { max: L.max, min: L.min, curve: L.curve },
    chroma: { curve: C.curve, floor: C.floor, ...(isNum(C.peak) ? { peak: C.peak } : {}) },
    hueShift: v.hueShift,
  }
  const overrides = readOverrides(v.overrides, steps)
  if (overrides && Object.keys(overrides).length > 0) params.overrides = overrides
  return params
}

function readScale(v: unknown): ScaleConfig | null {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.name)) return null
  if (!oneOf(v.inputFormat, ['hex', 'hsl', 'oklch'] as const)) return null
  const params = readParams(v.params)
  if (!params) return null
  const lockedSteps = Array.isArray(v.lockedSteps)
    ? v.lockedSteps.filter((i): i is number => isNum(i) && Number.isInteger(i) && i >= 0 && i < params.steps)
    : []
  const scale: ScaleConfig = { id: v.id, name: v.name, inputFormat: v.inputFormat, params, lockedSteps }
  if (isObj(v.variableIds)) {
    const ids: Record<string, string> = {}
    for (const [k, id] of Object.entries(v.variableIds)) if (isStr(id)) ids[k] = id
    scale.variableIds = ids
  }
  if (isObj(v.variableValues)) {
    const values: Record<string, string> = {}
    for (const [k, hex] of Object.entries(v.variableValues)) if (isStr(hex) && /^#[0-9A-F]{6}$/.test(hex)) values[k] = hex
    scale.variableValues = values
  }
  if (v.area === 'playground') scale.area = 'playground'
  if (isObj(v.importedFrom) && isStr(v.importedFrom.collectionId) && isStr(v.importedFrom.group)) {
    scale.importedFrom = { collectionId: v.importedFrom.collectionId, group: v.importedFrom.group }
  }
  if (isObj(v.variableNames)) {
    const names: Record<string, string> = {}
    for (const [k, n] of Object.entries(v.variableNames)) if (isStr(n)) names[k] = n
    scale.variableNames = names
  }
  return scale
}

function readOutput(v: unknown): OutputPrefs {
  const out = structuredCloneSafe(DEFAULT_OUTPUT)
  if (!isObj(v)) return out
  const c = v.canvas
  if (isObj(c)) {
    if (oneOf(c.layout, ['grid', 'row', 'column'] as const)) out.canvas.layout = c.layout
    if (oneOf(c.scope, ['selected', 'all'] as const)) out.canvas.scope = c.scope
    if (isObj(c.labels)) {
      for (const key of ['step', 'hexOklch', 'wcag', 'contrastGrid', 'apca'] as const) {
        const val = c.labels[key]
        if (isBool(val)) out.canvas.labels[key] = val
      }
    }
  }
  const vars = v.variables
  if (isObj(vars)) {
    if (isStr(vars.collectionName)) out.variables.collectionName = vars.collectionName
    if (isStr(vars.namePattern)) out.variables.namePattern = vars.namePattern
    if (isBool(vars.codeSyntax)) out.variables.codeSyntax = vars.codeSyntax
    if (isBool(vars.hideFromPublishing)) out.variables.hideFromPublishing = vars.hideFromPublishing
    if (Array.isArray(vars.scaleIds)) out.variables.scaleIds = vars.scaleIds.filter(isStr)
  }
  return out
}

/**
 * Parses the stored JSON. Returns null if it cannot be read (the caller then
 * starts fresh and keeps the raw string as a backup). Invalid scales are
 * dropped; unknown fields are ignored.
 */
export function migrateState(raw: string): PluginState | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isObj(data) || data.version !== STATE_VERSION || !Array.isArray(data.scales)) return null
  const scales: ScaleConfig[] = []
  for (const s of data.scales) {
    const scale = readScale(s)
    if (scale && !scales.some((o) => o.id === scale.id || o.name === scale.name)) scales.push(scale)
  }
  const state = defaultState()
  state.scales = scales
  state.output = readOutput(data.output)
  // Scales checked for variables (Library only): unknown ids are dropped; none checked (or never set) means all.
  const library = scales.filter((s) => s.area !== 'playground')
  const checked = state.output.variables.scaleIds.filter((id) => library.some((s) => s.id === id))
  state.output.variables.scaleIds = checked.length > 0 ? checked : library.map((s) => s.id)
  const ui = data.ui
  const area = isObj(ui) && ui.area === 'playground' ? 'playground' : 'library'
  const view = data.activeView
  const viewScale = isObj(view) && view.kind === 'scale' && isStr(view.scaleId) ? scales.find((s) => s.id === view.scaleId) : undefined
  if (viewScale) {
    state.activeView = { kind: 'scale', scaleId: viewScale.id }
    state.ui.area = viewScale.area ?? 'library'
  } else if (isObj(view) && view.kind === 'system' && library.length > 0) {
    state.activeView = { kind: 'system' }
  } else {
    state.ui.area = area
    state.activeView = firstView(state, area)
  }
  if (isObj(ui)) {
    if (oneOf(ui.previewTab, PREVIEW_TABS)) state.ui.previewTab = ui.previewTab
    if (oneOf(ui.previewMode, ['light', 'dark'] as const)) state.ui.previewMode = ui.previewMode
    if (isBool(ui.apca)) state.ui.apca = ui.apca
    if (oneOf(ui.pickerMode, ['hsv', 'oklch'] as const)) state.ui.pickerMode = ui.pickerMode
    if (oneOf(ui.pickerLevel, ['aa', 'aaa'] as const)) state.ui.pickerLevel = ui.pickerLevel
  }
  // Roles are kept by name; unknown ones are dropped and missing ones restored.
  state.system = migrateSystem(data.system)
  return state
}

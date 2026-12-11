import { createContext } from 'preact'
import { useContext } from 'preact/hooks'

import { parseColor, type ScaleParams } from '../engine/colorEngine'
import { createScaleConfig, defaultParams, defaultState } from '../lib/state'
import { copyToPlayground, moveToLibrary, newScaleName, setArea } from '../lib/areas'
import { addScales, deleteScale, duplicateScale, moveScale } from '../lib/scales'
import { applySystemIds } from '../lib/semantic'
import { applyVariableIds } from '../lib/variables'
import { fillEmptySlots } from '../lib/system'
import type { PaletteOnPage } from '../types/palette'
import type { ActiveView, CanvasPrefs, InputFormat, PluginState, PreviewTab, ScaleArea, ScaleConfig, Slot, UiPrefs, VariablePrefs } from '../types/state'
import type { RemovedStepMap, SystemIds, VariableIdMap, VariableValueMap, VariablesInfo } from '../types/variables'

export const DEFAULT_SOURCE = '#FE6B1B'

/** The R1 form before a scale exists. Not persisted. */
export interface Draft {
  name: string
  inputFormat: InputFormat
  /** Last valid source color. */
  source: string
  /** False while the color field holds text that does not parse. */
  inputValid: boolean
  pinMode: ScaleParams['pinMode']
  pinStep: ScaleParams['pinStep']
}

export type SectionId = 'source' | 'scale' | 'output'

/** UI-only state, not persisted. */
export interface LocalState {
  loaded: boolean
  recovered: boolean
  selectedStep: number | null
  sections: Record<SectionId, boolean>
  selection: { hasSolidFill: boolean; hex?: string }
  /** Contrast view: measure against white & black, or a custom background. */
  contrastMode: 'bw' | 'custom'
  /** Custom background, last valid color text. */
  customBg: string
  outputTab: 'canvas' | 'variables'
  /** "Replace existing" for Add palette to file. Checked by default (SPEC §11). */
  replaceExisting: boolean
  /** A write action is running in the main thread. */
  busy: boolean
  /** Local variables in the file; null until the main thread has answered. */
  variables: VariablesInfo | null
  /** The plugin's palettes on the current page (v0.4); null until the main thread reports. */
  palettes: PaletteOnPage[] | null
  /** Scale waiting for the delete confirmation. */
  deleting: string | null
  /** Role open in the pair editor (R8); its uses are highlighted in the UI preview. */
  selectedRole: string | null
  /** The last semantic write hit the plan's mode limit: offer two collections. */
  modeLimit: boolean
  /** Add scales popover is open; `only` pre-checks these suggestions (missing system scales). */
  /** Add scales popover; `tab` opens it on a given tab ("variables" = import). */
  addScales: null | { only: string[] | null; tab?: 'variables' }
  /** "Preview as…" in the UI tab: a scale shown in a slot of the sample app only (SPEC 14c). */
  previewAs: null | { slot: Slot; scaleId: string }
  /** The "Add role" form is open in the Custom group. */
  addingRole: boolean
}

export interface AppState {
  doc: PluginState
  draft: Draft
  local: LocalState
}

export type Action =
  | { type: 'LOADED'; state: PluginState | null; recovered: boolean }
  | { type: 'SELECTION'; hasSolidFill: boolean; hex?: string }
  | { type: 'DRAFT'; patch: Partial<Draft> }
  | { type: 'CREATE_SCALE'; id: string }
  | { type: 'UPDATE_SCALE'; id: string; update: (s: ScaleConfig) => ScaleConfig }
  | { type: 'SET_VIEW'; view: ActiveView }
  | { type: 'SET_TAB'; tab: PreviewTab }
  | { type: 'SELECT_STEP'; index: number | null }
  | { type: 'TOGGLE_SECTION'; id: SectionId; open?: boolean }
  | { type: 'SET_CANVAS'; patch: Partial<Omit<CanvasPrefs, 'labels'>>; labels?: Partial<CanvasPrefs['labels']> }
  | { type: 'SET_UI'; patch: Partial<Omit<UiPrefs, 'previewTab'>> }
  | { type: 'LOCAL'; patch: Partial<Pick<LocalState, 'contrastMode' | 'customBg' | 'outputTab' | 'replaceExisting' | 'busy' | 'deleting' | 'selectedRole' | 'modeLimit' | 'addScales' | 'previewAs' | 'addingRole'>> }
  | { type: 'SET_AREA'; area: ScaleArea }
  | { type: 'NEW_SCALE' }
  | { type: 'MOVE_TO_LIBRARY'; id: string }
  | { type: 'COPY_TO_PLAYGROUND'; id: string; newId: string }
  | { type: 'SET_VARIABLES'; patch: Partial<VariablePrefs> }
  | { type: 'VARIABLES_INFO'; info: VariablesInfo }
  | { type: 'PALETTES_INFO'; palettes: PaletteOnPage[] }
  | { type: 'APPLY_VARIABLE_IDS'; ids: VariableIdMap; removed: RemovedStepMap; values?: VariableValueMap; system?: SystemIds }
  | { type: 'UPDATE_DOC'; update: (doc: PluginState) => PluginState }
  | { type: 'ADD_SCALES'; configs: ScaleConfig[]; slots?: { slot: Slot; scaleId: string }[] }
  | { type: 'DUPLICATE_SCALE'; id: string; newId: string }
  | { type: 'MOVE_SCALE'; id: string; delta: -1 | 1 }
  | { type: 'DELETE_SCALE'; id: string }

export function initialAppState(): AppState {
  return {
    doc: defaultState(),
    draft: { name: 'brand', inputFormat: 'hex', source: DEFAULT_SOURCE, inputValid: true, pinMode: 'pin', pinStep: 'auto' },
    local: {
      loaded: false,
      recovered: false,
      selectedStep: null,
      sections: { source: true, scale: true, output: false },
      selection: { hasSolidFill: false },
      contrastMode: 'bw',
      customBg: '#F5F5F5',
      outputTab: 'canvas',
      replaceExisting: true,
      busy: false,
      variables: null,
      palettes: null,
      deleting: null,
      selectedRole: null,
      modeLimit: false,
      addScales: null,
      previewAs: null,
      addingRole: false,
    },
  }
}

export function draftParams(draft: Draft): ScaleParams {
  return { ...defaultParams(draft.source), pinMode: draft.pinMode, pinStep: draft.pinStep }
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'LOADED': {
      const doc = action.state ?? defaultState()
      const hasScale = doc.activeView.kind === 'scale'
      return {
        ...state,
        doc,
        local: {
          ...state.local,
          loaded: true,
          recovered: action.recovered,
          // An existing scale opens on the Scale section (R2); a new one on Source (R1).
          sections: { source: !hasScale, scale: hasScale, output: false },
        },
      }
    }
    case 'SELECTION':
      return { ...state, local: { ...state.local, selection: { hasSolidFill: action.hasSolidFill, hex: action.hex } } }
    case 'DRAFT':
      return { ...state, draft: { ...state.draft, ...action.patch } }
    case 'CREATE_SCALE': {
      const d = state.draft
      if (!d.inputValid || parseColor(d.source) === null) return state
      const scale = createScaleConfig({ id: action.id, name: d.name, inputFormat: d.inputFormat, params: draftParams(d) })
      // Playground scales never write variables, so they are not checked for them.
      const playground = state.doc.ui.area === 'playground'
      if (playground) scale.area = 'playground'
      const ids = state.doc.output.variables.scaleIds
      return {
        ...state,
        doc: {
          ...state.doc,
          scales: [...state.doc.scales, scale],
          activeView: { kind: 'scale', scaleId: action.id },
          output: { ...state.doc.output, variables: { ...state.doc.output.variables, scaleIds: playground ? ids : [...ids, action.id] } },
        },
        local: { ...state.local, selectedStep: null, sections: { source: false, scale: true, output: false } },
      }
    }
    case 'UPDATE_SCALE': {
      const scales = state.doc.scales.map((s) => (s.id === action.id ? action.update(s) : s))
      const active = scales.find((s) => s.id === action.id)
      const sel = state.local.selectedStep
      const selectedStep = active && sel !== null && sel >= active.params.steps ? null : sel
      return { ...state, doc: { ...state.doc, scales }, local: { ...state.local, selectedStep } }
    }
    case 'SET_VIEW':
      return { ...state, doc: { ...state.doc, activeView: action.view }, local: { ...state.local, selectedStep: null, selectedRole: null } }
    case 'SET_TAB':
      return { ...state, doc: { ...state.doc, ui: { ...state.doc.ui, previewTab: action.tab } } }
    case 'SELECT_STEP':
      return { ...state, local: { ...state.local, selectedStep: action.index } }
    case 'TOGGLE_SECTION': {
      const open = action.open ?? !state.local.sections[action.id]
      return { ...state, local: { ...state.local, sections: { ...state.local.sections, [action.id]: open } } }
    }
    case 'SET_CANVAS': {
      const canvas = state.doc.output.canvas
      const next: CanvasPrefs = { ...canvas, ...action.patch, labels: { ...canvas.labels, ...action.labels } }
      return { ...state, doc: { ...state.doc, output: { ...state.doc.output, canvas: next } } }
    }
    case 'SET_UI':
      return { ...state, doc: { ...state.doc, ui: { ...state.doc.ui, ...action.patch } } }
    case 'LOCAL':
      return { ...state, local: { ...state.local, ...action.patch } }
    case 'SET_VARIABLES':
      return { ...state, doc: { ...state.doc, output: { ...state.doc.output, variables: { ...state.doc.output.variables, ...action.patch } } } }
    case 'PALETTES_INFO':
      return { ...state, local: { ...state.local, palettes: action.palettes } }
    case 'VARIABLES_INFO':
      return { ...state, local: { ...state.local, variables: action.info } }
    case 'APPLY_VARIABLE_IDS':
      return { ...state, doc: applySystemIds(applyVariableIds(state.doc, action.ids, action.removed, action.values), action.system) }
    case 'UPDATE_DOC':
      return { ...state, doc: action.update(state.doc) }
    case 'ADD_SCALES': {
      // From the System view (missing scales), stay there.
      const doc = fillEmptySlots(addScales(state.doc, action.configs), action.slots ?? [])
      const keep = state.doc.activeView.kind === 'system'
      return { ...state, doc: keep ? { ...doc, activeView: state.doc.activeView } : doc, local: { ...state.local, selectedStep: null } }
    }
    case 'SET_AREA': {
      const doc = setArea(state.doc, action.area)
      if (doc === state.doc) return state
      return withView(state, doc)
    }
    case 'NEW_SCALE':
      return withView(state, { ...state.doc, activeView: { kind: 'new' } })
    case 'MOVE_TO_LIBRARY':
      return withView(state, moveToLibrary(state.doc, action.id))
    case 'COPY_TO_PLAYGROUND':
      return withView(state, copyToPlayground(state.doc, action.id, action.newId))
    case 'DUPLICATE_SCALE':
      return { ...state, doc: duplicateScale(state.doc, action.id, action.newId), local: { ...state.local, selectedStep: null } }
    case 'MOVE_SCALE':
      return { ...state, doc: moveScale(state.doc, action.id, action.delta) }
    case 'DELETE_SCALE': {
      const doc = deleteScale(state.doc, action.id)
      const toNew = doc.activeView.kind === 'new'
      if (toNew) return withView({ ...state, local: { ...state.local, deleting: null } }, doc)
      return {
        ...state,
        doc,
        local: { ...state.local, deleting: null, selectedStep: null, sections: toNew ? { source: true, scale: true, output: false } : state.local.sections },
      }
    }
  }
}

/** After the view changed area: clear selections; the new-scale form gets a free default name. */
function withView(state: AppState, doc: PluginState): AppState {
  const isNew = doc.activeView.kind === 'new'
  return {
    ...state,
    doc,
    draft: isNew ? { ...state.draft, name: newScaleName(doc, doc.ui.area), inputValid: true } : state.draft,
    local: {
      ...state.local,
      selectedStep: null,
      selectedRole: null,
      addingRole: false,
      addScales: null,
      sections: isNew ? { source: true, scale: true, output: false } : state.local.sections,
    },
  }
}

export function activeScale(doc: PluginState): ScaleConfig | null {
  const v = doc.activeView
  if (v.kind !== 'scale') return null
  return doc.scales.find((s) => s.id === v.scaleId) ?? null
}

export interface StoreValue {
  state: AppState
  dispatch: (action: Action) => void
}

export const StoreContext = createContext<StoreValue | null>(null)

export function useStore(): StoreValue {
  const v = useContext(StoreContext)
  if (!v) throw new Error('useStore outside StoreContext')
  return v
}

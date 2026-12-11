import type { EventHandler } from '@create-figma-plugin/utilities'

import type { PaletteOnPage, PalettePayload } from './palette'
import type { PluginState, WindowSize } from './state'
import type { DeleteVariablesPayload, PrimitivesPayload, RemovedStepMap, SemanticPayload, SystemIds, VariableIdMap, VariableValueMap, VariablesInfo } from './variables'

// main → UI ------------------------------------------------------------------

export interface StateLoadedHandler extends EventHandler {
  name: 'STATE_LOADED'
  /** `state` is null when the document has no saved state yet. `recovered` is true when saved state could not be read and was backed up. */
  handler: (payload: { state: PluginState | null; recovered: boolean }) => void
}

export interface SelectionChangedHandler extends EventHandler {
  name: 'SELECTION_CHANGED'
  handler: (payload: { hasSolidFill: boolean; hex?: string }) => void
}

export type SelectionColorResult = { hex: string } | { error: string }

/** The selected layer's top visible fill: a solid color, or an image's bytes to sample in the UI. */
export type SelectionPaintResult = { kind: 'solid'; hex: string } | { kind: 'image'; bytes: Uint8Array } | { error: string }

export interface SelectionPaintHandler extends EventHandler {
  name: 'SELECTION_PAINT'
  handler: (payload: SelectionPaintResult) => void
}

export interface SelectionColorHandler extends EventHandler {
  name: 'SELECTION_COLOR'
  handler: (payload: SelectionColorResult) => void
}

export interface OperationResult {
  action: 'palette' | 'primitives' | 'delete-variables' | 'semantic'
  ok: boolean
  /** Shown in the toast. */
  message: string
  created?: number
  updated?: number
  skipped?: number
  warnings?: string[]
  /** Variable ids written (primitives). Already saved in the document state by the main thread. */
  ids?: VariableIdMap
  /** Step names whose variables were deleted. Already saved in the document state by the main thread. */
  removed?: RemovedStepMap
  /** Hex written to each primitive (with ids). Already saved in the document state by the main thread. */
  values?: VariableValueMap
  /** Semantic and base ids written. Already saved in the document state by the main thread. */
  system?: SystemIds
  /** The plan allows one mode per collection: offer two collections instead. */
  modeLimit?: boolean
}

/** Result of a write action. The main thread has already shown a toast. */
export interface OperationResultHandler extends EventHandler {
  name: 'OPERATION_RESULT'
  handler: (payload: OperationResult) => void
}

/** Local variable collections and variables, in reply to READ_VARIABLES and after every variables write. */
export interface VariablesInfoHandler extends EventHandler {
  name: 'VARIABLES_INFO'
  handler: (info: VariablesInfo) => void
}

// UI → main ------------------------------------------------------------------

/** Sent once the UI has mounted; main replies with STATE_LOADED and SELECTION_CHANGED. */
export interface UiReadyHandler extends EventHandler {
  name: 'UI_READY'
  handler: () => void
}

export interface SaveStateHandler extends EventHandler {
  name: 'SAVE_STATE'
  handler: (state: PluginState) => void
}

/** The color picker's "Pick from selection": main replies with SELECTION_PAINT. */
export interface ReadSelectionPaintHandler extends EventHandler {
  name: 'READ_SELECTION_PAINT'
  handler: () => void
}

export interface ReadSelectionColorHandler extends EventHandler {
  name: 'READ_SELECTION_COLOR'
  handler: () => void
}

export interface ResizeHandler extends EventHandler {
  name: 'RESIZE'
  handler: (size: WindowSize) => void
}

export interface NotifyHandler extends EventHandler {
  name: 'NOTIFY'
  handler: (message: string) => void
}

/** "Add palette to file" (SPEC §11). One undo step. */
export interface AddPaletteHandler extends EventHandler {
  name: 'ADD_PALETTE'
  handler: (payload: PalettePayload) => void
}

/** The plugin's palettes on the current page (v0.4): sent on start, after palette writes, on page change and on request. */
export interface PalettesInfoHandler extends EventHandler {
  name: 'PALETTES_INFO'
  handler: (palettes: PaletteOnPage[]) => void
}

export interface ReadPalettesHandler extends EventHandler {
  name: 'READ_PALETTES'
  handler: () => void
}

export interface ReadVariablesHandler extends EventHandler {
  name: 'READ_VARIABLES'
  handler: () => void
}

/** "Add to library" (SPEC §12). One undo step; the variable ids are saved in the same step. */
export interface WritePrimitivesHandler extends EventHandler {
  name: 'WRITE_PRIMITIVES'
  handler: (payload: PrimitivesPayload) => void
}

/** Deletes variables whose steps are gone, after the user confirmed in the UI. One undo step. */
export interface DeleteVariablesHandler extends EventHandler {
  name: 'DELETE_VARIABLES'
  handler: (payload: DeleteVariablesPayload) => void
}


/** Writes the semantic collection (and the primitives it aliases) in one undo step. */
export interface WriteSemanticHandler extends EventHandler {
  name: 'WRITE_SEMANTIC'
  handler: (payload: SemanticPayload) => void
}

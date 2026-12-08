import type { EventHandler } from '@create-figma-plugin/utilities'

import type { PluginState, WindowSize } from './state'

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

export interface SelectionColorHandler extends EventHandler {
  name: 'SELECTION_COLOR'
  handler: (payload: SelectionColorResult) => void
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

// Later phases: ADD_PALETTE (Phase 2), WRITE_PRIMITIVES (Phase 3), WRITE_SEMANTIC (Phase 5), OPERATION_RESULT.

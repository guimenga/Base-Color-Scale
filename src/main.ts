import { emit, on, once, showUI } from '@create-figma-plugin/utilities'

import { addPalette } from './main/palette'
import { selectedSolidFill } from './main/selection'
import { loadDocumentState, loadWindowSize, MIN_WINDOW, saveDocumentState, saveWindowSize } from './main/state'
import type {
  AddPaletteHandler,
  NotifyHandler,
  OperationResultHandler,
  ReadSelectionColorHandler,
  ResizeHandler,
  SaveStateHandler,
  SelectionChangedHandler,
  SelectionColorHandler,
  StateLoadedHandler,
  UiReadyHandler,
} from './types/events'

export default async function (): Promise<void> {
  const size = await loadWindowSize()
  showUI({ width: size.width, height: size.height, title: 'Base Color Scale' })

  on<SaveStateHandler>('SAVE_STATE', (state) => {
    saveDocumentState(state)
  })

  on<ResizeHandler>('RESIZE', (next) => {
    const width = Math.max(MIN_WINDOW.width, Math.round(next.width))
    const height = Math.max(MIN_WINDOW.height, Math.round(next.height))
    figma.ui.resize(width, height)
    void saveWindowSize({ width, height })
  })

  on<ReadSelectionColorHandler>('READ_SELECTION_COLOR', () => {
    const hex = selectedSolidFill()
    emit<SelectionColorHandler>('SELECTION_COLOR', hex ? { hex } : { error: 'Select a layer with a solid fill' })
  })

  on<AddPaletteHandler>('ADD_PALETTE', (payload) => {
    addPalette(payload)
      .then((result) => {
        figma.notify(result.message, { error: !result.ok })
        emit<OperationResultHandler>('OPERATION_RESULT', result)
      })
      .catch((err: unknown) => {
        const message = `Could not add the palette: ${err instanceof Error ? err.message : String(err)}`
        figma.notify(message, { error: true })
        emit<OperationResultHandler>('OPERATION_RESULT', { ok: false, message })
      })
  })

  on<NotifyHandler>('NOTIFY', (message) => {
    figma.notify(message, { timeout: 1500 })
  })

  const sendSelection = (): void => {
    const hex = selectedSolidFill()
    emit<SelectionChangedHandler>('SELECTION_CHANGED', hex ? { hasSolidFill: true, hex } : { hasSolidFill: false })
  }
  figma.on('selectionchange', sendSelection)
  figma.on('currentpagechange', sendSelection)

  once<UiReadyHandler>('UI_READY', () => {
    emit<StateLoadedHandler>('STATE_LOADED', loadDocumentState())
    sendSelection()
  })
}

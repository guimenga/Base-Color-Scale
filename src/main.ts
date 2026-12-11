import { emit, on, once, showUI } from '@create-figma-plugin/utilities'

import { addPalette, listPalettes } from './main/palette'
import { selectedPaint, selectedSolidFill } from './main/selection'
import { writeSemantic } from './main/semantic'
import { deleteVariables, readVariables, writePrimitives } from './main/variables'
import { loadDocumentState, loadWindowSize, MIN_WINDOW, saveDocumentState, saveWindowSize } from './main/state'
import type {
  AddPaletteHandler,
  DeleteVariablesHandler,
  PalettesInfoHandler,
  ReadPalettesHandler,
  OperationResult,
  ReadVariablesHandler,
  VariablesInfoHandler,
  WritePrimitivesHandler,
  WriteSemanticHandler,
  NotifyHandler,
  OperationResultHandler,
  ReadSelectionColorHandler,
  ReadSelectionPaintHandler,
  ResizeHandler,
  SaveStateHandler,
  SelectionChangedHandler,
  SelectionColorHandler,
  SelectionPaintHandler,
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

  on<ReadSelectionPaintHandler>('READ_SELECTION_PAINT', () => {
    selectedPaint()
      .then((res) => emit<SelectionPaintHandler>('SELECTION_PAINT', res))
      .catch((err: unknown) => emit<SelectionPaintHandler>('SELECTION_PAINT', { error: err instanceof Error ? err.message : String(err) }))
  })

  const sendVariables = async (): Promise<void> => {
    emit<VariablesInfoHandler>('VARIABLES_INFO', await readVariables())
  }

  /** Runs a write action, shows the toast and reports back. After variable writes, fresh variables go to the UI first so statuses never flash stale. */
  const sendPalettes = (): void => {
    emit<PalettesInfoHandler>('PALETTES_INFO', listPalettes())
  }

  const run = (action: OperationResult['action'], label: string, work: () => Promise<OperationResult>): void => {
    const refresh = async (): Promise<void> => {
      if (action === 'palette') sendPalettes()
      else await sendVariables()
    }
    work()
      .then(async (result) => {
        await refresh()
        figma.notify(result.message, { error: !result.ok })
        emit<OperationResultHandler>('OPERATION_RESULT', result)
      })
      .catch(async (err: unknown) => {
        await refresh().catch(() => undefined)
        const message = `Could not ${label}: ${err instanceof Error ? err.message : String(err)}`
        figma.notify(message, { error: true })
        emit<OperationResultHandler>('OPERATION_RESULT', { action, ok: false, message })
      })
  }

  on<AddPaletteHandler>('ADD_PALETTE', (payload) => run('palette', 'add the palette', () => addPalette(payload)))
  on<WritePrimitivesHandler>('WRITE_PRIMITIVES', (payload) => run('primitives', 'write the variables', () => writePrimitives(payload)))
  on<DeleteVariablesHandler>('DELETE_VARIABLES', (payload) => run('delete-variables', 'delete the variables', () => deleteVariables(payload)))
  on<WriteSemanticHandler>('WRITE_SEMANTIC', (payload) => run('semantic', 'write the semantic collection', () => writeSemantic(payload)))
  on<ReadVariablesHandler>('READ_VARIABLES', () => {
    void sendVariables()
  })
  on<ReadPalettesHandler>('READ_PALETTES', sendPalettes)

  on<NotifyHandler>('NOTIFY', (message) => {
    figma.notify(message, { timeout: 1500 })
  })

  const sendSelection = (): void => {
    const hex = selectedSolidFill()
    emit<SelectionChangedHandler>('SELECTION_CHANGED', hex ? { hasSolidFill: true, hex } : { hasSolidFill: false })
  }
  figma.on('selectionchange', sendSelection)
  figma.on('currentpagechange', () => {
    sendSelection()
    sendPalettes()
  })

  once<UiReadyHandler>('UI_READY', () => {
    emit<StateLoadedHandler>('STATE_LOADED', loadDocumentState())
    sendSelection()
    sendPalettes()
  })
}

import { useWindowResize, useWindowKeyDown } from '@create-figma-plugin/ui'
import { emit, on } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useMemo, useReducer, useRef } from 'preact/hooks'

import type { OperationResultHandler, ReadVariablesHandler, ResizeHandler, VariablesInfoHandler, SaveStateHandler, SelectionChangedHandler, StateLoadedHandler, UiReadyHandler } from '../types/events'
import styles from './App.css'
import { Panel } from './layout/Panel'
import { DeleteScaleDialog } from './menus/DeleteScaleDialog'
import { Preview } from './layout/Preview'
import { Rail } from './layout/Rail'
import { applyVariableIds } from '../lib/variables'
import { initialAppState, reducer, StoreContext } from './store'
import { pendingWrite } from './variablesModel'

const SAVE_DEBOUNCE_MS = 500

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialAppState)
  const store = useMemo(() => ({ state, dispatch }), [state])

  useEffect(() => {
    const offLoaded = on<StateLoadedHandler>('STATE_LOADED', ({ state: doc, recovered }) => {
      // The loaded state is already in the file: don't write it back on open.
      if (doc) lastSaved.current = JSON.stringify(doc)
      dispatch({ type: 'LOADED', state: doc, recovered })
    })
    const offSel = on<SelectionChangedHandler>('SELECTION_CHANGED', ({ hasSolidFill, hex }) => {
      dispatch({ type: 'SELECTION', hasSolidFill, hex })
    })
    const offResult = on<OperationResultHandler>('OPERATION_RESULT', (result) => {
      dispatch({ type: 'LOCAL', patch: { busy: false } })
      if (result.ids || result.removed) {
        const ids = result.ids ?? {}
        const removed = result.removed ?? {}
        // The main thread already saved this exact state in the write's undo step.
        if (pendingWrite.state) lastSaved.current = JSON.stringify(applyVariableIds(pendingWrite.state, ids, removed))
        pendingWrite.state = null
        dispatch({ type: 'APPLY_VARIABLE_IDS', ids, removed })
      }
    })
    const offVars = on<VariablesInfoHandler>('VARIABLES_INFO', (info) => dispatch({ type: 'VARIABLES_INFO', info }))
    emit<UiReadyHandler>('UI_READY')
    emit<ReadVariablesHandler>('READ_VARIABLES')
    return () => {
      offLoaded()
      offSel()
      offResult()
      offVars()
    }
  }, [])

  // Save the document state (debounced) once it has been loaded.
  // Unchanged state is not sent again (each save is a document change).
  const saveTimer = useRef(0)
  const lastSaved = useRef('')
  useEffect(() => {
    if (!state.local.loaded) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      const json = JSON.stringify(state.doc)
      if (json === lastSaved.current) return
      // A write in flight saves this state itself, in its own undo step.
      if (pendingWrite.state && json === JSON.stringify(pendingWrite.state)) return
      lastSaved.current = json
      emit<SaveStateHandler>('SAVE_STATE', state.doc)
    }, SAVE_DEBOUNCE_MS)
  }, [state.doc, state.local.loaded])

  useWindowResize((size) => emit<ResizeHandler>('RESIZE', size), {
    minWidth: 720,
    minHeight: 560,
    maxWidth: 2000,
    maxHeight: 1600,
  })

  useWindowKeyDown('Escape', () => {
    if (state.local.selectedStep !== null) dispatch({ type: 'SELECT_STEP', index: null })
  })

  if (!state.local.loaded) return <div class={styles.loading} aria-busy="true" />

  return (
    <StoreContext.Provider value={store}>
      <div class={styles.app}>
        <Rail />
        <Panel />
        <Preview />
        <DeleteScaleDialog />
      </div>
    </StoreContext.Provider>
  )
}

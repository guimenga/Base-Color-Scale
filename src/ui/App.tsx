import { useWindowResize, useWindowKeyDown } from '@create-figma-plugin/ui'
import { emit, on } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useMemo, useReducer, useRef } from 'preact/hooks'

import type { OperationResultHandler, ResizeHandler, SaveStateHandler, SelectionChangedHandler, StateLoadedHandler, UiReadyHandler } from '../types/events'
import styles from './App.css'
import { Panel } from './layout/Panel'
import { Preview } from './layout/Preview'
import { Rail } from './layout/Rail'
import { initialAppState, reducer, StoreContext } from './store'

const SAVE_DEBOUNCE_MS = 500

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialAppState)
  const store = useMemo(() => ({ state, dispatch }), [state])

  useEffect(() => {
    const offLoaded = on<StateLoadedHandler>('STATE_LOADED', ({ state: doc, recovered }) => {
      dispatch({ type: 'LOADED', state: doc, recovered })
    })
    const offSel = on<SelectionChangedHandler>('SELECTION_CHANGED', ({ hasSolidFill, hex }) => {
      dispatch({ type: 'SELECTION', hasSolidFill, hex })
    })
    const offResult = on<OperationResultHandler>('OPERATION_RESULT', () => {
      dispatch({ type: 'LOCAL', patch: { busy: false } })
    })
    emit<UiReadyHandler>('UI_READY')
    return () => {
      offLoaded()
      offSel()
      offResult()
    }
  }, [])

  // Save the document state (debounced) once it has been loaded.
  const saveTimer = useRef(0)
  useEffect(() => {
    if (!state.local.loaded) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => emit<SaveStateHandler>('SAVE_STATE', state.doc), SAVE_DEBOUNCE_MS)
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
      </div>
    </StoreContext.Provider>
  )
}

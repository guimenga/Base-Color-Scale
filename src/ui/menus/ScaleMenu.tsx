import { h } from 'preact'

import { newId } from '../../lib/state'
import { Menu, type MenuItem } from '../components/Menu'
import { useStore } from '../store'

interface ScaleMenuProps {
  scaleId: string
  at: { x: number; y: number }
  onClose: (restoreFocus: boolean) => void
}

/** Rename, Duplicate, Move up/down, Delete… for one scale (rail right-click and the panel's ⋯). */
export function ScaleMenu({ scaleId, at, onClose }: ScaleMenuProps) {
  const { state, dispatch } = useStore()
  const scales = state.doc.scales
  const i = scales.findIndex((s) => s.id === scaleId)
  if (i < 0) return null
  const name = scales[i].name

  const focusName = (): void => {
    // The Source section holds the name field; open it, then focus the field once it is rendered.
    dispatch({ type: 'SET_VIEW', view: { kind: 'scale', scaleId } })
    dispatch({ type: 'TOGGLE_SECTION', id: 'source', open: true })
    window.setTimeout(() => {
      const el = document.getElementById('scale-name') as HTMLInputElement | null
      el?.focus()
      el?.select()
    }, 0)
  }

  const items: MenuItem[] = [
    { label: 'Rename', onSelect: focusName },
    { label: 'Duplicate', onSelect: () => dispatch({ type: 'DUPLICATE_SCALE', id: scaleId, newId: newId() }) },
    { label: 'Move up', disabled: i === 0, separator: true, onSelect: () => dispatch({ type: 'MOVE_SCALE', id: scaleId, delta: -1 }) },
    { label: 'Move down', disabled: i === scales.length - 1, onSelect: () => dispatch({ type: 'MOVE_SCALE', id: scaleId, delta: 1 }) },
    { label: 'Delete…', danger: true, separator: true, onSelect: () => dispatch({ type: 'LOCAL', patch: { deleting: scaleId } }) },
  ]
  return <Menu label={`${name} actions`} items={items} at={at} onClose={onClose} />
}

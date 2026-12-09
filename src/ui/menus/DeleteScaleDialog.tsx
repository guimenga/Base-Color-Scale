import { Button, Checkbox } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { deleteScale } from '../../lib/scales'
import type { DeleteVariablesHandler } from '../../types/events'
import { useStore } from '../store'
import { pendingWrite } from '../variablesModel'
import styles from './dialog.css'

function focusActiveRailItem(): void {
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>('nav [aria-current="page"]') ?? document.querySelector<HTMLElement>('nav button[aria-label="Add scales"]')
    el?.focus()
  }, 0)
}

/** "Delete brand?" with an option to delete the variables it wrote (off by default). */
export function DeleteScaleDialog() {
  const { state, dispatch } = useStore()
  const id = state.local.deleting
  const scale = state.doc.scales.find((s) => s.id === id) ?? null
  const [withVars, setWithVars] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setWithVars(false)
    if (scale) ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [id])

  if (!scale) return null

  // Only variables that still exist in the file are offered.
  const existing = new Set((state.local.variables?.variables ?? []).map((v) => v.id))
  const vars = Object.entries(scale.variableIds ?? {}).filter(([, vid]) => existing.has(vid))

  const cancel = (): void => {
    dispatch({ type: 'LOCAL', patch: { deleting: null } })
    focusActiveRailItem()
  }
  const confirm = (): void => {
    if (withVars && vars.length > 0) {
      if (state.local.busy) return
      // The main thread deletes the variables and saves the state without the scale, in one undo step.
      const next = deleteScale(state.doc, scale.id)
      pendingWrite.state = next
      dispatch({ type: 'LOCAL', patch: { busy: true } })
      emit<DeleteVariablesHandler>('DELETE_VARIABLES', { variables: vars.map(([step, vid]) => ({ scaleId: scale.id, step, id: vid })), state: next })
    }
    dispatch({ type: 'DELETE_SCALE', id: scale.id })
    focusActiveRailItem()
  }

  return (
    <div class={styles.scrim}>
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-text"
        class={styles.dialog}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            cancel()
            return
          }
          // Keep Tab inside the dialog.
          if (e.key !== 'Tab') return
          const f = Array.from(ref.current?.querySelectorAll<HTMLElement>('button, input') ?? []).filter((el) => !el.hasAttribute('disabled'))
          if (f.length === 0) return
          const first = f[0]
          const last = f[f.length - 1]
          if (e.shiftKey && document.activeElement === first) {
            last.focus()
            e.preventDefault()
          } else if (!e.shiftKey && document.activeElement === last) {
            first.focus()
            e.preventDefault()
          }
        }}
      >
        <h2 id="delete-title" class={styles.title}>
          Delete {scale.name}?
        </h2>
        <p id="delete-text" class={styles.text}>
          The scale and its settings are removed from this file.
          {vars.length > 0 ? ` Its ${vars.length} ${vars.length === 1 ? 'variable stays' : 'variables stay'} unless you delete them too.` : ''}
        </p>
        {vars.length > 0 ? (
          <Checkbox value={withVars} onValueChange={setWithVars}>
            Also delete its {vars.length} {vars.length === 1 ? 'variable' : 'variables'}
          </Checkbox>
        ) : null}
        <div class={styles.buttons}>
          <Button secondary onClick={cancel}>
            Cancel
          </Button>
          <Button danger onClick={confirm} disabled={withVars && state.local.busy}>
            Delete
          </Button>
        </div>
      </div>
    </div>
  )
}

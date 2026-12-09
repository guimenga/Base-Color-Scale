import { Button } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { primitivesNote, semanticLabel, semanticPayload, SPLIT_NAMES } from '../../lib/semantic'
import type { WriteSemanticHandler } from '../../types/events'
import styles from '../layout/Panel.css'
import { useStore } from '../store'
import { useSystem } from '../systemModel'
import { pendingWrite } from '../variablesModel'

interface PromptProps {
  title: string
  text: string
  confirm: string
  onConfirm: () => void
  onCancel: () => void
}

function Prompt({ title, text, confirm, onConfirm, onCancel }: PromptProps) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
  }, [])
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-labelledby="sys-prompt-title"
      aria-describedby="sys-prompt-text"
      class={styles.prompt}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <p id="sys-prompt-title" class={styles.promptTitle}>
        {title}
      </p>
      <p id="sys-prompt-text" class={styles.promptText}>
        {text}
      </p>
      <div class={styles.promptButtons}>
        <Button secondary onClick={onConfirm}>
          {confirm}
        </Button>
        <Button secondary onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** R7: "Create semantic collection" (primitives first when needed, with a confirmation). */
export function SystemFooter() {
  const { state, dispatch } = useStore()
  const sys = useSystem()
  const [confirming, setConfirming] = useState(false)
  const busy = state.local.busy
  const plan = sys.plan
  const label = plan ? semanticLabel(plan) : null

  const write = (split: boolean): void => {
    setConfirming(false)
    dispatch({ type: 'LOCAL', patch: { modeLimit: false } })
    if (!plan || busy) return
    pendingWrite.state = state.doc
    dispatch({ type: 'LOCAL', patch: { busy: true } })
    emit<WriteSemanticHandler>('WRITE_SEMANTIC', semanticPayload(state.doc, plan, split))
  }

  const blocked = sys.missing.length > 0 || !sys.loaded || sys.patternError !== null || label === null
  const note = plan ? primitivesNote(plan) : null
  const conflicts = plan?.counts.conflict ?? 0
  let text = busy ? 'Writing variables…' : (label ?? 'Semantic collection is up to date')
  if (!sys.loaded) text = 'Reading variables…'
  else if (sys.missing.length > 0) text = 'Create semantic collection'

  return (
    <footer class={styles.footer}>
      {state.local.modeLimit ? (
        <Prompt
          title="One mode per collection"
          text={`Figma didn't allow a Dark mode in this file (it depends on your plan). Create “${SPLIT_NAMES.light}” and “${SPLIT_NAMES.dark}” instead, one mode each?`}
          confirm="Create two collections"
          onConfirm={() => write(true)}
          onCancel={() => dispatch({ type: 'LOCAL', patch: { modeLimit: false } })}
        />
      ) : confirming && note ? (
        <Prompt
          title={label ?? 'Write the semantic collection'}
          text={`${note} The semantic variables alias them.`}
          confirm="Write both"
          onConfirm={() => write(false)}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
      {conflicts > 0 && !busy ? (
        <p class={styles.footerNote}>
          {conflicts} {conflicts === 1 ? 'name is' : 'names are'} taken by a variable that is not a color and will be skipped.
        </p>
      ) : null}
      {sys.patternError ? <p class={styles.footerNote}>Fix the name pattern in a scale's Output › Variables first.</p> : null}
      <Button fullWidth disabled={blocked || busy || confirming || state.local.modeLimit} onClick={() => (note ? setConfirming(true) : write(false))}>
        {text}
      </Button>
    </footer>
  )
}

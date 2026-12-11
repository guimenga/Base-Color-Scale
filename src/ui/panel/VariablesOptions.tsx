import { Button, Checkbox, Dropdown, Textbox, Toggle } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

import { generateScale } from '../../engine/colorEngine'
import { libraryScales } from '../../lib/areas'
import { uniqueCollectionName } from '../../lib/variables'
import type { DeleteVariablesHandler } from '../../types/events'
import type { RemovedGroup } from '../../types/variables'
import { MiniRamp } from '../components/MiniRamp'
import { useStore } from '../store'
import { pendingWrite, useVariablesModel } from '../variablesModel'
import styles from './panel.css'

const NEW = '__new__'

/** Report of variables whose steps are gone, with a separate, confirmed "Delete them". */
function RemovedNotice({ groups }: { groups: RemovedGroup[] }) {
  const { state, dispatch } = useStore()
  const [confirming, setConfirming] = useState(false)
  const confirmRef = useRef<HTMLDivElement>(null)
  const all = groups.flatMap((g) => g.variables.map((v) => ({ ...v, scaleId: g.scaleId })))
  useEffect(() => {
    if (confirming) confirmRef.current?.querySelector('button')?.focus()
  }, [confirming])
  const remove = (): void => {
    setConfirming(false)
    pendingWrite.state = state.doc
    dispatch({ type: 'LOCAL', patch: { busy: true } })
    emit<DeleteVariablesHandler>('DELETE_VARIABLES', { variables: all.map((v) => ({ scaleId: v.scaleId, step: v.step, id: v.id })), state: state.doc })
  }
  return (
    <div class={styles.notice}>
      {groups.map((g) => (
        <p key={g.scaleId} class={styles.noticeText}>
          {g.variables.length} {g.variables.length === 1 ? 'variable is' : 'variables are'} no longer in {g.scaleName}:{' '}
          {g.variables.map((v) => v.name).join(', ')}
        </p>
      ))}
      {confirming ? (
        <div
          ref={confirmRef}
          role="alertdialog"
          aria-label="Confirm delete"
          class={styles.confirm}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setConfirming(false)
            }
          }}
        >
          <p class={styles.noticeText}>
            Delete {all.length} {all.length === 1 ? 'variable' : 'variables'} from the file? Layers that use {all.length === 1 ? 'it' : 'them'} lose the binding. You can undo with ⌘Z.
          </p>
          <div class={styles.row}>
            <Button secondary onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button danger onClick={remove} disabled={state.local.busy}>
              Delete {all.length}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button secondary onClick={() => setConfirming(true)} disabled={state.local.busy}>
            Delete them
          </Button>
        </div>
      )}
    </div>
  )
}

/** R6: options for "Add to library" (primitives). */
export function VariablesOptions() {
  const { state, dispatch } = useStore()
  const { plan, target, patternError, loaded } = useVariablesModel()
  const prefs = state.doc.output.variables
  const info = state.local.variables
  /** The user chose 'New collection…': keep the name field even if the typed name already exists. */
  const [naming, setNaming] = useState(false)

  const library = useMemo(() => libraryScales(state.doc), [state.doc.scales])
  const results = useMemo(() => new Map(library.map((s) => [s.id, generateScale(s.params)])), [library])
  const toggleScale = (id: string, on: boolean): void => {
    const ids = on ? library.map((s) => s.id).filter((x) => x === id || prefs.scaleIds.includes(x)) : prefs.scaleIds.filter((x) => x !== id)
    dispatch({ type: 'SET_VARIABLES', patch: { scaleIds: ids } })
  }

  const collections = info?.collections ?? []
  const options = [
    ...collections.map((c) => ({ value: c.id, text: c.name })),
    ...(collections.length > 0 ? ['-' as const] : []),
    { value: NEW, text: target === null ? `${prefs.collectionName} (new)` : 'New collection…' },
  ]
  const onCollection = (value: string): void => {
    if (value === NEW) {
      if (target !== null) dispatch({ type: 'SET_VARIABLES', patch: { collectionName: uniqueCollectionName(info, 'Primitives') } })
      setNaming(true)
      return
    }
    const c = collections.find((x) => x.id === value)
    if (c) dispatch({ type: 'SET_VARIABLES', patch: { collectionName: c.name } })
    setNaming(false)
  }
  const showName = naming || target === null
  const nameEmpty = prefs.collectionName.trim() === ''

  return (
    <div class={styles.stack}>
      <fieldset class={styles.radioGroup}>
        <legend>Scales</legend>
        {library.map((s) => {
          const r = results.get(s.id)
          return (
            <div key={s.id} class={styles.scaleCheck}>
              <Checkbox value={prefs.scaleIds.includes(s.id)} onValueChange={(v: boolean) => toggleScale(s.id, v)}>
                {s.name}
              </Checkbox>
              {r ? <MiniRamp steps={r.steps} /> : null}
              <span class={styles.hint}>{s.params.steps}</span>
            </div>
          )
        })}
        {prefs.scaleIds.length === 0 ? <p class={styles.error}>Check at least one scale</p> : null}
      </fieldset>

      <div class={styles.field}>
        <span class={styles.label} id="collection-label">
          Collection
        </span>
        <div class={styles.input}>
          <Dropdown aria-labelledby="collection-label" options={options} value={target ? target.id : NEW} onValueChange={onCollection} />
        </div>
        {showName ? (
          <div class={styles.field}>
            <label class={styles.label} for="collection-name">
              New collection name
            </label>
            <div class={nameEmpty ? `${styles.input} ${styles.inputInvalid}` : styles.input}>
              <Textbox
                id="collection-name"
                value={prefs.collectionName}
                onValueInput={(v: string) => dispatch({ type: 'SET_VARIABLES', patch: { collectionName: v } })}
                aria-invalid={nameEmpty}
              />
            </div>
            {target !== null ? <p class={styles.note}>“{target.name}” already exists: the variables go into it.</p> : null}
            {nameEmpty ? <p class={styles.error}>Enter a collection name</p> : null}
          </div>
        ) : null}
        {target ? (
          <p class={styles.note}>
            {target.modes.length > 1 ? `${target.modes.length} modes: every mode gets the same value.` : null}
          </p>
        ) : null}
      </div>

      <div class={styles.field}>
        <label class={styles.label} for="name-pattern">
          Name pattern
        </label>
        <div class={patternError ? `${styles.input} ${styles.inputInvalid}` : styles.input}>
          <Textbox
            id="name-pattern"
            value={prefs.namePattern}
            spellCheck={false}
            aria-invalid={patternError !== null}
            aria-describedby={patternError ? 'name-pattern-error' : 'name-pattern-hint'}
            onValueInput={(v: string) => dispatch({ type: 'SET_VARIABLES', patch: { namePattern: v } })}
          />
        </div>
        {patternError ? (
          <p id="name-pattern-error" class={styles.error} role="alert">
            {patternError}
          </p>
        ) : (
          <p id="name-pattern-hint" class={styles.note}>
            e.g. {plan.rows[0]?.name ?? '—'}
          </p>
        )}
      </div>

      <div class={styles.stackTight}>
        <Toggle value={prefs.codeSyntax} onValueChange={(v: boolean) => dispatch({ type: 'SET_VARIABLES', patch: { codeSyntax: v } })}>
          Add CSS code syntax
        </Toggle>
        <Toggle value={prefs.hideFromPublishing} onValueChange={(v: boolean) => dispatch({ type: 'SET_VARIABLES', patch: { hideFromPublishing: v } })}>
          Hide from publishing
        </Toggle>
      </div>

      {!loaded ? <p class={styles.note}>Reading variables in this file…</p> : null}
      {plan.counts.type > 0 ? (
        <p class={styles.error}>
          {plan.counts.type} {plan.counts.type === 1 ? 'name is' : 'names are'} taken by variables that are not colors; they will be skipped.
        </p>
      ) : null}
      {plan.removed.length > 0 ? <RemovedNotice groups={plan.removed} /> : null}
    </div>
  )
}

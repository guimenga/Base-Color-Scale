import { Button } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { generateScale, parseColor } from '../../engine/colorEngine'
import { areaOf, inArea } from '../../lib/areas'
import { validateScaleName } from '../../lib/names'
import { palettePayload } from '../../lib/palette'
import { newId } from '../../lib/state'
import { primitivesPayload, writeLabel } from '../../lib/variables'
import type { AddPaletteHandler, WritePrimitivesHandler } from '../../types/events'
import type { PalettePayload } from '../../types/palette'
import { activeScale, useStore } from '../store'
import { usePalettesModel } from '../palettesModel'
import { pendingWrite, useVariablesModel } from '../variablesModel'
import styles from './Panel.css'

/** Asks what to do with same-named variables whose value is an alias. */
function AliasPrompt({ names, onChoose }: { names: string[]; onChoose: (choice: 'skip' | 'overwrite' | 'cancel') => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
  }, [])
  const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '')
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-labelledby="alias-title"
      aria-describedby="alias-text"
      class={styles.prompt}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onChoose('cancel')
        }
      }}
    >
      <p id="alias-title" class={styles.promptTitle}>
        {names.length === 1 ? '1 variable is an alias' : `${names.length} variables are aliases`}
      </p>
      <p id="alias-text" class={styles.promptText}>
        {shown} {names.length === 1 ? 'links' : 'link'} to another variable. Overwriting replaces the link with the scale’s color.
      </p>
      <div class={styles.promptButtons}>
        <Button secondary onClick={() => onChoose('skip')}>
          Skip them
        </Button>
        <Button secondary onClick={() => onChoose('overwrite')}>
          Overwrite
        </Button>
        <Button secondary onClick={() => onChoose('cancel')}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

export function Footer() {
  const { state, dispatch } = useStore()
  const vars = useVariablesModel()
  const palettes = usePalettesModel()
  const [askAliases, setAskAliases] = useState(false)
  const isNew = state.doc.activeView.kind === 'new'
  const busy = state.local.busy
  const footerRef = useRef<HTMLElement>(null)
  // The extra button goes away once it has done its job; keep keyboard focus in the footer.
  const refocus = useRef(false)
  const hasExtras = palettes.stale.length > 0 || palettes.addAll !== null
  useEffect(() => {
    // Wait for the write to finish (buttons are disabled meanwhile); if it failed, the extra stays and keeps focus.
    if (busy || !refocus.current) return
    refocus.current = false
    if (!hasExtras) footerRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [hasExtras, busy])

  if (isNew) {
    const d = state.draft
    const valid = d.inputValid && parseColor(d.source) !== null && validateScaleName(d.name, state.doc.scales.map((s) => s.name)) === null
    return (
      <footer ref={footerRef} class={styles.footer}>
        <Button fullWidth disabled={!valid} onClick={() => dispatch({ type: 'CREATE_SCALE', id: newId() })}>
          Create scale
        </Button>
      </footer>
    )
  }

  const addPalette = (): void => {
    const doc = state.doc
    const active = activeScale(doc)
    if (!active || busy) return
    const configs = doc.output.canvas.scope === 'all' ? inArea(doc, areaOf(active)) : [active]
    const payload = palettePayload(
      configs.map((config) => ({ config, result: generateScale(config.params) })),
      doc.output.canvas,
      state.local.replaceExisting,
      state.local.variables,
    )
    dispatch({ type: 'LOCAL', patch: { busy: true } })
    emit<AddPaletteHandler>('ADD_PALETTE', payload)
  }

  const sendPalettes = (payload: PalettePayload): void => {
    if (busy || payload.scales.length === 0) return
    refocus.current = true
    dispatch({ type: 'LOCAL', patch: { busy: true } })
    emit<AddPaletteHandler>('ADD_PALETTE', payload)
  }

  // SPEC 14d C/D: extra canvas actions shown above the footer buttons.
  const n = palettes.stale.length
  const extras =
    n > 0 ? (
      <div class={styles.footerExtra} role="status">
        <span class={styles.footerExtraText}>{n === 1 ? '1 palette out of date' : `${n} palettes out of date`}</span>
        <Button secondary disabled={busy} onClick={() => sendPalettes(palettes.updatePayload())}>
          {n === 1 ? 'Update palette' : 'Update palettes'}
        </Button>
      </div>
    ) : palettes.addAll ? (
      <div class={styles.footerExtra}>
        <Button secondary fullWidth disabled={busy} onClick={() => sendPalettes(palettes.addAllPayload())}>
          Add all {palettes.addAll.length} palettes
        </Button>
      </div>
    ) : null

  const writeVariables = (aliases: 'skip' | 'overwrite'): void => {
    setAskAliases(false)
    if (busy) return
    const payload = primitivesPayload(vars.plan, state.doc.output.variables, aliases, state.doc)
    pendingWrite.state = state.doc
    dispatch({ type: 'LOCAL', patch: { busy: true } })
    emit<WritePrimitivesHandler>('WRITE_PRIMITIVES', payload)
  }

  /** "Add to library" from R2: show the variables options and preview first. */
  const openLibrary = (): void => {
    // As in R6: Source and Scale fold away so the options are in view.
    dispatch({ type: 'TOGGLE_SECTION', id: 'source', open: false })
    dispatch({ type: 'TOGGLE_SECTION', id: 'scale', open: false })
    dispatch({ type: 'TOGGLE_SECTION', id: 'output', open: true })
    dispatch({ type: 'LOCAL', patch: { outputTab: 'variables' } })
    dispatch({ type: 'SET_TAB', tab: 'variables' })
  }

  const outputOpen = state.local.sections.output && state.local.selectedStep === null
  const paletteLabel = busy ? 'Adding palette…' : 'Add palette to file'
  const active = activeScale(state.doc)
  const playground = active !== null && areaOf(active) === 'playground'

  // Playground (SPEC 14c): canvas only, and moving the scale to Library.
  if (playground && active) {
    return (
      <footer ref={footerRef} class={outputOpen ? styles.footer : `${styles.footer} ${styles.footerTwo}`}>
        {n > 0 ? extras : null}
        <Button secondary={!outputOpen} fullWidth disabled={busy} onClick={addPalette}>
          {paletteLabel}
        </Button>
        {outputOpen ? null : (
          <Button fullWidth disabled={busy} onClick={() => dispatch({ type: 'MOVE_TO_LIBRARY', id: active.id })}>
            Move to Library
          </Button>
        )}
      </footer>
    )
  }

  // R6: with Output › Variables open, writing the variables is the main action.
  if (outputOpen && state.local.outputTab === 'variables') {
    const label = writeLabel(vars.plan.counts)
    const blocked =
      vars.patternError !== null || vars.scaleCount === 0 || !vars.loaded || state.doc.output.variables.collectionName.trim() === '' || label === null
    const aliasNames = vars.plan.rows.filter((r) => r.reason === 'alias').map((r) => r.name)
    return (
      <footer ref={footerRef} class={styles.footer}>
        {askAliases ? (
          <AliasPrompt names={aliasNames} onChoose={(c) => (c === 'cancel' ? setAskAliases(false) : writeVariables(c))} />
        ) : null}
        <Button
          fullWidth
          disabled={blocked || busy || askAliases}
          onClick={() => (vars.plan.counts.alias > 0 ? setAskAliases(true) : writeVariables('skip'))}
        >
          {busy ? 'Writing variables…' : label ?? (vars.loaded ? 'Variables are up to date' : 'Reading variables…')}
        </Button>
      </footer>
    )
  }

  // R5: with Output › Canvas open, the palette is the main action.
  if (outputOpen) {
    return (
      <footer ref={footerRef} class={styles.footer}>
        {extras}
        <Button fullWidth disabled={busy} onClick={addPalette}>
          {paletteLabel}
        </Button>
      </footer>
    )
  }
  return (
    <footer ref={footerRef} class={`${styles.footer} ${styles.footerTwo}`}>
      {extras}
      <Button secondary fullWidth disabled={busy} onClick={addPalette}>
        {paletteLabel}
      </Button>
      <Button fullWidth disabled={busy} onClick={openLibrary}>
        Add to library
      </Button>
    </footer>
  )
}

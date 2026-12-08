import { Button } from '@create-figma-plugin/ui'
import { h } from 'preact'

import { parseColor } from '../../engine/colorEngine'
import { validateScaleName } from '../../lib/names'
import { newId } from '../../lib/state'
import { useScaleModel } from '../model'
import { OutputSection } from '../panel/OutputSection'
import { ScaleSection } from '../panel/ScaleSection'
import { SourceSection } from '../panel/SourceSection'
import { StepInspector } from '../panel/StepInspector'
import { useStore } from '../store'
import styles from './Panel.css'

function ScaleHeader() {
  const model = useScaleModel()
  const pinned = model.result.pinIndex !== null ? model.result.steps[model.result.pinIndex] : null
  return (
    <header class={styles.header}>
      <span class={styles.headerSwatch} style={{ background: model.result.source.hex }} aria-hidden="true" />
      <div class={styles.headerText}>
        <h1 class={styles.headerTitle}>{model.name}</h1>
        <p class={styles.headerSub}>
          {model.result.source.hex} · {pinned && pinned.pinned ? `pinned at ${pinned.name}` : 'hue only'}
        </p>
      </div>
    </header>
  )
}

function Footer() {
  const { state, dispatch } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  if (isNew) {
    const d = state.draft
    const valid = d.inputValid && parseColor(d.source) !== null && validateScaleName(d.name, state.doc.scales.map((s) => s.name)) === null
    return (
      <footer class={styles.footer}>
        <Button fullWidth disabled={!valid} onClick={() => dispatch({ type: 'CREATE_SCALE', id: newId() })}>
          Create scale
        </Button>
      </footer>
    )
  }
  return (
    <footer class={`${styles.footer} ${styles.footerTwo}`}>
      <span title="Add palette to file (Phase 2)">
        <Button secondary fullWidth disabled>
          Add palette to file
        </Button>
      </span>
      <span title="Add to library (Phase 3)">
        <Button fullWidth disabled>
          Add to library
        </Button>
      </span>
    </footer>
  )
}

export function Panel() {
  const { state } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  const inspecting = !isNew && state.local.selectedStep !== null
  return (
    <aside class={styles.panel} aria-label={isNew ? 'New scale' : 'Scale settings'}>
      {isNew ? (
        <header class={styles.header}>
          <h1 class={styles.headerTitle}>New scale</h1>
        </header>
      ) : (
        <ScaleHeader />
      )}
      <div class={styles.body}>
        {inspecting ? (
          <StepInspector />
        ) : (
          <SourceSection />
        )}
        <ScaleSection />
        {inspecting ? null : <OutputSection />}
      </div>
      <Footer />
    </aside>
  )
}

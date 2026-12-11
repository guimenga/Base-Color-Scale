import { IconButton, IconInfo16, IconMore24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useRef, useState } from 'preact/hooks'

import { areaOf } from '../../lib/areas'
import { ScaleMenu } from '../menus/ScaleMenu'
import { useScaleModel } from '../model'
import { OutputSection } from '../panel/OutputSection'
import { ScaleSection } from '../panel/ScaleSection'
import { SourceSection } from '../panel/SourceSection'
import { StepInspector } from '../panel/StepInspector'
import { activeScale, useStore } from '../store'
import { SystemBody, SystemHeader } from '../system/SystemPanel'
import { SystemFooter } from '../system/SystemFooter'
import { Footer } from './Footer'
import styles from './Panel.css'

function ScaleHeader() {
  const model = useScaleModel()
  const pinned = model.result.pinIndex !== null ? model.result.steps[model.result.pinIndex] : null
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const moreRef = useRef<HTMLSpanElement>(null)
  const { state } = useStore()
  const from = model.config?.importedFrom ? state.local.variables?.collections.find((c) => c.id === model.config?.importedFrom?.collectionId)?.name : undefined
  return (
    <header class={styles.header}>
      <span class={styles.headerSwatch} style={{ background: model.result.source.hex }} aria-hidden="true" />
      <div class={styles.headerText}>
        <h1 class={styles.headerTitle}>{model.name}</h1>
        <p class={styles.headerSub}>
          {model.result.source.hex} · {pinned && pinned.pinned ? `pinned at ${pinned.name}` : 'hue only'}
          {model.config && areaOf(model.config) === 'playground' ? ' · Playground' : ''}
          {from ? ` · from ${from}` : ''}
        </p>
      </div>
      {model.config ? (
        <span ref={moreRef} class={styles.headerMore}>
          <IconButton
            aria-label={`${model.name} actions`}
            title="Rename, duplicate, move, delete"
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            onClick={() => {
              const r = moreRef.current?.getBoundingClientRect()
              setMenu(menu ? null : { x: r ? r.right - 160 : 0, y: r ? r.bottom + 4 : 0 })
            }}
          >
            <IconMore24 />
          </IconButton>
        </span>
      ) : null}
      {menu && model.config ? (
        <ScaleMenu
          scaleId={model.config.id}
          at={menu}
          onClose={(restore) => {
            setMenu(null)
            if (restore) moreRef.current?.querySelector('button')?.focus()
          }}
        />
      ) : null}
    </header>
  )
}

export function Panel() {
  const { state } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  const inspecting = !isNew && state.local.selectedStep !== null
  const active = activeScale(state.doc)
  const playground = active !== null && areaOf(active) === 'playground'
  if (state.doc.activeView.kind === 'system') {
    return (
      <aside class={styles.panel} aria-label="Semantic system">
        <SystemHeader />
        <div class={styles.body}>
          <SystemBody />
        </div>
        <SystemFooter />
      </aside>
    )
  }
  return (
    <aside class={styles.panel} aria-label={isNew ? 'New scale' : 'Scale settings'}>
      {isNew ? (
        <header class={styles.header}>
          <h1 class={styles.headerTitle}>{state.doc.ui.area === 'playground' ? 'New Playground scale' : 'New scale'}</h1>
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
        {!inspecting && playground ? (
          <p class={styles.areaNote}>
            <IconInfo16 />
            <span>Playground scale: not in variables. Move it to Library to add it to variables.</span>
          </p>
        ) : null}
      </div>
      <Footer />
    </aside>
  )
}

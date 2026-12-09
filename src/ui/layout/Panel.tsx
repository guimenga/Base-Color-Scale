import { IconButton, IconMore24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useRef, useState } from 'preact/hooks'

import { ScaleMenu } from '../menus/ScaleMenu'
import { useScaleModel } from '../model'
import { OutputSection } from '../panel/OutputSection'
import { ScaleSection } from '../panel/ScaleSection'
import { SourceSection } from '../panel/SourceSection'
import { StepInspector } from '../panel/StepInspector'
import { useStore } from '../store'
import { SystemBody, SystemHeader } from '../system/SystemPanel'
import { SystemFooter } from '../system/SystemFooter'
import { Footer } from './Footer'
import styles from './Panel.css'

function ScaleHeader() {
  const model = useScaleModel()
  const pinned = model.result.pinIndex !== null ? model.result.steps[model.result.pinIndex] : null
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const moreRef = useRef<HTMLSpanElement>(null)
  return (
    <header class={styles.header}>
      <span class={styles.headerSwatch} style={{ background: model.result.source.hex }} aria-hidden="true" />
      <div class={styles.headerText}>
        <h1 class={styles.headerTitle}>{model.name}</h1>
        <p class={styles.headerSub}>
          {model.result.source.hex} · {pinned && pinned.pinned ? `pinned at ${pinned.name}` : 'hue only'}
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

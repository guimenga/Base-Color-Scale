import { IconPlus24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useMemo, useRef, useState } from 'preact/hooks'

import { generateScale } from '../../engine/colorEngine'
import type { ScaleConfig } from '../../types/state'
import { RailItem } from '../components/RailItem'
import { AddScales } from '../menus/AddScales'
import { ScaleMenu } from '../menus/ScaleMenu'
import { activeScale, useStore } from '../store'
import { cx } from '../util'
import styles from './Rail.css'

function ScaleRailItem({ scale, selected, onMenu }: { scale: ScaleConfig; selected: boolean; onMenu: (at: { x: number; y: number }) => void }) {
  const { dispatch } = useStore()
  const hexes = useMemo(() => generateScale(scale.params).steps.map((s) => s.hex), [scale.params])
  return (
    <RailItem
      hexes={hexes}
      label={scale.name}
      selected={selected}
      onClick={() => dispatch({ type: 'SET_VIEW', view: { kind: 'scale', scaleId: scale.id } })}
      onMenu={onMenu}
    />
  )
}

export function Rail() {
  const { state, dispatch } = useStore()
  const view = state.doc.activeView
  const scales = state.doc.scales
  const [menu, setMenu] = useState<{ scaleId: string; at: { x: number; y: number }; from: HTMLElement | null } | null>(null)
  const [adding, setAdding] = useState<number | null>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const template = activeScale(state.doc) ?? scales[0] ?? null

  const onAdd = (): void => {
    // With no scale yet, + is the R1 new-scale form; afterwards it opens Add scales (R4).
    if (!template) {
      dispatch({ type: 'SET_VIEW', view: { kind: 'new' } })
      return
    }
    setAdding(adding === null ? addRef.current?.getBoundingClientRect().top ?? 64 : null)
  }

  return (
    <nav class={styles.rail} aria-label="Scales">
      <ul class={styles.list}>
        {scales.map((s) => (
          <li key={s.id}>
            <ScaleRailItem
              scale={s}
              selected={view.kind === 'scale' && view.scaleId === s.id}
              onMenu={(at) => setMenu({ scaleId: s.id, at, from: document.activeElement as HTMLElement | null })}
            />
          </li>
        ))}
        <li>
          <button
            ref={addRef}
            type="button"
            class={cx(styles.add, (view.kind === 'new' || adding !== null) && styles.addSelected)}
            aria-label={template ? 'Add scales' : 'New scale'}
            title={template ? 'Add scales' : 'New scale'}
            aria-haspopup={template ? 'dialog' : undefined}
            aria-expanded={template ? adding !== null : undefined}
            onClick={onAdd}
          >
            <IconPlus24 />
          </button>
        </li>
      </ul>
      <span title="Color system (Phase 5)" class={styles.systemWrap}>
        <button type="button" class={styles.system} disabled aria-label="Color system">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2 14 5 8 8 2 5Z M2 8l6 3 6-3 M2 11l6 3 6-3" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" />
          </svg>
          <span>System</span>
        </button>
      </span>
      {menu ? (
        <ScaleMenu
          scaleId={menu.scaleId}
          at={menu.at}
          onClose={(restore) => {
            if (restore) menu.from?.focus()
            setMenu(null)
          }}
        />
      ) : null}
      {adding !== null && template ? (
        <AddScales
          template={template}
          top={adding}
          onClose={() => {
            setAdding(null)
            addRef.current?.focus()
          }}
        />
      ) : null}
    </nav>
  )
}

import { IconPlus24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useMemo } from 'preact/hooks'

import { generateScale } from '../../engine/colorEngine'
import type { ScaleConfig } from '../../types/state'
import { RailItem } from '../components/RailItem'
import { useStore } from '../store'
import { cx } from '../util'
import styles from './Rail.css'

function ScaleRailItem({ scale, selected }: { scale: ScaleConfig; selected: boolean }) {
  const { dispatch } = useStore()
  const hexes = useMemo(() => generateScale(scale.params).steps.map((s) => s.hex), [scale.params])
  return (
    <RailItem
      hexes={hexes}
      label={scale.name}
      selected={selected}
      onClick={() => dispatch({ type: 'SET_VIEW', view: { kind: 'scale', scaleId: scale.id } })}
    />
  )
}

export function Rail() {
  const { state } = useStore()
  const view = state.doc.activeView
  const scales = state.doc.scales
  // Phase 1 has one scale; "Add scales" (R4) and the color system (R7) come in later phases.
  const canAdd = false
  return (
    <nav class={styles.rail} aria-label="Scales">
      <ul class={styles.list}>
        {scales.map((s) => (
          <li key={s.id}>
            <ScaleRailItem scale={s} selected={view.kind === 'scale' && view.scaleId === s.id} />
          </li>
        ))}
        <li>
          <span title={scales.length === 0 ? 'New scale' : 'Add scales (not available yet)'}>
            <button
              type="button"
              class={cx(styles.add, view.kind === 'new' && styles.addSelected)}
              aria-label="Add scales"
              aria-pressed={view.kind === 'new'}
              disabled={!canAdd}
            >
              <IconPlus24 />
            </button>
          </span>
        </li>
      </ul>
      <span title="Color system (not available yet)" class={styles.systemWrap}>
        <button type="button" class={styles.system} disabled aria-label="Color system">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2 14 5 8 8 2 5Z M2 8l6 3 6-3 M2 11l6 3 6-3" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" />
          </svg>
          <span>System</span>
        </button>
      </span>
    </nav>
  )
}

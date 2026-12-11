import { h } from 'preact'
import { useRef } from 'preact/hooks'

import { inArea } from '../../lib/areas'
import type { ScaleArea } from '../../types/state'
import { useStore } from '../store'
import { cx } from '../util'
import styles from './AreaBar.css'

const AREAS: { id: ScaleArea; label: string; hint: string }[] = [
  { id: 'library', label: 'Library', hint: 'Scales tied to this file’s variables and the color system' },
  { id: 'playground', label: 'Playground', hint: 'Free scales for testing · never write variables' },
]

/** v0.3: the Library | Playground switch under Figma's title bar (SPEC 14c). */
export function AreaBar() {
  const { state, dispatch } = useStore()
  const area = state.doc.ui.area
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const select = (id: ScaleArea): void => dispatch({ type: 'SET_AREA', area: id })

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const i = AREAS.findIndex((a) => a.id === area)
    const next = (i + 1) % AREAS.length
    select(AREAS[next].id)
    refs.current[next]?.focus()
    e.preventDefault()
  }

  return (
    <div class={styles.bar}>
      <div class={styles.switch} role="tablist" aria-label="Area" onKeyDown={onKeyDown}>
        {AREAS.map((a, i) => {
          const on = a.id === area
          const count = inArea(state.doc, a.id).length
          return (
            <button
              key={a.id}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="tab"
              class={cx(styles.option, on && styles.optionOn)}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              aria-label={`${a.label}, ${count} ${count === 1 ? 'scale' : 'scales'}`}
              title={a.hint}
              onClick={() => select(a.id)}
            >
              <span>{a.label}</span>
              <span class={cx(styles.count, on && styles.countOn)} aria-hidden="true">
                {count}
              </span>
            </button>
          )
        })}
      </div>
      <p class={styles.hint}>{AREAS.find((a) => a.id === area)?.hint}</p>
    </div>
  )
}

import { IconMoonSmall24, IconSunSmall24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useRef } from 'preact/hooks'

import type { PreviewTab } from '../../types/state'
import { ContrastPreview } from '../preview/Contrast'
import { CurvesPreview } from '../preview/Curves'
import { InUse } from '../preview/InUse'
import { NewScalePreview } from '../preview/NewScalePreview'
import { VariablesPreview } from '../preview/Variables'
import { useStore } from '../store'
import { cx } from '../util'
import styles from './Preview.css'

const TABS: { id: PreviewTab; label: string }[] = [
  { id: 'in-use', label: 'In use' },
  { id: 'curves', label: 'Curves' },
  { id: 'contrast', label: 'Contrast' },
  { id: 'variables', label: 'Variables' },
  { id: 'ui', label: 'UI' },
]

/** Tabs built so far; UI arrives with Phase 5. */
const AVAILABLE: PreviewTab[] = ['in-use', 'curves', 'contrast', 'variables']

export function Preview() {
  const { state, dispatch } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  const enabled = (t: PreviewTab): boolean => (isNew ? t === 'in-use' : AVAILABLE.includes(t))
  const tab: PreviewTab = enabled(state.doc.ui.previewTab) ? state.doc.ui.previewTab : 'in-use'
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    const ids = TABS.map((t) => t.id).filter(enabled)
    const cur = ids.indexOf(tab)
    const next = ids[(cur + (e.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length]
    dispatch({ type: 'SET_TAB', tab: next })
    tabRefs.current[TABS.findIndex((t) => t.id === next)]?.focus()
    e.preventDefault()
  }

  return (
    <main class={styles.preview} aria-label="Preview">
      <div class={styles.bar}>
        <div class={styles.tabs} role="tablist" aria-label="Preview views" onKeyDown={onKeyDown}>
          {TABS.map((t, i) => {
            const on = enabled(t.id)
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el
                }}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                class={cx(styles.tab, tab === t.id && styles.tabActive)}
                aria-selected={tab === t.id}
                aria-controls="preview-panel"
                aria-disabled={!on}
                tabIndex={tab === t.id ? 0 : -1}
                title={on ? undefined : 'Not available yet'}
                onClick={() => on && dispatch({ type: 'SET_TAB', tab: t.id })}
              >
                {t.label}
              </button>
            )
          })}
        </div>
        <div class={styles.modes} role="group" aria-label="Preview mode">
          <button type="button" class={cx(styles.mode, styles.modeActive)} aria-pressed="true" aria-label="Light preview" title="Light preview">
            <IconSunSmall24 />
          </button>
          <button type="button" class={styles.mode} aria-pressed="false" aria-disabled="true" aria-label="Dark preview (not available yet)" title="Dark preview comes with the color system">
            <IconMoonSmall24 />
          </button>
        </div>
      </div>
      <div id="preview-panel" class={styles.content} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {isNew ? <NewScalePreview /> : tab === 'curves' ? <CurvesPreview /> : tab === 'contrast' ? <ContrastPreview /> : tab === 'variables' ? <VariablesPreview /> : <InUse />}
      </div>
    </main>
  )
}

import { IconMoonSmall24, IconSunSmall24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useRef } from 'preact/hooks'

import { areaOf } from '../../lib/areas'
import type { PreviewTab } from '../../types/state'
import { ContrastPreview } from '../preview/Contrast'
import { CurvesPreview } from '../preview/Curves'
import { InUse } from '../preview/InUse'
import { NewScalePreview } from '../preview/NewScalePreview'
import { PreviewAs } from '../preview/PreviewAs'
import { SampleApp } from '../preview/SampleApp'
import { VariablesPreview } from '../preview/Variables'
import { activeScale, useStore } from '../store'
import { cx } from '../util'
import styles from './Preview.css'

const TABS: { id: PreviewTab; label: string }[] = [
  { id: 'in-use', label: 'In use' },
  { id: 'curves', label: 'Curves' },
  { id: 'contrast', label: 'Contrast' },
  { id: 'variables', label: 'Variables' },
  { id: 'ui', label: 'UI' },
]

/** The System view only has the UI tab; scale views have all of them. */
const SCALE_TABS: PreviewTab[] = ['in-use', 'curves', 'contrast', 'variables', 'ui']

export function Preview() {
  const { state, dispatch } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  const isSystem = state.doc.activeView.kind === 'system'
  const active = activeScale(state.doc)
  const playground = active !== null && areaOf(active) === 'playground'
  const enabled = (t: PreviewTab): boolean =>
    isNew ? t === 'in-use' : isSystem ? t === 'ui' : SCALE_TABS.includes(t) && !(playground && t === 'variables')
  const tab: PreviewTab = enabled(state.doc.ui.previewTab) ? state.doc.ui.previewTab : isSystem ? 'ui' : 'in-use'
  // Dark mode applies to the UI tab (role colors have a Dark value; scales do not).
  const darkOn = tab === 'ui'
  const mode = darkOn ? state.doc.ui.previewMode : 'light'
  const setMode = (m: 'light' | 'dark'): void => dispatch({ type: 'SET_UI', patch: { previewMode: m } })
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
                title={on ? undefined : isSystem ? 'Pick a scale in the rail for this view' : playground ? 'Playground scales don’t write variables' : 'Create the scale first'}
                onClick={() => on && dispatch({ type: 'SET_TAB', tab: t.id })}
              >
                {t.label}
              </button>
            )
          })}
        </div>
        {tab === 'ui' && !isNew ? <PreviewAs /> : null}
        <div class={styles.modes} role="group" aria-label="Preview mode">
          <button type="button" class={cx(styles.mode, mode === 'light' && styles.modeActive)} aria-pressed={mode === 'light'} aria-label="Light preview" title="Light preview" onClick={() => setMode('light')}>
            <IconSunSmall24 />
          </button>
          <button
            type="button"
            class={cx(styles.mode, mode === 'dark' && styles.modeActive)}
            aria-pressed={mode === 'dark'}
            aria-disabled={!darkOn}
            aria-label={darkOn ? 'Dark preview' : 'Dark preview (UI tab only)'}
            title={darkOn ? 'Dark preview' : 'Dark preview applies to the UI tab'}
            onClick={() => darkOn && setMode('dark')}
          >
            <IconMoonSmall24 />
          </button>
        </div>
      </div>
      <div id="preview-panel" class={styles.content} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {isNew ? <NewScalePreview /> : tab === 'curves' ? <CurvesPreview /> : tab === 'contrast' ? <ContrastPreview /> : tab === 'variables' ? <VariablesPreview /> : tab === 'ui' ? <SampleApp /> : <InUse />}
      </div>
    </main>
  )
}

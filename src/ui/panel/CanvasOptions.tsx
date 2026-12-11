import { Checkbox, Dropdown, SegmentedControl } from '@create-figma-plugin/ui'
import { h } from 'preact'

import { inArea } from '../../lib/areas'
import type { CanvasPrefs } from '../../types/state'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import styles from './panel.css'

const LAYOUT_OPTIONS = [
  { value: 'grid', children: 'Grid' },
  { value: 'row', children: 'Row' },
  { value: 'column', children: 'Column' },
]

const LABELS: { key: keyof CanvasPrefs['labels']; text: string }[] = [
  { key: 'step', text: 'Step name' },
  { key: 'hexOklch', text: 'HEX + OKLCH' },
  { key: 'wcag', text: 'WCAG 2.2 on white / black' },
  { key: 'contrastGrid', text: 'Contrast grid' },
  { key: 'apca', text: 'APCA Lc (info only)' },
]

export function layoutName(layout: CanvasPrefs['layout']): string {
  return LAYOUT_OPTIONS.find((o) => o.value === layout)?.children ?? ''
}

/** R5: options for "Add palette to file". */
export function CanvasOptions() {
  const { state, dispatch } = useStore()
  const { name } = useScaleModel()
  const canvas = state.doc.output.canvas
  return (
    <div class={styles.stack}>
      <div class={styles.field}>
        <span class={styles.label} id="layout-label">
          Layout
        </span>
        <div role="group" aria-labelledby="layout-label">
          <SegmentedControl
            options={LAYOUT_OPTIONS}
            value={canvas.layout}
            onValueChange={(v: string) => dispatch({ type: 'SET_CANVAS', patch: { layout: v as CanvasPrefs['layout'] } })}
          />
        </div>
      </div>

      <div class={styles.field}>
        <span class={styles.label} id="scope-label">
          Scales
        </span>
        <div class={styles.input}>
          <Dropdown
            aria-labelledby="scope-label"
            options={[
              { value: 'selected', text: `${name} · selected` },
              { value: 'all', text: `All ${state.doc.ui.area === 'playground' ? 'Playground' : 'Library'} scales (${inArea(state.doc, state.doc.ui.area).length})` },
            ]}
            value={canvas.scope}
            onValueChange={(v: string) => dispatch({ type: 'SET_CANVAS', patch: { scope: v === 'all' ? 'all' : 'selected' } })}
          />
        </div>
      </div>

      <fieldset class={styles.radioGroup}>
        <legend>Labels</legend>
        {LABELS.map((l) => (
          <Checkbox key={l.key} value={canvas.labels[l.key]} onValueChange={(v: boolean) => dispatch({ type: 'SET_CANVAS', patch: {}, labels: { [l.key]: v } })}>
            {l.text}
          </Checkbox>
        ))}
      </fieldset>

      <fieldset class={styles.radioGroup}>
        <legend>On this page</legend>
        <Checkbox value={state.local.replaceExisting} onValueChange={(v: boolean) => dispatch({ type: 'LOCAL', patch: { replaceExisting: v } })}>
          Replace existing palette
        </Checkbox>
        <p class={styles.note}>
          {state.local.replaceExisting
            ? 'A palette this plugin added for the scale is rebuilt in place.'
            : 'A new palette frame is added; existing ones are left alone.'}
        </p>
      </fieldset>
    </div>
  )
}

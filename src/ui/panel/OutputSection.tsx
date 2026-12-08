import { Checkbox, Dropdown, SegmentedControl } from '@create-figma-plugin/ui'
import { h } from 'preact'

import type { CanvasPrefs } from '../../types/state'
import { Section } from '../components/Section'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import styles from './panel.css'

const OUTPUT_OPTIONS = [
  { value: 'canvas', children: 'Canvas' },
  { value: 'variables', children: 'Variables', disabled: true },
]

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

/** R5: options for "Add palette to file". Variables arrive with Phase 3. */
export function OutputSection() {
  const { state, dispatch } = useStore()
  const { name } = useScaleModel()
  const isNew = state.doc.activeView.kind === 'new'
  const canvas = state.doc.output.canvas
  const layoutName = LAYOUT_OPTIONS.find((o) => o.value === canvas.layout)?.children ?? ''

  if (isNew) return <Section id="output" title="Output" summary="—" open={false} disabled onToggle={() => undefined} />

  return (
    <Section
      id="output"
      title="Output"
      summary={`Canvas · ${layoutName}`}
      open={state.local.sections.output}
      onToggle={() => dispatch({ type: 'TOGGLE_SECTION', id: 'output' })}
    >
      <div role="group" aria-label="Output" title="Variables come in a later version">
        <SegmentedControl
          options={OUTPUT_OPTIONS}
          value={state.local.outputTab}
          onValueChange={(v: string) => dispatch({ type: 'LOCAL', patch: { outputTab: v === 'variables' ? 'variables' : 'canvas' } })}
        />
      </div>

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
              { value: 'all', text: `All scales (${state.doc.scales.length})` },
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
    </Section>
  )
}

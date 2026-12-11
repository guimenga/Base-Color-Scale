import { SegmentedControl } from '@create-figma-plugin/ui'
import { h } from 'preact'

import { areaOf } from '../../lib/areas'
import { Section } from '../components/Section'
import { usePalettesModel } from '../palettesModel'
import { activeScale, useStore } from '../store'
import { CanvasOptions, layoutName } from './CanvasOptions'
import { VariablesOptions } from './VariablesOptions'

const OUTPUT_OPTIONS = [
  { value: 'canvas', children: 'Canvas' },
  { value: 'variables', children: 'Variables' },
]

/** R5 / R6: options for "Add palette to file" and "Add to library". */
export function OutputSection() {
  const { state, dispatch } = useStore()
  const isNew = state.doc.activeView.kind === 'new'
  const tab = state.local.outputTab
  const stale = usePalettesModel().stale.length
  const staleNote = stale > 0 ? ` · ${stale} out of date` : ''

  if (isNew) return <Section id="output" title="Output" summary="—" open={false} disabled onToggle={() => undefined} />

  const active = activeScale(state.doc)
  if (active && areaOf(active) === 'playground') {
    // Playground scales never write variables (SPEC 14c).
    return (
      <Section id="output" title="Output" summary={`Canvas only · ${layoutName(state.doc.output.canvas.layout)}${staleNote}`} open={state.local.sections.output} onToggle={() => dispatch({ type: 'TOGGLE_SECTION', id: 'output' })}>
        <CanvasOptions />
      </Section>
    )
  }

  const summary = (tab === 'canvas' ? `Canvas · ${layoutName(state.doc.output.canvas.layout)}` : `Variables · ${state.doc.output.variables.collectionName}`) + staleNote
  return (
    <Section id="output" title="Output" summary={summary} open={state.local.sections.output} onToggle={() => dispatch({ type: 'TOGGLE_SECTION', id: 'output' })}>
      <div role="group" aria-label="Output">
        <SegmentedControl
          options={OUTPUT_OPTIONS}
          value={tab}
          onValueChange={(v: string) => {
            const next = v === 'variables' ? 'variables' : 'canvas'
            dispatch({ type: 'LOCAL', patch: { outputTab: next } })
            // Show the matching preview (R5 Contrast, R6 Variables).
            dispatch({ type: 'SET_TAB', tab: next === 'variables' ? 'variables' : 'contrast' })
          }}
        />
      </div>
      {tab === 'canvas' ? <CanvasOptions /> : <VariablesOptions />}
    </Section>
  )
}

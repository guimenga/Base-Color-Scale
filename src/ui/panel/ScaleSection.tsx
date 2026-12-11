import { Dropdown, IconButton, IconCollapse24, IconExpand24, IconMinusSmall24, IconPlusSmall24, IconReset16, Textbox, TextboxNumeric } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useState } from 'preact/hooks'

import { stepNames } from '../../engine/colorEngine'
import { effectiveNaming, parseCustomNames, resetAllCurves, setNaming, setStepCount, STEP_LIMITS } from '../../lib/scaleEdits'
import type { ScaleConfig } from '../../types/state'
import { CurveBlock } from '../components/CurveBlock'
import { Section } from '../components/Section'
import { channelModels } from '../curves'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import styles from './panel.css'

function namingSummary(names: string[], naming: ReturnType<typeof effectiveNaming>): string {
  if (naming === '50-950') return '50–950'
  if (naming === 'index') return `1–${names.length}`
  return `${names[0]}–${names[names.length - 1]}`
}

export function ScaleSection() {
  const { state, dispatch } = useStore()
  const { config, params, result } = useScaleModel()
  const inspecting = config !== null && state.local.selectedStep !== null
  const curvesInPreview = state.doc.ui.previewTab === 'curves'
  const naming = effectiveNaming(params)
  const names = result.steps.map((s) => s.name)
  const open = state.local.sections.scale && !inspecting
  const summary = inspecting && curvesInPreview ? 'Curves open in preview' : `${params.steps} steps · ${namingSummary(names, naming)}`

  const update = (fn: (s: ScaleConfig) => ScaleConfig): void => {
    if (config) dispatch({ type: 'UPDATE_SCALE', id: config.id, update: fn })
  }

  const [stepsText, setStepsText] = useState(String(params.steps))
  useEffect(() => setStepsText(String(params.steps)), [params.steps])

  const [customText, setCustomText] = useState('')
  const [customMode, setCustomMode] = useState(false)
  useEffect(() => {
    setCustomMode(Array.isArray(params.naming))
    setCustomText(names.join(', '))
  }, [config?.id, params.steps, Array.isArray(params.naming)])
  const customResult = parseCustomNames(customText, params.steps)

  const onToggle = (): void => {
    if (inspecting) {
      dispatch({ type: 'SELECT_STEP', index: null })
      dispatch({ type: 'TOGGLE_SECTION', id: 'scale', open: true })
    } else dispatch({ type: 'TOGGLE_SECTION', id: 'scale' })
  }

  const namingOptions = [
    { value: '50-950', text: '50 – 950', disabled: params.steps !== 11 },
    { value: '100s', text: `100 – ${params.steps * 100}` },
    { value: 'index', text: `1 – ${params.steps}` },
    { value: 'custom', text: 'Custom…' },
  ]

  const onNaming = (v: string): void => {
    if (v === 'custom') {
      setCustomMode(true)
      setCustomText(stepNames(params.steps, Array.isArray(params.naming) ? params.naming : naming === 'custom' ? '100s' : naming).join(', '))
      return
    }
    setCustomMode(false)
    update((s) => setNaming(s, v as '50-950' | '100s' | 'index'))
  }

  const onCustomText = (text: string): void => {
    setCustomText(text)
    const r = parseCustomNames(text, params.steps)
    if ('names' in r) update((s) => setNaming(s, r.names))
  }

  if (!config) {
    return (
      <Section id="scale" title="Scale" summary={summary} open={state.local.sections.scale} onToggle={onToggle}>
        <p class={styles.note}>Create the scale to change its steps, naming and curves. It starts with 11 steps named 50–950.</p>
      </Section>
    )
  }

  const stepsNote = config.importedFrom
    ? 'Changing the number of steps clears edited and locked steps. Step names from the file are kept.'
    : 'Changing the number of steps clears edited and locked steps.'

  const select = (i: number): void => dispatch({ type: 'SELECT_STEP', index: i })

  return (
    <Section id="scale" title="Scale" summary={summary} open={open} onToggle={onToggle}>
      <div class={styles.grid2}>
        <div class={styles.field}>
          <span class={styles.label} id="steps-label">
            Steps
          </span>
          <div
            class={styles.stepper}
            role="group"
            aria-labelledby="steps-label"
            aria-describedby="steps-note"
            title={stepsNote}
          >
            <span id="steps-note" class="bcs-visually-hidden">
              {stepsNote}
            </span>
            <IconButton
              aria-label="Fewer steps"
              title="Fewer steps"
              disabled={params.steps <= STEP_LIMITS.min}
              onClick={() => update((s) => setStepCount(s, s.params.steps - 1))}
            >
              <IconMinusSmall24 />
            </IconButton>
            <div class={styles.stepperValue}>
              <TextboxNumeric
                aria-labelledby="steps-label"
                value={stepsText}
                integer
                minimum={STEP_LIMITS.min}
                maximum={STEP_LIMITS.max}
                onValueInput={setStepsText}
                onNumericValueInput={(v: null | number) => {
                  if (v !== null && v >= STEP_LIMITS.min && v <= STEP_LIMITS.max) update((s) => setStepCount(s, v))
                }}
              />
            </div>
            <IconButton
              aria-label="More steps"
              title="More steps"
              disabled={params.steps >= STEP_LIMITS.max}
              onClick={() => update((s) => setStepCount(s, s.params.steps + 1))}
            >
              <IconPlusSmall24 />
            </IconButton>
          </div>
        </div>
        <div class={styles.field}>
          <span class={styles.label} id="naming-label">
            Naming
          </span>
          <Dropdown aria-labelledby="naming-label" options={namingOptions} value={customMode ? 'custom' : naming} onValueChange={onNaming} />
        </div>
      </div>
      {customMode ? (
        <div class={styles.field}>
          <label class={styles.label} for="custom-names">
            Step names, separated by commas
          </label>
          <div class={'error' in customResult ? `${styles.input} ${styles.inputInvalid}` : styles.input}>
            <Textbox
              id="custom-names"
              value={customText}
              onValueInput={onCustomText}
              spellCheck={false}
              aria-invalid={'error' in customResult}
              aria-describedby={'error' in customResult ? 'custom-names-error' : undefined}
            />
          </div>
          {'error' in customResult ? (
            <p id="custom-names-error" class={styles.error} role="alert">
              {customResult.error}
            </p>
          ) : null}
        </div>
      ) : null}

      <div class={styles.curvesHeader}>
        <span>Curves</span>
        <IconButton aria-label="Reset all curves" title="Reset all curves" onClick={() => update(resetAllCurves)}>
          <IconReset16 />
        </IconButton>
        {curvesInPreview ? (
          <IconButton aria-label="Show curves in the panel" title="Show curves in the panel" onClick={() => dispatch({ type: 'SET_TAB', tab: 'in-use' })}>
            <IconCollapse24 />
          </IconButton>
        ) : (
          <IconButton aria-label="Expand curves in the preview" title="Expand curves in the preview" onClick={() => dispatch({ type: 'SET_TAB', tab: 'curves' })}>
            <IconExpand24 />
          </IconButton>
        )}
      </div>
      {curvesInPreview ? (
        <p class={styles.note}>Curves are open in the preview.</p>
      ) : (
        channelModels(config, result).map((m) => (
          <CurveBlock key={m.channel} model={m} size="compact" selected={null} onUpdate={update} onSelect={select} />
        ))
      )}
    </Section>
  )
}

import { Button, IconInfo16 } from '@create-figma-plugin/ui'
import { h } from 'preact'

import { inArea } from '../../lib/areas'
import { importable } from '../../lib/import'
import { nearestIndex } from '../../lib/scaleEdits'
import { Badge } from '../components/RatioBadge'
import { RampStrip } from '../components/RampStrip'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import { ScaleWarnings } from './ScaleWarnings'
import styles from './preview.css'

/** R1: live preview of the scale before it is created. */
export function NewScalePreview() {
  const { result, params, name } = useScaleModel()
  const { state, dispatch } = useStore()
  const playground = state.doc.ui.area === 'playground'
  // First run in a file that already has color variables: offer to start from them.
  const found = !playground && inArea(state.doc, 'library').length === 0 ? importable(state.local.variables, state.doc) : null
  const n = result.steps.length
  const reduced = result.steps.filter((s) => s.gamutMapped).length
  const aa = result.steps.filter((s) => s.onWhite >= 4.5 || s.onBlack >= 4.5).length
  const pin = result.pinIndex !== null ? result.steps[result.pinIndex] : null
  const ref = result.steps[nearestIndex(result)]

  return (
    <div class={styles.stack}>
      {found && found.count > 0 ? (
        <div class={styles.importCard}>
          <div class={styles.importText}>
            <p class={styles.factTitle}>
              {found.count === 1 ? '1 color scale' : `${found.count} color scales`} in this file's variables
            </p>
            <p class={styles.factBody}>
              From {found.collections.join(', ')}. Import them into the Library to start from the colors you already have.
            </p>
          </div>
          <Button onClick={() => dispatch({ type: 'LOCAL', patch: { addScales: { only: null, tab: 'variables' } } })}>Import from variables</Button>
        </div>
      ) : null}
      <p class={styles.status}>
        <Badge tone="info">Preview</Badge>
        <span>Not created yet — updates as you type</span>
      </p>
      <ScaleWarnings />
      <RampStrip steps={result.steps} variant="tall" label={`Preview of the ${name} scale`} />
      <div class={styles.facts}>
        <div class={styles.card}>
          {pin ? (
            <div>
              <p class={styles.factTitle}>Pinned at {pin.name}</p>
              <p class={styles.factBody}>
                {params.pinStep === 'auto'
                  ? `L ${result.source.oklch.l.toFixed(3)} is the closest lightness. You can pick another step.`
                  : `You chose this step. Auto would pick ${ref.name}.`}
              </p>
            </div>
          ) : (
            <div>
              <p class={styles.factTitle}>Hue only</p>
              <p class={styles.factBody}>No step keeps the exact color; the scale uses its hue ({result.source.oklch.h.toFixed(1)}°) and chroma.</p>
            </div>
          )}
        </div>
        <div class={styles.card}>
          <p class={styles.factTitle}>
            {reduced} of {n} steps
          </p>
          <p class={styles.factBody}>had chroma reduced to fit sRGB.</p>
        </div>
        <div class={styles.card}>
          <p class={styles.factTitle}>
            {aa} of {n} steps
          </p>
          <p class={styles.factBody}>reach AA (4.5:1) with white or black text.</p>
        </div>
      </div>
      <div class={styles.info}>
        <IconInfo16 />
        <p>
          {playground
            ? 'Playground scales are for testing: they can go on the canvas but never write variables. Move one to Library when it’s ready.'
            : 'After this, the + in the rail suggests neutral and status scales built from this color.'}
        </p>
      </div>
    </div>
  )
}

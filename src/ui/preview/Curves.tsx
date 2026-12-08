import { h } from 'preact'

import type { ScaleConfig } from '../../types/state'
import { CurveBlock } from '../components/CurveBlock'
import { RampStrip } from '../components/RampStrip'
import { channelModels } from '../curves'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import styles from './preview.css'

/** R3: the three curves, large, with the step names on the x axis. */
export function CurvesPreview() {
  const { state, dispatch } = useStore()
  const { config, result, name } = useScaleModel()
  if (!config) return null
  const selected = state.local.selectedStep
  const update = (fn: (s: ScaleConfig) => ScaleConfig): void => dispatch({ type: 'UPDATE_SCALE', id: config.id, update: fn })
  const select = (i: number): void => dispatch({ type: 'SELECT_STEP', index: i })
  return (
    <div class={styles.stack}>
      <RampStrip steps={result.steps} variant="mini" selected={selected} locked={config.lockedSteps} onSelect={select} label={`${name} scale. Select a step to inspect it.`} />
      {channelModels(config, result).map((m) => (
        <CurveBlock key={m.channel} model={m} size="large" selected={selected} onUpdate={update} onSelect={select} />
      ))}
    </div>
  )
}

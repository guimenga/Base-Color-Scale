import { h } from 'preact'

import type { ScaleStep } from '../../engine/colorEngine'
import styles from './MiniRamp.css'

/** A small inline ramp (decorative; the label next to it names the scale). */
export function MiniRamp({ steps }: { steps: ScaleStep[] }) {
  return (
    <span class={styles.ramp} aria-hidden="true">
      {steps.map((s) => (
        <span key={s.index} class={styles.tile} style={{ background: s.hex }} />
      ))}
    </span>
  )
}

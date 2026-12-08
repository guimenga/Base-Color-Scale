import { ComponentChildren, h } from 'preact'
import { useMemo } from 'preact/hooks'

import { contrastRatio, mapTemplateStep, type RGB, type ScaleStep } from '../../engine/colorEngine'
import { formatRatio1, pickInk } from '../../lib/format'
import { RampStrip } from '../components/RampStrip'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import { ScaleWarnings } from './ScaleWarnings'
import styles from './preview.css'

const WHITE: RGB = { r: 1, g: 1, b: 1 }
const BLACK: RGB = { r: 0, g: 0, b: 0 }

/** "5.8:1", plus a visible note when the pair is below its minimum. */
function Ratio({ value, min }: { value: number; min: number }) {
  return (
    <span>
      {formatRatio1(value)}:1{value < min ? <span class={styles.fail}> (below {min}:1)</span> : null}
    </span>
  )
}

function Check({ color }: { color: string }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M1.5 5.2 4 7.5l4.5-5" fill="none" stroke={color} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  )
}

function InfoIcon({ color }: { color: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke={color} stroke-width="1.2" />
      <path d="M8 7v4M8 5v.01" stroke={color} stroke-width="1.4" stroke-linecap="round" />
    </svg>
  )
}

function Caption({ children }: { children: ComponentChildren }) {
  return <p class={styles.caption}>{children}</p>
}

/** R2 "In use": the scale applied to sample components, each with its contrast. */
export function InUse() {
  const { dispatch, state } = useStore()
  const { result, name, config } = useScaleModel()
  const steps = result.steps

  const m = useMemo(() => {
    const n = steps.length
    const at = (t: number): ScaleStep => steps[mapTemplateStep(t, n)]
    const inks = [
      { rgb: WHITE, hex: '#FFFFFF', label: 'white' },
      { rgb: steps[n - 1].rgb, hex: steps[n - 1].hex, label: steps[n - 1].name },
      { rgb: steps[0].rgb, hex: steps[0].hex, label: steps[0].name },
      { rgb: BLACK, hex: '#000000', label: 'black' },
    ]
    const s = { s0: at(0), s1: at(1), s2: at(2), s3: at(3), s4: at(4), s6: at(6), s7: at(7), s8: at(8), s9: at(9) }
    const primaryInk = pickInk(s.s4.rgb, inks, 4.5)
    const knobInk = pickInk(s.s4.rgb, inks, 3)
    const on = (a: ScaleStep, b: RGB): number => contrastRatio(a.rgb, b)
    return {
      ...s,
      primaryInk,
      knobInk,
      whiteOnFill: contrastRatio(WHITE, s.s4.rgb),
      outlineText: on(s.s7, WHITE),
      subtle: on(s.s8, s.s1.rgb),
      alertTitle: on(s.s9, s.s0.rgb),
      alertBody: on(s.s8, s.s0.rgb),
      link: on(s.s6, WHITE),
      tag: on(s.s7, s.s1.rgb),
    }
  }, [steps])

  return (
    <div class={styles.stack}>
      <ScaleWarnings />
      <RampStrip
        steps={steps}
        variant="medium"
        selected={state.local.selectedStep}
        locked={config?.lockedSteps}
        onSelect={(i) => dispatch({ type: 'SELECT_STEP', index: i })}
        label={`${name} scale. Select a step to inspect it.`}
      />
      <div class={styles.sample} aria-label={`Sample components using ${name}`} role="group">
        <div class={styles.sampleRow} aria-hidden="true">
          <span class={styles.btn} style={{ background: m.s4.hex, color: m.primaryInk.hex }}>
            Primary
          </span>
          <span class={styles.btn} style={{ borderColor: m.s3.hex, color: m.s7.hex }}>
            Outline
          </span>
          <span class={styles.btn} style={{ background: m.s1.hex, color: m.s8.hex }}>
            Subtle
          </span>
          <span class={styles.btn} style={{ color: m.s7.hex }}>
            Ghost
          </span>
        </div>
        <Caption>
          {m.s4.name} + {m.primaryInk.label} text <Ratio value={m.primaryInk.ratio} min={4.5} /> · outline {m.s3.name} border + {m.s7.name} text{' '}
          <Ratio value={m.outlineText} min={4.5} /> · subtle {m.s1.name} + {m.s8.name} <Ratio value={m.subtle} min={4.5} />
        </Caption>

        <div class={styles.alert} style={{ background: m.s0.hex, borderColor: m.s2.hex }} aria-hidden="true">
          <InfoIcon color={m.s9.hex} />
          <div>
            <p class={styles.alertTitle} style={{ color: m.s9.hex }}>
              Heads up
            </p>
            <p style={{ color: m.s8.hex }}>Your trial ends in 3 days.</p>
          </div>
        </div>
        <Caption>
          Alert: {m.s0.name} surface, {m.s2.name} border, {m.s9.name} title <Ratio value={m.alertTitle} min={4.5} />, {m.s8.name} body{' '}
          <Ratio value={m.alertBody} min={4.5} />
        </Caption>

        <div class={styles.sampleRow} aria-hidden="true">
          <span class={styles.link} style={{ color: m.s6.hex }}>
            Link text
          </span>
          <span class={styles.tag} style={{ background: m.s1.hex, color: m.s7.hex }}>
            Tag
          </span>
          <span class={styles.switch} style={{ background: m.s4.hex }}>
            <span class={styles.knob} style={{ background: m.knobInk.hex }} />
          </span>
          <span class={styles.checkbox} style={{ background: m.s4.hex }}>
            <Check color={m.knobInk.hex} />
          </span>
          <span class={styles.progress} style={{ background: m.s1.hex }}>
            <span class={styles.progressFill} style={{ display: 'block', background: m.s4.hex }} />
          </span>
        </div>
        <Caption>
          Link {m.s6.name} on white <Ratio value={m.link} min={4.5} /> · tag {m.s1.name} + {m.s7.name} <Ratio value={m.tag} min={4.5} /> · switch and checkbox:{' '}
          {m.knobInk.label} knob/check on {m.s4.name} <Ratio value={m.knobInk.ratio} min={3} />
          {m.knobInk.label !== 'white' ? ` (white would be ${formatRatio1(m.whiteOnFill)}:1, below 3:1)` : ''} · progress {m.s1.name} track, {m.s4.name} fill
        </Caption>
      </div>
    </div>
  )
}

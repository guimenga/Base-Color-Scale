import { h } from 'preact'

import type { ScaleStep } from '../../engine/colorEngine'
import { bareHex } from '../../lib/format'
import { cx } from '../util'
import styles from './RampStrip.css'

interface RampStripProps {
  steps: ScaleStep[]
  variant: 'tall' | 'medium' | 'mini'
  selected?: number | null
  /** Indices of locked steps (marked with a lock). */
  locked?: number[]
  onSelect?: (index: number) => void
  label: string
}

function LockIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="1.5" y="4.5" width="7" height="5" rx="1" fill="currentColor" />
      <path d="M3 4.5V3a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" stroke-width="1" />
    </svg>
  )
}

export function PinIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4 1.5h4M5 1.5v3L3 7h6L7 4.5v-3M6 7v3.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  )
}

/** A horizontal ramp: one tile per step with its name, HEX and pin marker. Tiles select a step when `onSelect` is given. */
export function RampStrip({ steps, variant, selected = null, locked = [], onSelect, label }: RampStripProps) {
  return (
    <div class={cx(styles.strip, styles[variant])} role={onSelect ? 'group' : 'img'} aria-label={label}>
      {steps.map((s) => {
        const dark = s.onBlack >= s.onWhite
        const isLocked = locked.includes(s.index)
        const content = (
          <span class={styles.content}>
            <span class={styles.name}>
              {s.name}
              {isLocked ? <LockIcon /> : null}
            </span>
            {variant !== 'mini' ? <span class={styles.hex}>{bareHex(s.hex)}</span> : null}
            {variant !== 'mini' && s.pinned ? (
              <span class={styles.pin}>
                <PinIcon />
              </span>
            ) : null}
          </span>
        )
        const cls = cx(styles.tile, dark ? styles.inkDark : styles.inkLight, selected === s.index && styles.selected)
        return onSelect ? (
          <button
            key={s.index}
            type="button"
            class={cls}
            style={{ background: s.hex }}
            aria-label={`Step ${s.name}, ${s.hex}${s.pinned ? ', pinned source color' : ''}${isLocked ? ', locked' : ''}`}
            aria-pressed={selected === s.index}
            onClick={() => onSelect(s.index)}
          >
            {content}
          </button>
        ) : (
          <span key={s.index} class={cls} style={{ background: s.hex }}>
            {content}
          </span>
        )
      })}
    </div>
  )
}

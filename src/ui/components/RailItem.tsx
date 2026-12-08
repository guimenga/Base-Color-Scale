import { h } from 'preact'

import { cx } from '../util'
import styles from './RailItem.css'

interface RailItemProps {
  hexes: string[]
  label: string
  selected: boolean
  onClick: () => void
}

/** One scale in the rail: a mini vertical ramp and its name. */
export function RailItem({ hexes, label, selected, onClick }: RailItemProps) {
  return (
    <button type="button" class={cx(styles.item, selected && styles.selected)} aria-current={selected ? 'page' : undefined} onClick={onClick} title={label}>
      <span class={styles.ramp} aria-hidden="true">
        {hexes.map((hex, i) => (
          <span key={i} class={styles.chip} style={{ background: hex }} />
        ))}
      </span>
      <span class={styles.label}>{label}</span>
    </button>
  )
}

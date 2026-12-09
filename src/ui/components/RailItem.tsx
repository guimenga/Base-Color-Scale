import { h } from 'preact'

import { cx } from '../util'
import styles from './RailItem.css'

interface RailItemProps {
  hexes: string[]
  label: string
  selected: boolean
  onClick: () => void
  /** Opens the scale menu at a viewport point (right-click, Shift+F10 or the Menu key). */
  onMenu?: (at: { x: number; y: number }) => void
}

/** One scale in the rail: a mini vertical ramp and its name. */
export function RailItem({ hexes, label, selected, onClick, onMenu }: RailItemProps) {
  return (
    <button type="button" class={cx(styles.item, selected && styles.selected)} aria-current={selected ? 'page' : undefined} onClick={onClick}
      title={label}
      aria-haspopup={onMenu ? 'menu' : undefined}
      onContextMenu={(e) => {
        if (!onMenu) return
        e.preventDefault()
        onMenu({ x: e.clientX, y: e.clientY })
      }}
      onKeyDown={(e) => {
        if (!onMenu || !(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return
        e.preventDefault()
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
        onMenu({ x: r.right + 4, y: r.top })
      }}
    >
      <span class={styles.ramp} aria-hidden="true">
        {hexes.map((hex, i) => (
          <span key={i} class={styles.chip} style={{ background: hex }} />
        ))}
      </span>
      <span class={styles.label}>{label}</span>
    </button>
  )
}

import { ComponentChildren, h } from 'preact'

import type { WcagLevel } from '../../engine/colorEngine'
import { levelTone, shortLevel, type BadgeTone } from '../../lib/format'
import styles from './RatioBadge.css'

/** Text-on-tint badge. Always carries text; color is never the only signal. */
export function Badge({ tone, children, title }: { tone: BadgeTone; children: ComponentChildren; title?: string }) {
  return (
    <span class={`${styles.badge} ${styles[tone]}`} title={title}>
      {children}
    </span>
  )
}

/** WCAG level badge ("AAA", "AA", "AA L", "Fail"). */
export function LevelBadge({ level }: { level: WcagLevel }) {
  return (
    <Badge tone={levelTone(level)} title={level === 'AA Large' ? 'AA for large text only (3:1)' : undefined}>
      {shortLevel(level)}
    </Badge>
  )
}

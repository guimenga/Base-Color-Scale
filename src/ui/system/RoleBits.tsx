import { h } from 'preact'

import type { ResolvedMode, ResolvedRole, WcagLevel } from '../../engine/colorEngine'
import { formatRatio1 } from '../../lib/format'
import { Badge, LevelBadge } from '../components/RatioBadge'
import styles from './system.css'

/** The sparkle shown when auto-pick moved a step. */
export function Sparkle({ title }: { title?: string }) {
  return (
    <svg class={styles.sparkle} width="12" height="12" viewBox="0 0 12 12" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      {title ? <title>{title}</title> : null}
      <path d="M6 0.5 7.2 4.8 11.5 6 7.2 7.2 6 11.5 4.8 7.2 0.5 6 4.8 4.8Z" fill="currentColor" />
    </svg>
  )
}

/** A pair: "Aa" in the ink on the surface. A line: a rounded box drawn with the line on its background. */
export function RoleChip({ role, mode }: { role: ResolvedRole; mode: ResolvedMode }) {
  if (role.spec.kind === 'line') {
    return (
      <span class={styles.chip} style={{ background: mode.surface.hex }} aria-hidden="true">
        <span class={styles.lineSample} style={{ borderColor: mode.ink.hex }} />
      </span>
    )
  }
  return (
    <span class={styles.chip} style={{ background: mode.surface.hex, color: mode.ink.hex }} aria-hidden="true">
      Aa
    </span>
  )
}

export function ModeBadge({ role, mode }: { role: ResolvedRole; mode: ResolvedMode }) {
  if (role.spec.kind === 'pair') return <LevelBadge level={mode.level as WcagLevel} />
  if (mode.level === 'Decorative') return <Badge tone="neutral" title="Decorative: no minimum contrast">deco</Badge>
  return mode.passes ? <Badge tone="pass" title="Meets 3:1 for UI components">3:1</Badge> : <Badge tone="fail">Fail</Badge>
}

/** A pair that passes with less than 0.1 to spare (e.g. 4.50:1). */
export function isTight(role: ResolvedRole, mode: ResolvedMode): boolean {
  return mode.passes && role.spec.minRatio > 0 && mode.ratio < role.spec.minRatio + 0.1
}

export function RatioText({ role, mode }: { role: ResolvedRole; mode: ResolvedMode }) {
  const tight = isTight(role, mode)
  return (
    <span class={tight ? `${styles.ratio} ${styles.tight}` : styles.ratio} title={tight ? 'Tight: passes with almost no margin' : undefined}>
      {formatRatio1(mode.ratio)}
      {tight ? <span class="bcs-visually-hidden"> (tight)</span> : null}
    </span>
  )
}

export function levelText(role: ResolvedRole, mode: ResolvedMode): string {
  if (role.spec.kind === 'pair') return mode.level === 'AA Large' ? 'AA large only' : String(mode.level)
  return mode.level === 'Decorative' ? 'decorative' : mode.passes ? 'meets 3:1' : 'fails 3:1'
}

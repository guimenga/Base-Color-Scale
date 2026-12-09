import { IconButton, IconLoopSmall24 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useState } from 'preact/hooks'

import { bareHex, type BadgeTone } from '../../lib/format'
import type { ReadVariablesHandler } from '../../types/events'
import type { PlanRow, VariableStatus, VariablesPlan } from '../../types/variables'
import { Badge } from '../components/RatioBadge'
import { cx } from '../util'
import { useVariablesModel } from '../variablesModel'
import styles from './variables.css'

const STATUS: Record<VariableStatus, { text: string; tone: BadgeTone }> = {
  new: { text: 'New', tone: 'info' },
  update: { text: 'Update', tone: 'large' },
  unchanged: { text: 'Unchanged', tone: 'neutral' },
  conflict: { text: 'Conflict', tone: 'fail' },
}

/** "color / brand" for "color/brand/50". */
function groupOf(name: string): string {
  const parts = name.split('/')
  return parts.length > 1 ? parts.slice(0, -1).join(' / ') : '—'
}

/** "brand/50" for "color/brand/50" (as in the R6 design); the last segment for shorter names. */
function labelOf(name: string): string {
  const parts = name.split('/')
  return parts.length > 2 ? parts.slice(1).join('/') : parts[parts.length - 1]
}

function statusTitle(r: PlanRow): string | undefined {
  if (r.reason === 'type') return 'A variable with this name exists but is not a color. It will be skipped.'
  if (r.reason === 'alias') return 'A variable with this name links to another variable. You choose before writing.'
  if (r.status === 'update') return `Changes: ${r.changes.join(', ')}`
  return undefined
}

function headerNote(plan: VariablesPlan, loaded: boolean): string {
  if (!loaded) return 'Reading variables…'
  const c = plan.counts
  if (c.new === plan.rows.length) return 'Preview · nothing written yet'
  const parts: string[] = []
  if (c.new > 0) parts.push(`${c.new} new`)
  if (c.update > 0) parts.push(`${c.update} to update`)
  if (c.alias + c.type > 0) parts.push(`${c.alias + c.type} conflict${c.alias + c.type === 1 ? '' : 's'}`)
  if (c.unchanged > 0) parts.push(`${c.unchanged} unchanged`)
  return parts.length > 0 && (c.new > 0 || c.update > 0 || c.alias + c.type > 0) ? `Preview · ${parts.join(', ')}` : 'Up to date'
}

/** R6: a mock of Figma's local variables panel with the status of every variable to write. */
export function VariablesPreview() {
  const { plan, loaded, target } = useVariablesModel()
  const [group, setGroup] = useState<string | null>(null)

  const groups = new Map<string, PlanRow[]>()
  for (const r of plan.rows) groups.set(groupOf(r.name), [...(groups.get(groupOf(r.name)) ?? []), r])
  const shown = group !== null && groups.has(group) ? [[group, groups.get(group) ?? []] as const] : [...groups.entries()]

  return (
    <section class={styles.panel} aria-labelledby="vars-title">
      <header class={styles.header}>
        <h2 id="vars-title" class={styles.title}>
          Local variables
        </h2>
        <span class={styles.muted}>{headerNote(plan, loaded)}</span>
        <IconButton aria-label="Read the variables in the file again" title="Read the variables in the file again" onClick={() => emit<ReadVariablesHandler>('READ_VARIABLES')}>
          <IconLoopSmall24 />
        </IconButton>
      </header>
      <div class={styles.body}>
        <nav class={styles.side} aria-label="Collections and groups">
          <h3 class={styles.sideTitle}>Collections</h3>
          <div class={cx(styles.sideItem, styles.sideItemOn)}>
            <span>
              {plan.collection.name}
              {target ? null : <span class={styles.muted}> (new)</span>}
            </span>
            <span class={styles.count}>{plan.rows.length}</span>
          </div>
          <div class={cx(styles.sideItem, styles.sideItemOff)} title="Created with the color system">
            <span>Semantic</span>
            <span>—</span>
          </div>
          <h3 class={styles.sideTitle}>Groups</h3>
          <ul class={styles.groups}>
            {[null, ...groups.keys()].map((g) => (
              <li key={g ?? 'all'}>
                <button type="button" class={cx(styles.sideItem, group === g && styles.sideItemOn)} aria-pressed={group === g} onClick={() => setGroup(g)}>
                  <span>{g ?? 'All'}</span>
                  <span class={styles.count}>{g === null ? plan.rows.length : groups.get(g)?.length ?? 0}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div class={styles.tableWrap}>
          <table class={styles.table}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Value</th>
                <th scope="col">
                  <span class="bcs-visually-hidden">Status</span>
                </th>
              </tr>
            </thead>
            {shown.map(([g, rows]) => (
              <tbody key={g}>
                <tr>
                  <th scope="colgroup" colSpan={3} class={styles.groupRow}>
                    {g}
                  </th>
                </tr>
                {rows.map((r) => (
                  <tr key={`${r.scaleId}-${r.step}`}>
                    <td>
                      <span class={styles.name}>
                        <span class={styles.swatch} style={{ background: r.hex }} aria-hidden="true" />
                        <span title={r.name}>{labelOf(r.name)}</span>
                      </span>
                    </td>
                    <td class={styles.hex}>{bareHex(r.hex)}</td>
                    <td class={styles.status}>
                      <Badge tone={STATUS[r.status].tone} title={statusTitle(r)}>
                        {STATUS[r.status].text}
                      </Badge>
                      {r.reason ? <span class={styles.muted}>{r.reason === 'alias' ? 'alias' : 'not a color'}</span> : null}
                      {r.status === 'update' ? <span class="bcs-visually-hidden">: {r.changes.join(', ')}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {plan.rows.length === 0 ? <p class={styles.empty}>Check a scale in Output › Variables.</p> : null}
        </div>
      </div>
    </section>
  )
}

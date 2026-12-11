import { Button, IconButton, IconLoopSmall24 } from '@create-figma-plugin/ui'
import { emit } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useState } from 'preact/hooks'

import { bareHex, type BadgeTone } from '../../lib/format'
import { driftPayload, type DriftRow } from '../../lib/variables'
import type { ReadVariablesHandler, WritePrimitivesHandler } from '../../types/events'
import type { PlanRow, VariableStatus, VariablesPlan } from '../../types/variables'
import { Badge } from '../components/RatioBadge'
import { cx } from '../util'
import { useStore } from '../store'
import { pendingWrite, useDrift, useVariablesModel } from '../variablesModel'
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

const SHOWN_DRIFT = 5

/** Variables changed in Figma since the plugin wrote them, with a rewrite action (SPEC 14b). */
function DriftNotice({ rows }: { rows: DriftRow[] }) {
  const { state, dispatch } = useStore()
  const { target } = useDrift()
  const n = rows.length
  const plural = n === 1 ? 'variable' : 'variables'
  const rewrite = (): void => {
    const payload = driftPayload(rows, target, state.doc.output.variables, state.doc)
    if (!payload || state.local.busy) return
    pendingWrite.state = state.doc
    dispatch({ type: 'LOCAL', patch: { busy: true } })
    emit<WritePrimitivesHandler>('WRITE_PRIMITIVES', payload)
  }
  return (
    <div class={styles.drift} role="region" aria-labelledby="drift-title">
      <div class={styles.driftHead}>
        <p id="drift-title" class={styles.driftTitle}>
          {n} {plural} changed in Figma
        </p>
        <Button secondary onClick={rewrite} disabled={state.local.busy || !target}>
          Rewrite {n} {plural}
        </Button>
      </div>
      <p class={styles.muted}>Their values no longer match what the plugin wrote. Rewriting sets them to the plugin's values again.</p>
      <ul class={styles.driftList}>
        {rows.slice(0, SHOWN_DRIFT).map((r) => (
          <li key={r.variableId} class={styles.driftRow}>
            <span class={styles.driftName} title={r.name}>
              {labelOf(r.name)}
            </span>
            <span class={styles.driftValue}>
              <span class={styles.swatch} style={{ background: r.recorded }} aria-hidden="true" />
              <span>
                <span class="bcs-visually-hidden">written </span>
                {bareHex(r.recorded)}
              </span>
            </span>
            <span aria-hidden="true">→</span>
            <span class={styles.driftValue}>
              {r.current ? <span class={styles.swatch} style={{ background: r.current }} aria-hidden="true" /> : null}
              <span>
                <span class="bcs-visually-hidden">now </span>
                {r.current ? bareHex(r.current) : 'an alias'}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {n > SHOWN_DRIFT ? <p class={styles.muted}>and {n - SHOWN_DRIFT} more</p> : null}
    </div>
  )
}

/** R6: a mock of Figma's local variables panel with the status of every variable to write. */
export function VariablesPreview() {
  const { plan, loaded, target } = useVariablesModel()
  const drift = useDrift()
  const changed = new Set(drift.rows.map((r) => r.variableId))
  const [group, setGroup] = useState<string | null>(null)
  const { state } = useStore()
  // Imported scales (v0.4) write to their own collections; list those next to the plugin's.
  const ownCounts = new Map<string, number>()
  for (const r of plan.rows) if (r.collectionId) ownCounts.set(r.collectionId, (ownCounts.get(r.collectionId) ?? 0) + 1)
  const mainCount = plan.rows.length - [...ownCounts.values()].reduce((a, b) => a + b, 0)
  const collectionName = (id: string): string => state.local.variables?.collections.find((c) => c.id === id)?.name ?? 'Imported'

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
      {drift.rows.length > 0 ? <DriftNotice rows={drift.rows} /> : null}
      <div class={styles.body}>
        <nav class={styles.side} aria-label="Collections and groups">
          <h3 class={styles.sideTitle}>Collections</h3>
          {mainCount > 0 || ownCounts.size === 0 ? (
            <div class={cx(styles.sideItem, styles.sideItemOn)}>
              <span>
                {plan.collection.name}
                {target ? null : <span class={styles.muted}> (new)</span>}
              </span>
              <span class={styles.count}>{mainCount}</span>
            </div>
          ) : null}
          {[...ownCounts.entries()].map(([id, n]) => (
            <div key={id} class={cx(styles.sideItem, styles.sideItemOn)} title="Imported scales are written back to their own collection">
              <span>{collectionName(id)}</span>
              <span class={styles.count}>{n}</span>
            </div>
          ))}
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
                      {r.variableId && changed.has(r.variableId) ? (
                        <Badge tone="large" title="Changed in Figma since the plugin wrote it">
                          Changed in Figma
                        </Badge>
                      ) : (
                        <Badge tone={STATUS[r.status].tone} title={statusTitle(r)}>
                          {STATUS[r.status].text}
                        </Badge>
                      )}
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

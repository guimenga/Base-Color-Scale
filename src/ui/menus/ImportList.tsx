import { Checkbox } from '@create-figma-plugin/ui'
import { h } from 'preact'

import type { FitResult, ScaleStep } from '../../engine/colorEngine'
import { fitNote, SKIP_TEXT, type ImportGroup } from '../../lib/import'
import { MiniRamp } from '../components/MiniRamp'
import styles from './importList.css'

interface ImportListProps {
  /** null while the file's variables haven't been read yet. */
  groups: ImportGroup[] | null
  fits: Record<string, { fit: FitResult; steps: ScaleStep[] }>
  checked: Record<string, boolean>
  onToggle: (key: string, value: boolean) => void
}

/** SPEC 14d A: color groups from this file's local collections, each imported as a Library scale. */
export function ImportList({ groups, fits, checked, onToggle }: ImportListProps) {
  if (groups === null) return <p class={styles.empty}>Reading this file's variables…</p>
  const listed = groups.filter((g) => !g.skip)
  const skipped = groups.filter((g) => g.skip)
  return (
    <div class={styles.body}>
      <p class={styles.intro}>Color groups in this file's local collections. Each becomes a scale fitted to its colors and linked to its variables. Nothing is written until you add to library.</p>
      {listed.length === 0 ? (
        <p class={styles.empty}>No color groups to import (3–20 colors that share a path, like color/blue/500).</p>
      ) : (
        <ul class={styles.list} aria-label="Color groups">
          {listed.map((g) => {
            const f = fits[g.key]
            return (
              <li key={g.key} class={styles.row}>
                <Checkbox value={checked[g.key] ?? false} onValueChange={(v: boolean) => onToggle(g.key, v)}>
                  {g.name}
                </Checkbox>
                <MiniRamp steps={f?.steps ?? []} />
                <span class={styles.note} title={g.group}>
                  {g.collectionName} · {g.steps.length} steps{f ? ` · ${fitNote(g, f.fit)}` : ''}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {skipped.length > 0 ? (
        <details class={styles.skipped}>
          <summary>Not listed ({skipped.length})</summary>
          <ul class={styles.skipList}>
            {skipped.map((g) => (
              <li key={g.key}>
                <span class={styles.skipName}>
                  {g.collectionName} · {g.group}
                </span>
                <span class={styles.note}>{g.skip ? SKIP_TEXT[g.skip] : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

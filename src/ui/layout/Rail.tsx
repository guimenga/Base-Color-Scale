import { IconPlus24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useMemo, useRef, useState } from 'preact/hooks'

import { generateScale } from '../../engine/colorEngine'
import type { ScaleConfig } from '../../types/state'
import { RailItem } from '../components/RailItem'
import { AddScales } from '../menus/AddScales'
import { ScaleMenu } from '../menus/ScaleMenu'
import { inArea } from '../../lib/areas'
import { importable } from '../../lib/import'
import { resolveSlots } from '../../lib/system'
import { activeScale, useStore } from '../store'
import { SystemIcon } from '../system/SystemPanel'
import { cx } from '../util'
import { useDrift } from '../variablesModel'
import styles from './Rail.css'

function ScaleRailItem({ scale, selected, changed, onMenu }: { scale: ScaleConfig; selected: boolean; changed: boolean; onMenu: (at: { x: number; y: number }) => void }) {
  const { dispatch } = useStore()
  const hexes = useMemo(() => generateScale(scale.params).steps.map((s) => s.hex), [scale.params])
  return (
    <RailItem
      hexes={hexes}
      label={scale.name}
      selected={selected}
      changed={changed}
      onClick={() => dispatch({ type: 'SET_VIEW', view: { kind: 'scale', scaleId: scale.id } })}
      onMenu={onMenu}
    />
  )
}

export function Rail() {
  const { state, dispatch } = useStore()
  const view = state.doc.activeView
  const playground = state.doc.ui.area === 'playground'
  const scales = inArea(state.doc, state.doc.ui.area)
  const drift = useDrift()
  const changed = new Set(drift.rows.map((r) => r.scaleId))
  const [menu, setMenu] = useState<{ scaleId: string; at: { x: number; y: number }; from: HTMLElement | null } | null>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const adding = state.local.addScales
  // Suggestions (R4) are for Library; Playground's + is always the new-scale form.
  const template = playground ? null : (activeScale(state.doc) ?? scales[0] ?? null)
  // An empty Library can still import the file's color groups: then + opens the popover on its import list.
  const canImport = !playground && template === null && importable(state.local.variables, state.doc).count > 0
  const popover = template !== null || canImport
  const setAdding = (open: boolean): void => dispatch({ type: 'LOCAL', patch: { addScales: open ? { only: null } : null } })
  const addLabel = template ? 'Add scales' : canImport ? 'Import from variables' : playground ? 'New Playground scale' : 'New scale'

  const onAdd = (): void => {
    // With no scale and nothing to import, + is the R1 new-scale form; otherwise it opens Add scales (R4).
    if (!popover) {
      dispatch({ type: 'NEW_SCALE' })
      return
    }
    setAdding(adding === null)
  }

  return (
    <nav class={styles.rail} aria-label={playground ? 'Playground scales' : 'Library scales'}>
      <ul class={styles.list}>
        {scales.map((s) => (
          <li key={s.id}>
            <ScaleRailItem
              scale={s}
              selected={view.kind === 'scale' && view.scaleId === s.id}
              changed={changed.has(s.id)}
              onMenu={(at) => setMenu({ scaleId: s.id, at, from: document.activeElement as HTMLElement | null })}
            />
          </li>
        ))}
        <li>
          <button
            ref={addRef}
            type="button"
            class={cx(styles.add, (view.kind === 'new' || adding !== null) && styles.addSelected)}
            aria-label={addLabel}
            title={addLabel}
            aria-haspopup={popover ? 'dialog' : undefined}
            aria-expanded={popover ? adding !== null : undefined}
            onClick={onAdd}
          >
            <IconPlus24 />
          </button>
        </li>
      </ul>
      {playground ? null : (
      <button
        type="button"
        class={cx(styles.system, view.kind === 'system' && styles.systemSelected)}
        disabled={scales.length === 0}
        aria-current={view.kind === 'system' ? 'page' : undefined}
        title={scales.length === 0 ? 'Create a scale first' : 'Color system: semantic roles in Light and Dark'}
        onClick={() => {
          dispatch({ type: 'SET_VIEW', view: { kind: 'system' } })
          dispatch({ type: 'SET_TAB', tab: 'ui' })
        }}
      >
        <SystemIcon />
        <span>System</span>
      </button>
      )}
      {menu ? (
        <ScaleMenu
          scaleId={menu.scaleId}
          at={menu.at}
          onClose={(restore) => {
            if (restore) menu.from?.focus()
            setMenu(null)
          }}
        />
      ) : null}
      {adding !== null && !playground ? (
        <AddScales
          template={template ? (resolveSlots(state.doc).brand ?? template) : null}
          top={addRef.current?.getBoundingClientRect().top ?? 64}
          only={adding.only}
          initialTab={adding.tab}
          onClose={() => {
            setAdding(false)
            addRef.current?.focus()
          }}
        />
      ) : null}
    </nav>
  )
}

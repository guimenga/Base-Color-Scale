import { Button, Dropdown, type DropdownOption } from '@create-figma-plugin/ui'
import { h } from 'preact'

import { formatRatio, type ColorRef, type ResolvedRole } from '../../engine/colorEngine'
import { autoPickNote, autoPickRole, customRole, editRole, removeCustomRole, resetRole, scaleKey, type SystemModel } from '../../lib/system'
import { useStore } from '../store'
import { ModeBadge, Sparkle } from './RoleBits'
import styles from './system.css'

const refValue = (ref: ColorRef): string => (ref === 'white' || ref === 'black' ? ref : `${ref.scale}|${ref.step}`)

function parseValue(v: string, model: SystemModel): ColorRef | null {
  if (v === 'white' || v === 'black') return v
  const [key, step] = v.split('|')
  return key in model.steps ? { scale: key, step: Number(step), exact: true } : null
}

/** Options: white, black, then every step of every scale, grouped by scale. */
function options(model: SystemModel): DropdownOption[] {
  const out: DropdownOption[] = [
    { value: 'white', text: 'white' },
    { value: 'black', text: 'black' },
  ]
  for (const [key, steps] of Object.entries(model.steps)) {
    if (!key.startsWith('scale:')) continue
    const config = model.scaleFor(key)
    if (!config) continue
    out.push('-', { header: config.name })
    for (const [i, st] of steps.entries()) out.push({ value: `${key}|${i}`, text: `${config.name}/${st.name}` })
  }
  return out
}

/** Slot refs ("success|6") are shown as the scale they point to, so the dropdown value matches. */
function normalize(ref: ColorRef, model: SystemModel): ColorRef {
  if (ref === 'white' || ref === 'black' || ref.scale.startsWith('scale:')) return ref
  const c = model.scaleFor(ref.scale)
  return c ? { scale: scaleKey(c.id), step: ref.step, exact: true } : ref
}

/** R8: the two modes of one role, with Surface/Ink pickers, the auto-pick note, Auto-pick and Reset. */
export function PairEditor({ role, model }: { role: ResolvedRole; model: SystemModel }) {
  const { state, dispatch } = useStore()
  const edited = state.doc.system?.editedRoles.includes(role.spec.name) ?? false
  const custom = customRole(state.doc.system, role.spec.name)
  const isLine = role.spec.kind === 'line'
  const target = isLine ? '3:1' : `AA (${role.spec.minRatio}:1)`

  const mode = (m: 'light' | 'dark') => {
    const r = role[m]
    const note = autoPickNote(role, m, formatRatio)
    const fails = !r.passes && role.spec.minRatio > 0
    const field = (part: 'surface' | 'ink', label: string) => {
      const ref = normalize(r[part].ref, model)
      const id = `pe-${role.spec.name}-${m}-${part}`
      return (
        <div class={styles.editorField}>
          <span class={styles.editorLabel} id={`${id}-label`}>
            {label}
          </span>
          <Dropdown
            aria-labelledby={`${id}-label`}
            options={options(model)}
            value={refValue(ref)}
            onValueChange={(v: string) => {
              const next = parseValue(v, model)
              if (next) dispatch({ type: 'UPDATE_DOC', update: (doc) => editRole(doc, role, m, part, next) })
            }}
          />
        </div>
      )
    }
    return (
      <div class={styles.editorMode} role="group" aria-label={`${m === 'light' ? 'Light' : 'Dark'} mode`}>
        <div class={styles.editorHead}>
          <span class={styles.editorTitle}>{m === 'light' ? 'Light' : 'Dark'}</span>
          <span class={styles.editorRatio}>{formatRatio(r.ratio)}</span>
          <ModeBadge role={role} mode={r} />
        </div>
        <div class={styles.editorFields}>
          {field('surface', isLine ? 'Background' : 'Surface')}
          {field('ink', isLine ? 'Line' : 'Ink')}
        </div>
        {note ? (
          <p class={styles.note}>
            <Sparkle />
            <span>Auto-pick: {note}</span>
          </p>
        ) : null}
        {fails ? (
          <p class={styles.warn} role="alert">
            {edited ? `Fails ${target}. Edited by hand, so it is not fixed automatically. Pick other steps or use Auto-pick.` : `Fails ${target}: no step in this direction passes.`}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div class={styles.editor} id={`editor-${role.spec.name}`}>
      {mode('light')}
      {mode('dark')}
      <div class={styles.editorButtons}>
        <span class={styles.editorButton} title={edited ? 'Fix failing pairs from the steps picked here' : 'Already auto-picked'}>
          <Button secondary fullWidth disabled={!edited} onClick={() => dispatch({ type: 'UPDATE_DOC', update: (doc) => autoPickRole(doc, role) })}>
            Auto-pick
          </Button>
        </span>
        <span class={styles.editorButton} title={custom ? 'Back to the starting steps' : 'Back to the default steps'}>
          <Button secondary fullWidth onClick={() => dispatch({ type: 'UPDATE_DOC', update: (doc) => resetRole(doc, role.spec.name) })}>
            Reset
          </Button>
        </span>
        {custom ? (
          <span class={styles.editorButton} title="Remove from the system. Its variables stay in the file.">
            <Button
              secondary
              fullWidth
              onClick={() => {
                dispatch({ type: 'UPDATE_DOC', update: (doc) => removeCustomRole(doc, role.spec.name) })
                dispatch({ type: 'LOCAL', patch: { selectedRole: null } })
              }}
            >
              Remove role
            </Button>
          </span>
        ) : null}
      </div>
    </div>
  )
}

import { Button, Dropdown, SegmentedControl, Textbox } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

import { formatRatio, resolveRole, type ResolvedRole } from '../../engine/colorEngine'
import { libraryScales } from '../../lib/areas'
import { addCustomRole, ALL_SLOTS, customRoleSpec, roleNameMessage, scaleKey, semanticVars, validateRoleName, type SystemModel } from '../../lib/system'
import type { CustomRoleKind } from '../../types/state'
import { useStore } from '../store'
import { ModeBadge, RoleChip, Sparkle } from './RoleBits'
import styles from './system.css'

const KIND_OPTIONS = [
  { value: 'pair', children: 'Pair' },
  { value: 'single', children: 'Single color' },
]
const USE_OPTIONS = [
  { value: 'text', children: 'Text · 4.5:1' },
  { value: 'line', children: 'Line · 3:1' },
]

/** v0.3: "+ Add role" in the Custom group (SPEC 14c). Fine-tuning happens in the pair editor afterwards. */
export function AddRoleForm({ model, onDone }: { model: SystemModel; onDone: (added: string | null) => void }) {
  const { state, dispatch } = useStore()
  const scales = libraryScales(state.doc)
  // Start from a scale no slot uses yet (e.g. an accent), else the first one.
  const slotIds = new Set(ALL_SLOTS.map((s) => model.slots[s]?.id))
  const [name, setName] = useState('')
  const [single, setSingle] = useState(false)
  const [use, setUse] = useState<'text' | 'line'>('text')
  const [scaleId, setScaleId] = useState(() => (scales.find((s) => !slotIds.has(s.id)) ?? scales[0])?.id ?? '')
  const [touched, setTouched] = useState(false)
  const nameRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    nameRef.current?.querySelector('input')?.focus()
  }, [])

  const kind: CustomRoleKind = single ? use : 'pair'
  const error = validateRoleName(name, kind, state.doc.system)
  const preview = useMemo((): ResolvedRole | null => {
    if (!scaleId || !(scaleKey(scaleId) in model.steps)) return null
    const labels: Record<string, string> = {}
    for (const s of scales) labels[scaleKey(s.id)] = s.name
    const neutral = model.slots.neutral
    if (neutral) labels.neutral = neutral.name
    return resolveRole(customRoleSpec({ name: name || 'role', kind, scaleId }), model.steps, labels)
  }, [scaleId, kind, model, name])
  const varNames = semanticVars(customRoleSpec({ name: name || '{name}', kind, scaleId }), kind === 'text').map((v) => v.name)

  const add = (): void => {
    setTouched(true)
    if (error || !scaleId) return
    dispatch({ type: 'UPDATE_DOC', update: (doc) => addCustomRole(doc, { name, kind, scaleId }) })
    onDone(name)
  }

  return (
    <div
      class={styles.editor}
      role="group"
      aria-labelledby="add-role-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onDone(null)
        }
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') add()
      }}
    >
      <div class={styles.formHead}>
        <span id="add-role-title" class={styles.editorTitle}>
          New role
        </span>
        <span class={styles.formVars}>{varNames.join(' · ')}</span>
      </div>
      <div class={styles.editorFields}>
        <div class={styles.editorField} ref={nameRef}>
          <label class={styles.editorLabel} for="role-name">
            Name
          </label>
          <Textbox
            id="role-name"
            value={name}
            placeholder="accent"
            spellCheck={false}
            onValueInput={(v: string) => setName(v.trim().toLowerCase())}
            onBlur={() => setTouched(true)}
            aria-invalid={touched && error !== null}
            aria-describedby={touched && error ? 'role-name-error' : undefined}
          />
        </div>
        <div class={styles.editorField}>
          <span class={styles.editorLabel} id="role-scale">
            Scale
          </span>
          <Dropdown aria-labelledby="role-scale" options={scales.map((s) => ({ value: s.id, text: s.name }))} value={scaleId || null} onValueChange={setScaleId} />
        </div>
      </div>
      {touched && error ? (
        <p id="role-name-error" class={styles.warn} role="alert">
          {roleNameMessage(error)}
        </p>
      ) : null}
      <div class={styles.formRow}>
        <span class={styles.editorLabel} id="role-kind">
          Kind
        </span>
        <div role="group" aria-labelledby="role-kind">
          <SegmentedControl options={KIND_OPTIONS} value={single ? 'single' : 'pair'} onValueChange={(v: string) => setSingle(v === 'single')} />
        </div>
      </div>
      {single ? (
        <div class={styles.formRow}>
          <span class={styles.editorLabel} id="role-use">
            Used as
          </span>
          <div role="group" aria-labelledby="role-use">
            <SegmentedControl options={USE_OPTIONS} value={use} onValueChange={(v: string) => setUse(v === 'line' ? 'line' : 'text')} />
          </div>
        </div>
      ) : null}
      {preview
        ? (['light', 'dark'] as const).map((m) => {
            const r = preview[m]
            const shown = kind === 'pair' ? `${r.surface.label} · ${r.ink.label}` : r.ink.label
            return (
              <div key={m} class={styles.formRow}>
                <span class={styles.editorTitle}>{m === 'light' ? 'Light' : 'Dark'}</span>
                <span class={styles.formSteps}>{shown}</span>
                <RoleChip role={preview} mode={r} />
                <span class={styles.editorRatio}>{formatRatio(r.ratio)}</span>
                <ModeBadge role={preview} mode={r} />
              </div>
            )
          })
        : null}
      <p class={styles.note}>
        <Sparkle />
        <span>Auto-picked on the background of each mode. After adding, open the role to pick other steps.</span>
      </p>
      <div class={styles.editorButtons}>
        <Button disabled={touched && error !== null} onClick={add}>
          Add role
        </Button>
        <Button secondary onClick={() => onDone(null)}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

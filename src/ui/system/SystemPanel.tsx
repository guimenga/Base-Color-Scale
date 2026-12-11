import { Button, Dropdown, IconButton, IconChevronDown16, IconChevronRight16, IconMore24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import type { ResolvedRole, RoleSpec } from '../../engine/colorEngine'
import { libraryScales } from '../../lib/areas'
import { ALL_SLOTS, NO_SCALE, OPTIONAL_SLOTS, removeCustomRole, resetAllRoles, setSlot, SLOT_LABELS } from '../../lib/system'
import { formatRatio1 } from '../../lib/format'
import { Menu } from '../components/Menu'
import { Section } from '../components/Section'
import { useStore } from '../store'
import { useSystem, type SystemView } from '../systemModel'
import { cx } from '../util'
import { AddRoleForm } from './AddRoleForm'
import { PairEditor } from './PairEditor'
import { levelText, ModeBadge, RatioText, RoleChip, Sparkle } from './RoleBits'
import styles from './system.css'

const GROUPS: { id: RoleSpec['group']; label: string }[] = [
  { id: 'surfaces', label: 'Surfaces + text' },
  { id: 'brand', label: 'Brand' },
  { id: 'status', label: 'Status' },
  { id: 'lines', label: 'Lines · 3:1 for controls' },
  { id: 'custom', label: 'Custom' },
]

export function SystemIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2 14 5 8 8 2 5Z M2 8l6 3 6-3 M2 11l6 3 6-3" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round" />
    </svg>
  )
}

function SystemHeader() {
  const { dispatch } = useStore()
  const sys = useSystem()
  // Roles in use: info counts only with an info scale; skipped custom roles don't count.
  const count = sys.missing.length === 0 ? sys.roles.length : 12
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <header class={styles.header}>
      <span class={styles.headerIcon}>
        <SystemIcon />
      </span>
      <div class={styles.headerText}>
        <h1 class={styles.headerTitle}>Semantic system</h1>
        <p class={styles.headerSub}>{count} roles · Light + Dark · aliases primitives</p>
      </div>
      <span ref={ref} class={styles.headerMore}>
        <IconButton
          aria-label="System actions"
          title="Reset all roles"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={() => {
            const r = ref.current?.getBoundingClientRect()
            setMenu(menu ? null : { x: r ? r.right - 160 : 0, y: r ? r.bottom + 4 : 0 })
          }}
        >
          <IconMore24 />
        </IconButton>
      </span>
      {menu ? (
        <Menu
          label="System actions"
          at={menu}
          items={[
            {
              label: 'Reset all roles',
              onSelect: () => {
                dispatch({ type: 'UPDATE_DOC', update: resetAllRoles })
                dispatch({ type: 'LOCAL', patch: { selectedRole: null } })
              },
            },
          ]}
          onClose={(restore) => {
            setMenu(null)
            if (restore) ref.current?.querySelector('button')?.focus()
          }}
        />
      ) : null}
    </header>
  )
}

/** Which scale plays brand, neutral, success, warning and critical. */
function SlotsSection({ sys, open, onToggle }: { sys: SystemView; open: boolean; onToggle: () => void }) {
  const { state, dispatch } = useStore()
  const options = libraryScales(state.doc).map((s) => ({ value: s.id, text: s.name }))
  const summary = sys.missing.length > 0 ? `${sys.missing.length} missing` : ALL_SLOTS.map((s) => sys.slots[s]?.name).filter(Boolean).join(' · ')
  return (
    <Section id="slots" title="Scales" summary={summary} open={open} onToggle={onToggle}>
      <div class={styles.slots}>
        {ALL_SLOTS.map((slot) => (
          <div key={slot} class={styles.slot}>
            <span class={styles.slotLabel} id={`slot-${slot}`}>
              {SLOT_LABELS[slot]}
            </span>
            <Dropdown
              aria-labelledby={`slot-${slot}`}
              options={OPTIONAL_SLOTS.includes(slot) ? [{ value: NO_SCALE, text: 'None' }, '-', ...options] : options}
              value={sys.slots[slot]?.id ?? (OPTIONAL_SLOTS.includes(slot) && state.doc.system?.slots?.[slot] === NO_SCALE ? NO_SCALE : null)}
              placeholder={OPTIONAL_SLOTS.includes(slot) ? 'None (optional)' : 'Missing'}
              onValueChange={(v: string) => dispatch({ type: 'UPDATE_DOC', update: (doc) => setSlot(doc, slot, v) })}
            />
          </div>
        ))}
      </div>
    </Section>
  )
}

function MissingNotice({ sys }: { sys: SystemView }) {
  const { dispatch } = useStore()
  const names = sys.missing.map((s) => SLOT_LABELS[s].toLowerCase())
  return (
    <div class={styles.empty}>
      <p class={styles.emptyTitle}>The roles need {names.length === 1 ? 'one more scale' : `${names.length} more scales`}</p>
      <p class={styles.emptyText}>Missing: {names.join(', ')}. Add them, or pick existing scales under Scales above.</p>
      <Button onClick={() => dispatch({ type: 'LOCAL', patch: { addScales: { only: sys.missing.filter((s) => s !== 'brand') } } })} disabled={sys.missing.includes('brand')}>
        Add missing scales
      </Button>
    </div>
  )
}

function RoleRow({ role, selected, onSelect }: { role: ResolvedRole; selected: boolean; onSelect: () => void }) {
  const adjusted = role.light.adjusted !== null || role.dark.adjusted !== null
  const label = `${role.spec.name}: light ${formatRatio1(role.light.ratio)} ${levelText(role, role.light)}, dark ${formatRatio1(role.dark.ratio)} ${levelText(role, role.dark)}${adjusted ? ', adjusted by auto-pick' : ''}`
  return (
    <button
      type="button"
      class={cx(styles.row, selected && styles.rowSelected)}
      aria-expanded={selected}
      aria-controls={selected ? `editor-${role.spec.name}` : undefined}
      aria-label={label}
      onClick={onSelect}
    >
      <span class={styles.roleName}>
        <span class={styles.roleText}>{role.spec.name}</span>
        {adjusted ? <Sparkle title="Auto-pick changed a step" /> : null}
      </span>
      {[role.light, role.dark].map((m, i) => (
        <span key={i} class={styles.modeCell}>
          <RoleChip role={role} mode={m} />
          <RatioText role={role} mode={m} />
          <ModeBadge role={role} mode={m} />
        </span>
      ))}
    </button>
  )
}

function RolesList({ sys }: { sys: SystemView }) {
  const { state, dispatch } = useStore()
  const selected = state.local.selectedRole
  const selectedGroup = sys.roles.find((r) => r.spec.name === selected)?.spec.group ?? null
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const adding = state.local.addingRole
  const addRef = useRef<HTMLDivElement>(null)
  const doneAdding = (added: string | null): void => {
    dispatch({ type: 'LOCAL', patch: { addingRole: false, ...(added ? { selectedRole: added } : {}) } })
    if (!added) window.setTimeout(() => addRef.current?.querySelector('button')?.focus(), 0)
  }
  return (
    <div class={styles.roles}>
      <div class={styles.columns} aria-hidden="true">
        <span>Role</span>
        <span>Light</span>
        <span>Dark</span>
      </div>
      {GROUPS.map((g) => {
        const roles = sys.roles.filter((r) => r.spec.group === g.id)
        const isCustom = g.id === 'custom'
        // With a role open (or the Add role form), the other groups fold away (R8).
        const focusGroup = adding ? 'custom' : selectedGroup
        const open = focusGroup ? focusGroup === g.id : !closed[g.id]
        const count = roles.length + (isCustom ? sys.skipped.length : 0)
        return (
          <section key={g.id} class={styles.group} aria-labelledby={`group-${g.id}`}>
            <h2 class={styles.groupHeading}>
              <button
                type="button"
                id={`group-${g.id}`}
                class={styles.groupButton}
                aria-expanded={open}
                onClick={() => {
                  if (focusGroup && focusGroup !== g.id) dispatch({ type: 'LOCAL', patch: { selectedRole: null, addingRole: false } })
                  else setClosed({ ...closed, [g.id]: open })
                }}
              >
                <span class={styles.groupChevron} aria-hidden="true">
                  {open ? <IconChevronDown16 /> : <IconChevronRight16 />}
                </span>
                <span class={styles.groupLabel}>{g.label}</span>
                {open ? null : <span class={styles.groupCount}>{count === 1 ? '1 role' : `${count} roles`}</span>}
              </button>
            </h2>
            {open ? (
              <ul class={styles.roleList}>
                {roles.map((r) => (
                  <li key={r.spec.name}>
                    <RoleRow
                      role={r}
                      selected={selected === r.spec.name}
                      onSelect={() => {
                        const next = selected === r.spec.name ? null : r.spec.name
                        dispatch({ type: 'LOCAL', patch: { selectedRole: next } })
                        if (next) dispatch({ type: 'SET_TAB', tab: 'ui' })
                      }}
                    />
                    {selected === r.spec.name ? <PairEditor role={r} model={sys} /> : null}
                  </li>
                ))}
                {isCustom
                  ? sys.skipped.map((name) => (
                      <li key={name} class={styles.skipped}>
                        <span>
                          <strong>{name}</strong> · its scale was deleted or moved to Playground
                        </span>
                        <Button secondary onClick={() => dispatch({ type: 'UPDATE_DOC', update: (doc) => removeCustomRole(doc, name) })}>
                          Remove
                        </Button>
                      </li>
                    ))
                  : null}
              </ul>
            ) : null}
            {open && isCustom ? (
              adding ? (
                <AddRoleForm model={sys} onDone={doneAdding} />
              ) : (
                <div ref={addRef} class={styles.addRole}>
                  <Button secondary onClick={() => dispatch({ type: 'LOCAL', patch: { addingRole: true, selectedRole: null } })}>
                    + Add role
                  </Button>
                </div>
              )
            ) : null}
          </section>
        )
      })}
    </div>
  )
}

/** R7/R8: the system view of the panel (header, scales, roles); the footer is shared. */
export function SystemBody() {
  const sys = useSystem()
  const [slotsOpen, setSlotsOpen] = useState(sys.missing.length > 0)
  // The Scales block folds away once every slot is filled.
  const complete = sys.missing.length === 0
  useEffect(() => {
    if (complete) setSlotsOpen(false)
  }, [complete])
  return (
    <div class={styles.body}>
      <SlotsSection sys={sys} open={slotsOpen || sys.missing.length > 0} onToggle={() => setSlotsOpen(!slotsOpen)} />
      {sys.missing.length > 0 ? <MissingNotice sys={sys} /> : <RolesList sys={sys} />}
    </div>
  )
}

export { SystemHeader }

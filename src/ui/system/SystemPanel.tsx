import { Button, Dropdown, IconButton, IconChevronDown16, IconChevronRight16, IconMore24 } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import type { ResolvedRole, RoleSpec } from '../../engine/colorEngine'
import { resetAllRoles, setSlot, SLOT_LABELS, SLOTS } from '../../lib/system'
import { Menu } from '../components/Menu'
import { Section } from '../components/Section'
import { useStore } from '../store'
import { useSystem, type SystemView } from '../systemModel'
import { cx } from '../util'
import { PairEditor } from './PairEditor'
import { levelText, ModeBadge, RatioText, RoleChip, Sparkle } from './RoleBits'
import styles from './system.css'

const GROUPS: { id: RoleSpec['group']; label: string }[] = [
  { id: 'surfaces', label: 'Surfaces + text' },
  { id: 'brand', label: 'Brand' },
  { id: 'status', label: 'Status' },
  { id: 'lines', label: 'Lines · 3:1 for controls' },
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
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  return (
    <header class={styles.header}>
      <span class={styles.headerIcon}>
        <SystemIcon />
      </span>
      <div class={styles.headerText}>
        <h1 class={styles.headerTitle}>Semantic system</h1>
        <p class={styles.headerSub}>12 roles · Light + Dark · aliases primitives</p>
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
  const options = state.doc.scales.map((s) => ({ value: s.id, text: s.name }))
  const summary = sys.missing.length > 0 ? `${sys.missing.length} missing` : SLOTS.map((s) => sys.slots[s]?.name).join(' · ')
  return (
    <Section id="slots" title="Scales" summary={summary} open={open} onToggle={onToggle}>
      <div class={styles.slots}>
        {SLOTS.map((slot) => (
          <div key={slot} class={styles.slot}>
            <span class={styles.slotLabel} id={`slot-${slot}`}>
              {SLOT_LABELS[slot]}
            </span>
            <Dropdown
              aria-labelledby={`slot-${slot}`}
              options={options}
              value={sys.slots[slot]?.id ?? null}
              placeholder="Missing"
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
  const label = `${role.spec.name}: light ${role.light.ratio.toFixed(1)} ${levelText(role, role.light)}, dark ${role.dark.ratio.toFixed(1)} ${levelText(role, role.dark)}${adjusted ? ', adjusted by auto-pick' : ''}`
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
  return (
    <div class={styles.roles}>
      <div class={styles.columns} aria-hidden="true">
        <span>Role</span>
        <span>Light</span>
        <span>Dark</span>
      </div>
      {GROUPS.map((g) => {
        const roles = sys.roles.filter((r) => r.spec.group === g.id)
        // With a role open, the other groups fold away (R8).
        const open = selectedGroup ? selectedGroup === g.id : !closed[g.id]
        return (
          <section key={g.id} class={styles.group} aria-labelledby={`group-${g.id}`}>
            <h2 class={styles.groupHeading}>
              <button
                type="button"
                id={`group-${g.id}`}
                class={styles.groupButton}
                aria-expanded={open}
                onClick={() => {
                  if (selectedGroup && selectedGroup !== g.id) dispatch({ type: 'LOCAL', patch: { selectedRole: null } })
                  else setClosed({ ...closed, [g.id]: open })
                }}
              >
                <span class={styles.groupChevron} aria-hidden="true">
                  {open ? <IconChevronDown16 /> : <IconChevronRight16 />}
                </span>
                <span class={styles.groupLabel}>{g.label}</span>
                {open ? null : <span class={styles.groupCount}>{roles.length} roles</span>}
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
              </ul>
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

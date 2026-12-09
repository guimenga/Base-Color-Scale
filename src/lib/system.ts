/** Color system (SPEC §13, R7/R8): slots, roles with hand edits, and the semantic variables they become. */
import {
  DEFAULT_ROLES,
  resolveRoles,
  type ColorRef,
  type ModeRule,
  type ResolvedColor,
  type ResolvedRole,
  type RoleSpec,
  type ScaleResult,
  type ScaleStep,
} from '../engine/colorEngine'
import type { PluginState, ScaleConfig, Slot, SystemConfig } from '../types/state'

export const SLOTS: Slot[] = ['brand', 'neutral', 'success', 'warning', 'critical']

export const SLOT_LABELS: Record<Slot, string> = {
  brand: 'Brand',
  neutral: 'Neutral',
  success: 'Success',
  warning: 'Warning',
  critical: 'Critical',
}

/** Names that fill a slot when nothing was picked, in order of preference. */
const SLOT_NAMES: Record<Slot, string[]> = {
  brand: ['brand', 'primary'],
  neutral: ['neutral', 'gray', 'grey'],
  success: ['success', 'positive'],
  warning: ['warning', 'caution'],
  critical: ['critical', 'destructive', 'danger', 'error'],
}

export function defaultSystem(): SystemConfig {
  return { roles: cloneRoles(DEFAULT_ROLES), editedRoles: [] }
}

function cloneRoles(roles: RoleSpec[]): RoleSpec[] {
  return JSON.parse(JSON.stringify(roles)) as RoleSpec[]
}

/**
 * Which scale fills each slot: the one picked by hand if it still exists, else
 * the first scale with a matching name. Brand falls back to the first scale
 * that no other slot uses.
 */
export function resolveSlots(doc: PluginState): Record<Slot, ScaleConfig | null> {
  const picked = doc.system?.slots ?? {}
  const out = {} as Record<Slot, ScaleConfig | null>
  for (const slot of SLOTS) {
    const id = picked[slot]
    const byId = id ? doc.scales.find((s) => s.id === id) : undefined
    out[slot] = byId ?? SLOT_NAMES[slot].map((n) => doc.scales.find((s) => s.name === n)).find((s) => s !== undefined) ?? null
  }
  if (!out.brand) {
    const used = new Set(SLOTS.map((s) => out[s]?.id).filter(Boolean))
    out.brand = doc.scales.find((s) => !used.has(s.id)) ?? null
  }
  return out
}

export function missingSlots(slots: Record<Slot, ScaleConfig | null>): Slot[] {
  return SLOTS.filter((s) => slots[s] === null)
}

/** The roles to resolve: stored roles, with auto-pick turned off for hand-edited ones. */
export function effectiveRoles(system: SystemConfig | null): RoleSpec[] {
  const sys = system ?? defaultSystem()
  return sys.roles.map((r) => {
    if (!sys.editedRoles.includes(r.name)) return r
    const strip = ({ surface, ink }: ModeRule): ModeRule => ({ surface, ink })
    return { ...r, light: strip(r.light), dark: strip(r.dark) }
  })
}

/** Key for any scale in role refs, besides the slot names: "scale:{id}" (a step picked by hand). */
export const scaleKey = (id: string): string => `scale:${id}`

export interface SystemModel {
  slots: Record<Slot, ScaleConfig | null>
  missing: Slot[]
  /** Generated steps by slot name and by scaleKey(id). */
  steps: Record<string, ScaleStep[]>
  /** The scale behind a ref key (slot or scaleKey). */
  scaleFor: (key: string) => ScaleConfig | null
  roles: ResolvedRole[]
}

export function systemModel(doc: PluginState, generate: (c: ScaleConfig) => ScaleResult): SystemModel {
  const slots = resolveSlots(doc)
  const missing = missingSlots(slots)
  const steps: Record<string, ScaleStep[]> = {}
  const labels: Record<string, string> = {}
  const byKey = new Map<string, ScaleConfig>()
  for (const c of doc.scales) {
    steps[scaleKey(c.id)] = generate(c).steps
    labels[scaleKey(c.id)] = c.name
    byKey.set(scaleKey(c.id), c)
  }
  for (const slot of SLOTS) {
    const c = slots[slot]
    if (!c) continue
    steps[slot] = steps[scaleKey(c.id)]
    labels[slot] = c.name
    byKey.set(slot, c)
  }
  // A hand-picked step on a scale that was deleted falls back to the default role.
  const known = (ref: ColorRef): boolean => ref === 'white' || ref === 'black' || ref.scale in steps
  const roles =
    missing.length === 0
      ? resolveRoles(
          steps,
          effectiveRoles(doc.system).map((r) => {
            const ok = [r.light.surface, r.light.ink, r.dark.surface, r.dark.ink].every(known)
            return ok ? r : (DEFAULT_ROLES.find((d) => d.name === r.name) ?? r)
          }),
          labels,
        )
      : []
  return { slots, missing, steps, scaleFor: (key) => byKey.get(key) ?? null, roles }
}

// --- Role edits (R8) -------------------------------------------------------------------

function withSystem(doc: PluginState, update: (s: SystemConfig) => SystemConfig): PluginState {
  return { ...doc, system: update(doc.system ?? defaultSystem()) }
}

function frozen(mode: { surface: ResolvedColor; ink: ResolvedColor }): ModeRule {
  return { surface: mode.surface.ref, ink: mode.ink.ref }
}

/**
 * A hand edit: both modes keep what they show now (as exact steps), the chosen
 * part takes the new color, and the role is no longer auto-adjusted.
 */
export function editRole(doc: PluginState, resolved: ResolvedRole, mode: 'light' | 'dark', part: 'surface' | 'ink', ref: ColorRef): PluginState {
  const name = resolved.spec.name
  return withSystem(doc, (sys) => ({
    ...sys,
    roles: sys.roles.map((r) => {
      if (r.name !== name) return r
      const next: RoleSpec = { ...r, light: frozen(resolved.light), dark: frozen(resolved.dark) }
      next[mode] = { ...next[mode], [part]: ref }
      return next
    }),
    editedRoles: sys.editedRoles.includes(name) ? sys.editedRoles : [...sys.editedRoles, name],
  }))
}

/** Auto-pick from the colors shown now, with the role's default direction. */
export function autoPickRole(doc: PluginState, resolved: ResolvedRole): PluginState {
  const name = resolved.spec.name
  const def = DEFAULT_ROLES.find((r) => r.name === name)
  return withSystem(doc, (sys) => ({
    ...sys,
    roles: sys.roles.map((r) => {
      if (r.name !== name) return r
      const mode = (m: 'light' | 'dark'): ModeRule => {
        const adjust = def?.[m].adjust
        return adjust ? { ...frozen(resolved[m]), adjust } : frozen(resolved[m])
      }
      return { ...r, light: mode('light'), dark: mode('dark') }
    }),
    editedRoles: sys.editedRoles.filter((n) => n !== name),
  }))
}

/** Back to the default steps and auto-pick. */
export function resetRole(doc: PluginState, name: string): PluginState {
  const def = DEFAULT_ROLES.find((r) => r.name === name)
  if (!def) return doc
  return withSystem(doc, (sys) => ({
    ...sys,
    roles: sys.roles.map((r) => (r.name === name ? cloneRoles([def])[0] : r)),
    editedRoles: sys.editedRoles.filter((n) => n !== name),
  }))
}

/** "Reset all": default roles; slots and written variable ids are kept. */
export function resetAllRoles(doc: PluginState): PluginState {
  return withSystem(doc, (sys) => ({ ...sys, roles: cloneRoles(DEFAULT_ROLES), editedRoles: [] }))
}

export function setSlot(doc: PluginState, slot: Slot, scaleId: string): PluginState {
  return withSystem(doc, (sys) => ({ ...sys, slots: { ...sys.slots, [slot]: scaleId } }))
}

/** Stored roles are kept by name; unknown ones are dropped and missing ones restored (e.g. destructive → critical). */
export function migrateSystem(raw: unknown): SystemConfig | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Partial<SystemConfig>
  if (!Array.isArray(r.roles) || !Array.isArray(r.editedRoles)) return null
  const stored = new Map(r.roles.filter((x): x is RoleSpec => typeof x === 'object' && x !== null && typeof x.name === 'string').map((x) => [x.name, x]))
  const roles = DEFAULT_ROLES.map((d) => stored.get(d.name) ?? cloneRoles([d])[0])
  const editedRoles = r.editedRoles.filter((n): n is string => typeof n === 'string' && stored.has(n) && DEFAULT_ROLES.some((d) => d.name === n))
  const out: SystemConfig = { roles: cloneRoles(roles), editedRoles }
  if (typeof r.slots === 'object' && r.slots !== null) {
    const slots: Partial<Record<Slot, string>> = {}
    for (const s of SLOTS) {
      const v = (r.slots as Record<string, unknown>)[s]
      if (typeof v === 'string') slots[s] = v
    }
    out.slots = slots
  }
  if (typeof r.variableIds === 'object' && r.variableIds !== null) {
    out.variableIds = Object.fromEntries(Object.entries(r.variableIds).filter((e): e is [string, string] => typeof e[1] === 'string'))
  }
  if (typeof r.baseIds === 'object' && r.baseIds !== null) {
    const b = r.baseIds as Record<string, unknown>
    out.baseIds = {}
    if (typeof b.white === 'string') out.baseIds.white = b.white
    if (typeof b.black === 'string') out.baseIds.black = b.black
  }
  return out
}

// --- Semantic variables (SPEC §13) ------------------------------------------------------

export type SemanticScope = 'FRAME_FILL' | 'SHAPE_FILL' | 'TEXT_FILL' | 'STROKE_COLOR' | 'EFFECT_COLOR'

export interface SemanticVar {
  /** "color/background" */
  name: string
  role: string
  part: 'surface' | 'ink'
  scopes: SemanticScope[]
}

/** The variables one role creates. */
export function semanticVars(spec: RoleSpec): SemanticVar[] {
  const n = spec.name
  if (spec.kind === 'line') {
    const scopes: SemanticScope[] = n === 'ring' ? ['STROKE_COLOR', 'EFFECT_COLOR'] : ['STROKE_COLOR']
    return [{ name: `color/${n}`, role: n, part: 'ink', scopes }]
  }
  const ink: SemanticVar = { name: n === 'background' ? 'color/foreground' : `color/${n}-foreground`, role: n, part: 'ink', scopes: ['TEXT_FILL', 'SHAPE_FILL'] }
  if (n === 'link') return [{ ...ink, name: 'color/link' }]
  return [{ name: `color/${n}`, role: n, part: 'surface', scopes: ['FRAME_FILL', 'SHAPE_FILL'] }, ink]
}

/** "Showing where success is used": the CSS custom property name for a semantic variable. */
export function semanticCodeSyntax(name: string): string {
  return `var(--${name.replace(/\//g, '-')})`
}

/** Which base colors (white, black) the roles use in either mode. */
export function usedBase(roles: ResolvedRole[]): ('white' | 'black')[] {
  const used = new Set<'white' | 'black'>()
  for (const r of roles) {
    for (const m of [r.light, r.dark]) {
      for (const c of [m.surface, m.ink]) if (c.ref === 'white' || c.ref === 'black') used.add(c.ref)
    }
  }
  return (['white', 'black'] as const).filter((b) => used.has(b))
}

/** Auto-pick note for the pair editor, e.g. "success/600 gave 4.38:1 (below AA), so the surface moved to 700." */
export function autoPickNote(role: ResolvedRole, mode: 'light' | 'dark', format: (ratio: number) => string): string | null {
  const a = role[mode].adjusted
  if (!a) return null
  const target = role.spec.kind === 'pair' ? 'AA' : '3:1'
  const to = a.to.split('/').pop() ?? a.to
  return `${a.from} gave ${format(a.ratioBefore)}:1 (below ${target}), so the ${a.part === 'surface' ? (role.spec.kind === 'line' ? 'background' : 'surface') : role.spec.kind === 'line' ? 'line' : 'ink'} moved to ${to}.`
}

/** Color system (SPEC §13, R7/R8): slots, roles with hand edits, and the semantic variables they become. */
import {
  DEFAULT_ROLES as ENGINE_DEFAULT_ROLES,
  INFO_ROLE,
  resolveRoles,
  type ColorRef,
  type ModeRule,
  type ResolvedColor,
  type ResolvedRole,
  type RoleSpec,
  type ScaleResult,
  type ScaleStep,
} from '../engine/colorEngine'
import type { CustomRole, CustomRoleKind, PluginState, ScaleConfig, Slot, SystemConfig } from '../types/state'
import { libraryScales } from './areas'

/** Built-in roles: the engine defaults plus the optional info role (shown only when an info scale exists). */
const DEFAULT_ROLES: RoleSpec[] = [...ENGINE_DEFAULT_ROLES, INFO_ROLE]

/** Slots the system needs. */
export const SLOTS: Slot[] = ['brand', 'neutral', 'success', 'warning', 'critical']
/** Every slot, including the optional info. */
export const ALL_SLOTS: Slot[] = [...SLOTS, 'info']
export const OPTIONAL_SLOTS: Slot[] = ['info']
/** Stored for an optional slot the user set to "None", so a scale named "info" isn't picked up by name. */
export const NO_SCALE = 'none'

export const SLOT_LABELS: Record<Slot, string> = {
  brand: 'Brand',
  neutral: 'Neutral',
  success: 'Success',
  warning: 'Warning',
  critical: 'Critical',
  info: 'Info',
}

/** Names that fill a slot when nothing was picked, in order of preference. */
const SLOT_NAMES: Record<Slot, string[]> = {
  brand: ['brand', 'primary'],
  neutral: ['neutral', 'gray', 'grey'],
  success: ['success', 'positive'],
  warning: ['warning', 'caution'],
  critical: ['critical', 'destructive', 'danger', 'error'],
  info: ['info', 'information'],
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
  // Roles are built from Library scales only (SPEC 14c).
  const scales = libraryScales(doc)
  const out = {} as Record<Slot, ScaleConfig | null>
  for (const slot of ALL_SLOTS) {
    const id = picked[slot]
    if (id === NO_SCALE && OPTIONAL_SLOTS.includes(slot)) {
      out[slot] = null
      continue
    }
    const byId = id ? scales.find((s) => s.id === id) : undefined
    out[slot] = byId ?? SLOT_NAMES[slot].map((n) => scales.find((s) => s.name === n)).find((s) => s !== undefined) ?? null
  }
  if (!out.brand) {
    const used = new Set(ALL_SLOTS.map((s) => out[s]?.id).filter(Boolean))
    out.brand = scales.find((s) => !used.has(s.id)) ?? null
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
  /** Custom roles left out because their scale is gone or in Playground. */
  skipped: string[]
}

/** "Preview as…": show another scale (Library or Playground) in a slot, in the sample app only. */
export interface SlotOverride {
  slot: Slot
  scale: ScaleConfig
}

export function systemModel(doc: PluginState, generate: (c: ScaleConfig) => ScaleResult, override?: SlotOverride | null): SystemModel {
  const slots = resolveSlots(doc)
  if (override) slots[override.slot] = override.scale
  const missing = missingSlots(slots)
  const steps: Record<string, ScaleStep[]> = {}
  const labels: Record<string, string> = {}
  const byKey = new Map<string, ScaleConfig>()
  const library = libraryScales(doc)
  for (const c of override && !library.includes(override.scale) ? [...library, override.scale] : library) {
    steps[scaleKey(c.id)] = generate(c).steps
    labels[scaleKey(c.id)] = c.name
    byKey.set(scaleKey(c.id), c)
  }
  for (const slot of ALL_SLOTS) {
    const c = slots[slot]
    if (!c) continue
    steps[slot] = steps[scaleKey(c.id)]
    labels[slot] = c.name
    byKey.set(slot, c)
  }
  const custom = doc.system?.custom ?? []
  const skipped = custom.filter((c) => !library.some((s) => s.id === c.scaleId)).map((c) => c.name)
  // A hand-picked step on a scale that was deleted falls back to the role's starting steps.
  const known = (ref: ColorRef): boolean => ref === 'white' || ref === 'black' || ref.scale in steps
  const roles =
    missing.length === 0
      ? resolveRoles(
          steps,
          effectiveRoles(doc.system)
            // Custom roles without their scale are skipped; info only shows with an info scale.
            .filter((r) => !skipped.includes(r.name) && (r.name !== INFO_ROLE.name || slots.info !== null))
            .map((r) => {
              const ok = [r.light.surface, r.light.ink, r.dark.surface, r.dark.ink].every(known)
              return ok ? r : (startingSpec(doc.system, r.name) ?? r)
            }),
          labels,
        )
      : []
  return { slots, missing, steps, scaleFor: (key) => byKey.get(key) ?? null, roles, skipped }
}

// --- Custom roles (SPEC 14c) --------------------------------------------------------------

export const CUSTOM_KIND_LABELS: Record<CustomRoleKind, string> = { pair: 'Pair', text: 'Text color', line: 'Line color' }

const T = (scale: string, step: number): ColorRef => ({ scale, step })

/** The starting steps and auto-pick of a custom role (11-step template, remapped like the built-in roles). */
export function customRoleSpec(role: CustomRole): RoleSpec {
  const k = scaleKey(role.scaleId)
  const base = { name: role.name, group: 'custom' as const }
  if (role.kind === 'pair') {
    return {
      ...base,
      kind: 'pair',
      minRatio: 4.5,
      light: { surface: T(k, 6), ink: T(k, 0), adjust: { part: 'surface', direction: 1 } },
      dark: { surface: T(k, 4), ink: T(k, 10), adjust: { part: 'surface', direction: -1 } },
    }
  }
  if (role.kind === 'text') {
    return {
      ...base,
      kind: 'pair',
      minRatio: 4.5,
      light: { surface: T('neutral', 0), ink: T(k, 6), adjust: { part: 'ink', direction: 1 } },
      dark: { surface: T('neutral', 10), ink: T(k, 4), adjust: { part: 'ink', direction: -1 } },
    }
  }
  return {
    ...base,
    kind: 'line',
    minRatio: 3,
    light: { surface: T('neutral', 0), ink: T(k, 5), adjust: { part: 'ink', direction: 1 } },
    dark: { surface: T('neutral', 10), ink: T(k, 4), adjust: { part: 'ink', direction: -1 } },
  }
}

/** A role's starting spec: the default for built-in roles, the template for custom ones. */
export function startingSpec(system: SystemConfig | null, name: string): RoleSpec | null {
  const def = DEFAULT_ROLES.find((r) => r.name === name)
  if (def) return cloneRoles([def])[0]
  const c = system?.custom?.find((x) => x.name === name)
  return c ? customRoleSpec(c) : null
}

export function customRole(system: SystemConfig | null, name: string): CustomRole | null {
  return system?.custom?.find((c) => c.name === name) ?? null
}

/** Every semantic variable name the roles create now. */
function takenVarNames(system: SystemConfig | null): string[] {
  const sys = system ?? defaultSystem()
  return sys.roles.flatMap((r) => semanticVars(r, customRole(sys, r.name)?.kind === 'text').map((v) => v.name))
}

export type RoleNameError = 'empty' | 'format' | 'taken'

/** A new role's name: a slug that is no role yet and whose variable names are free. */
export function validateRoleName(name: string, kind: CustomRoleKind, system: SystemConfig | null): RoleNameError | null {
  if (name.length === 0) return 'empty'
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return 'format'
  const sys = system ?? defaultSystem()
  if (sys.roles.some((r) => r.name === name)) return 'taken'
  const taken = takenVarNames(sys)
  const mine = semanticVars(customRoleSpec({ name, kind, scaleId: '' }), kind === 'text').map((v) => v.name)
  return mine.some((n) => taken.includes(n)) ? 'taken' : null
}

export function roleNameMessage(error: RoleNameError): string {
  switch (error) {
    case 'empty':
      return 'Give the role a name'
    case 'format':
      return 'Use lowercase letters, numbers and single hyphens'
    case 'taken':
      return 'Another role already uses this name or its variables'
  }
}

export function addCustomRole(doc: PluginState, role: CustomRole): PluginState {
  return withSystem(doc, (sys) => ({ ...sys, roles: [...sys.roles, customRoleSpec(role)], custom: [...(sys.custom ?? []), role] }))
}

/** Removes a custom role from the plugin. Its variables stay in the file. */
export function removeCustomRole(doc: PluginState, name: string): PluginState {
  if (DEFAULT_ROLES.some((r) => r.name === name)) return doc
  return withSystem(doc, (sys) => ({
    ...sys,
    roles: sys.roles.filter((r) => r.name !== name),
    custom: (sys.custom ?? []).filter((c) => c.name !== name),
    editedRoles: sys.editedRoles.filter((n) => n !== name),
  }))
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
  const def = startingSpec(doc.system, name)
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

/** Back to the default (or starting) steps and auto-pick. */
export function resetRole(doc: PluginState, name: string): PluginState {
  const def = startingSpec(doc.system, name)
  if (!def) return doc
  return withSystem(doc, (sys) => ({
    ...sys,
    roles: sys.roles.map((r) => (r.name === name ? def : r)),
    editedRoles: sys.editedRoles.filter((n) => n !== name),
  }))
}

/** "Reset all": default roles and custom roles at their starting steps; slots and written variable ids are kept. */
export function resetAllRoles(doc: PluginState): PluginState {
  return withSystem(doc, (sys) => ({ ...sys, roles: [...cloneRoles(DEFAULT_ROLES), ...(sys.custom ?? []).map(customRoleSpec)], editedRoles: [] }))
}

/** New scales added for a role (Add scales) fill that slot, if it's empty, so roles don't depend on scale names. */
export function fillEmptySlots(doc: PluginState, picks: { slot: Slot; scaleId: string }[]): PluginState {
  let out = doc
  for (const p of picks) {
    if (resolveSlots(out)[p.slot] === null) out = setSlot(out, p.slot, p.scaleId)
  }
  return out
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
  const custom = readCustom(r.custom)
  const roles = [
    ...DEFAULT_ROLES.map((d) => stored.get(d.name) ?? cloneRoles([d])[0]),
    ...custom.map((c) => {
      const spec = stored.get(c.name)
      return spec && isRoleSpec(spec) ? { ...spec, group: 'custom' as const } : customRoleSpec(c)
    }),
  ]
  const known = (n: string): boolean => DEFAULT_ROLES.some((d) => d.name === n) || custom.some((c) => c.name === n)
  const editedRoles = r.editedRoles.filter((n): n is string => typeof n === 'string' && stored.has(n) && known(n))
  const out: SystemConfig = { roles: cloneRoles(roles), editedRoles }
  if (custom.length > 0) out.custom = custom
  if (typeof r.slots === 'object' && r.slots !== null) {
    const slots: Partial<Record<Slot, string>> = {}
    for (const s of ALL_SLOTS) {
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

const isRef = (v: unknown): v is ColorRef =>
  v === 'white' || v === 'black' || (typeof v === 'object' && v !== null && typeof (v as { scale?: unknown }).scale === 'string' && Number.isInteger((v as { step?: unknown }).step))

function isRoleSpec(v: RoleSpec): boolean {
  const modeOk = (m: unknown): boolean => typeof m === 'object' && m !== null && isRef((m as ModeRule).surface) && isRef((m as ModeRule).ink)
  return (v.kind === 'pair' || v.kind === 'line') && typeof v.minRatio === 'number' && modeOk(v.light) && modeOk(v.dark)
}

function readCustom(raw: unknown): CustomRole[] {
  if (!Array.isArray(raw)) return []
  const out: CustomRole[] = []
  for (const c of raw) {
    if (typeof c !== 'object' || c === null) continue
    const { name, kind, scaleId } = c as Record<string, unknown>
    if (typeof name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || typeof scaleId !== 'string') continue
    if (kind !== 'pair' && kind !== 'text' && kind !== 'line') continue
    if (DEFAULT_ROLES.some((d) => d.name === name) || out.some((o) => o.name === name)) continue
    out.push({ name, kind, scaleId })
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

/** The variables one role creates. `textOnly`: a custom text color, which makes only `color/{name}` for text. */
export function semanticVars(spec: RoleSpec, textOnly = false): SemanticVar[] {
  const n = spec.name
  if (textOnly) return [{ name: `color/${n}`, role: n, part: 'ink', scopes: ['TEXT_FILL', 'SHAPE_FILL'] }]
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

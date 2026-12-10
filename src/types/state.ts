import type { RoleSpec, ScaleParams } from '../engine/colorEngine'

export type InputFormat = 'hex' | 'hsl' | 'oklch'
export type PreviewTab = 'in-use' | 'curves' | 'contrast' | 'variables' | 'ui'
export type PreviewMode = 'light' | 'dark'
/** The color picker's 2D area: HSV (saturation × brightness) or OKLCH (chroma × lightness). */
export type PickerMode = 'hsv' | 'oklch'
/** The level the picker's contrast lines show: AA 4.5:1 or AAA 7:1. */
export type PickerLevel = 'aa' | 'aaa'

export type ActiveView = { kind: 'scale'; scaleId: string } | { kind: 'system' } | { kind: 'new' }

export interface ScaleConfig {
  /** Stable id. */
  id: string
  /** Slug: lowercase a–z, 0–9, '-'; unique; used in variable names. */
  name: string
  inputFormat: InputFormat
  params: ScaleParams
  /** Indices kept when curves change (stored as overrides). */
  lockedSteps: number[]
  /** Step name → Figma variable id, after a write. */
  variableIds?: Record<string, string>
  /** Step name → hex last written to its variable, to tell edits made in Figma apart. */
  variableValues?: Record<string, string>
}

/** The scales the roles are built from (SPEC §13). */
export type Slot = 'brand' | 'neutral' | 'success' | 'warning' | 'critical'

export interface SystemConfig {
  roles: RoleSpec[]
  /** Roles changed by hand: never auto-adjusted. */
  editedRoles: string[]
  /** Scale id picked for a slot; a missing slot is matched by name. */
  slots?: Partial<Record<Slot, string>>
  /** Semantic variable ids by name ("color/background"), or "light:"/"dark:" + name with two collections. */
  variableIds?: Record<string, string>
  /** The white and black primitives, created in the neutral group when a role uses them. */
  baseIds?: { white?: string; black?: string }
}

export interface CanvasPrefs {
  layout: 'grid' | 'row' | 'column'
  scope: 'selected' | 'all'
  labels: { step: boolean; hexOklch: boolean; wcag: boolean; contrastGrid: boolean; apca: boolean }
}

export interface VariablePrefs {
  collectionName: string
  namePattern: string
  codeSyntax: boolean
  hideFromPublishing: boolean
  scaleIds: string[]
}

export interface OutputPrefs {
  canvas: CanvasPrefs
  variables: VariablePrefs
}

export interface UiPrefs {
  previewTab: PreviewTab
  previewMode: PreviewMode
  apca: boolean
  pickerMode: PickerMode
  pickerLevel: PickerLevel
}

export interface PluginState {
  version: 1
  /** Order = rail order. */
  scales: ScaleConfig[]
  activeView: ActiveView
  system: SystemConfig | null
  output: OutputPrefs
  ui: UiPrefs
}

export interface WindowSize {
  width: number
  height: number
}

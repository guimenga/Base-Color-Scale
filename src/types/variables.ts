import type { RGB } from '../engine/colorEngine'
import type { PluginState } from './state'

// What the main thread reads from the file ----------------------------------------

export type FileVariableValue = { kind: 'color'; hex: string } | { kind: 'alias'; id: string } | { kind: 'other' }

export interface FileVariable {
  id: string
  name: string
  collectionId: string
  type: 'BOOLEAN' | 'COLOR' | 'FLOAT' | 'STRING'
  /** modeId → value */
  values: Record<string, FileVariableValue>
  hiddenFromPublishing: boolean
  scopes: string[]
  /** WEB code syntax, if set. */
  webSyntax?: string
}

export interface FileCollection {
  id: string
  name: string
  modes: { modeId: string; name: string }[]
  /** Figma's default mode (v0.4); older payloads fall back to the first mode. */
  defaultModeId?: string
}

/** Local collections and variables only (library collections are not listed). */
export interface VariablesInfo {
  collections: FileCollection[]
  variables: FileVariable[]
}

// What the UI plans -------------------------------------------------------------------

export type VariableStatus = 'new' | 'update' | 'unchanged' | 'conflict'
/** "type": a same-named variable that is not a COLOR (always skipped). "alias": a COLOR variable whose value links to another variable (the user decides). */
export type ConflictReason = 'type' | 'alias'

export interface PlanRow {
  scaleId: string
  scaleName: string
  step: string
  name: string
  hex: string
  rgb: RGB
  status: VariableStatus
  reason?: ConflictReason
  /** The existing variable this row matches, if any. */
  variableId?: string
  /** What an update changes: "name", "value", "publishing", "scopes", "code syntax". */
  changes: string[]
  /** Imported scales (v0.4): the collection the row is written to, instead of the plan's collection. */
  collectionId?: string
}

export interface RemovedGroup {
  scaleId: string
  scaleName: string
  variables: { id: string; name: string; step: string }[]
}

export interface VariablesPlan {
  /** null id = a new collection will be created. */
  collection: { id: string | null; name: string; modeCount: number }
  rows: PlanRow[]
  removed: RemovedGroup[]
  counts: { new: number; update: number; unchanged: number; alias: number; type: number }
}

// What the UI sends --------------------------------------------------------------------

export interface PrimitiveItem {
  scaleId: string
  step: string
  name: string
  rgb: RGB
  /** Update this variable; without it, a new one is created. */
  variableId?: string
  /** false: already up to date, only record its id. */
  write: boolean
  /** The user chose to replace an alias value. */
  overwriteAlias?: boolean
  /**
   * Imported scales (v0.4): write into this collection instead of the payload's, set only its
   * default mode, and leave scopes, publishing and code syntax as they are.
   */
  inPlace?: { collectionId: string }
}

export interface PrimitivesPayload {
  collection: { id: string } | { newName: string }
  items: PrimitiveItem[]
  codeSyntax: boolean
  hideFromPublishing: boolean
  /** The UI's current state; the main thread stores the new variable ids in it within the same undo step. */
  state: PluginState
}

export interface DeleteVariablesPayload {
  variables: { scaleId: string; step: string; id: string }[]
  state: PluginState
}

/** scaleId → step name → variable id */
export type VariableIdMap = Record<string, Record<string, string>>
/** scaleId → step names whose ids are dropped */
export type RemovedStepMap = Record<string, string[]>
/** scaleId → step name → hex written to that step's variable. */
export type VariableValueMap = Record<string, Record<string, string>>

// Semantic collection (SPEC §13) ------------------------------------------------------

/** The primitive a semantic value aliases. */
export type AliasTarget = { kind: 'step'; scaleId: string; step: string } | { kind: 'base'; which: 'white' | 'black' }

export interface BaseItem {
  which: 'white' | 'black'
  /** "color/neutral/white" */
  name: string
  rgb: RGB
  variableId?: string
}

export interface SemanticItem {
  /** "color/background" */
  name: string
  role: string
  scopes: ('FRAME_FILL' | 'SHAPE_FILL' | 'TEXT_FILL' | 'STROKE_COLOR' | 'EFFECT_COLOR')[]
  light: AliasTarget
  dark: AliasTarget
}

export interface SemanticPayload {
  /** Written first, in the same undo step. Its `state` is not used. */
  primitives: PrimitivesPayload
  base: BaseItem[]
  /** true: two collections, "Semantic Light" and "Semantic Dark" (when the plan allows one mode). */
  split: boolean
  items: SemanticItem[]
  /** Stored semantic ids (SystemConfig.variableIds). */
  ids: Record<string, string>
  state: PluginState
}

/** Ids the semantic write produced; saved in SystemConfig. */
export interface SystemIds {
  variableIds: Record<string, string>
  baseIds: { white?: string; black?: string }
}

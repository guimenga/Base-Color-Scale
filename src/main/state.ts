import { loadSettingsAsync, saveSettingsAsync } from '@create-figma-plugin/utilities'

import { migrateState } from '../lib/state'
import type { PluginState, WindowSize } from '../types/state'

const STATE_KEY = 'bcs:state'
const BACKUP_KEY = 'bcs:state:backup'

/** Reads the document state. Unreadable state is kept under bcs:state:backup and the plugin starts fresh. */
export function loadDocumentState(): { state: PluginState | null; recovered: boolean } {
  const raw = figma.root.getPluginData(STATE_KEY)
  if (raw === '') return { state: null, recovered: false }
  const state = migrateState(raw)
  if (state) return { state, recovered: false }
  figma.root.setPluginData(BACKUP_KEY, raw)
  figma.root.setPluginData(STATE_KEY, '')
  return { state: null, recovered: true }
}

export function saveDocumentState(state: PluginState): void {
  figma.root.setPluginData(STATE_KEY, JSON.stringify(state))
}

// Per-user settings ------------------------------------------------------------

export const DEFAULT_WINDOW: WindowSize = { width: 880, height: 640 }
export const MIN_WINDOW: WindowSize = { width: 720, height: 560 }

interface UserSettings {
  window: WindowSize
}

const SETTINGS_KEY = 'bcs:user'

export async function loadWindowSize(): Promise<WindowSize> {
  const s = await loadSettingsAsync<UserSettings>({ window: DEFAULT_WINDOW }, SETTINGS_KEY)
  const w = s.window
  return {
    width: Math.max(MIN_WINDOW.width, Math.round(w.width)),
    height: Math.max(MIN_WINDOW.height, Math.round(w.height)),
  }
}

export async function saveWindowSize(size: WindowSize): Promise<void> {
  const s = await loadSettingsAsync<UserSettings>({ window: DEFAULT_WINDOW }, SETTINGS_KEY)
  await saveSettingsAsync<UserSettings>({ ...s, window: size }, SETTINGS_KEY)
}

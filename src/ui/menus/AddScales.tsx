import { Button, Checkbox, IconButton, IconCloseSmall24, SegmentedControl, Textbox } from '@create-figma-plugin/ui'
import { emit, once } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

import { generateScale, parseColor, rgbToHex, type FitResult, type RGB, type ScaleStep, type SuggestionRole } from '../../engine/colorEngine'
import { colorInputText } from '../../lib/format'
import { findImportGroups, fitGroup, importScale } from '../../lib/import'
import { nameErrorMessage, uniqueName, validateScaleName } from '../../lib/names'
import { applySuggestedHue, newScaleConfig, suggestionKey, suggestionNames, suggestionsFor, type Suggestion } from '../../lib/scales'
import { newId } from '../../lib/state'
import type { ReadSelectionColorHandler, SelectionColorHandler } from '../../types/events'
import type { InputFormat, ScaleConfig } from '../../types/state'
import { ColorField } from '../components/ColorField'
import { MiniRamp } from '../components/MiniRamp'
import { ImportList } from './ImportList'
import panel from '../panel/panel.css'
import { useStore } from '../store'
import styles from './addScales.css'

type Tab = 'suggested' | 'harmony' | 'color' | 'variables'

const TABS = [
  { value: 'suggested', children: 'Suggested' },
  { value: 'harmony', children: 'Harmony' },
  { value: 'color', children: 'Color' },
  { value: 'variables', children: 'Variables' },
]

const FORMATS = [
  { value: 'hex', children: 'HEX' },
  { value: 'hsl', children: 'HSL' },
  { value: 'oklch', children: 'OKLCH' },
]

function note(s: Suggestion): string {
  const hue = `${Math.round(s.source.h)}°`
  if (s.kind === 'neutral') return `${hue} · C ${s.source.c} · tinted`
  // Status scales are named by color; the role they fill is shown here.
  return s.role ? `for ${s.role} · ${hue}` : hue
}

interface AddScalesProps {
  /** The scale the new ones are built from (steps, naming, curve presets). null = import only (no scale yet). */
  template: ScaleConfig | null
  /** Tab to open on. */
  initialTab?: Tab
  /** Top of the + button, to line the popover up with it. */
  top: number
  /** Pre-check only these suggestions (the system's missing scales). */
  only?: string[] | null
  onClose: () => void
}

/** R4: suggestions, harmony and a free color, each added as its own scale. */
export function AddScales({ template: given, top, only, initialTab, onClose: close }: AddScalesProps) {
  const { state, dispatch } = useStore()
  const ref = useRef<HTMLDivElement>(null)
  // Whatever opened the popover (the + or a button elsewhere) gets focus back on close.
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null)
  const onClose = (): void => {
    close()
    if (opener.current?.isConnected) opener.current.focus()
  }
  // With no scale yet there is nothing to build suggestions from: the popover only imports.
  const importOnly = given === null
  const template = useMemo(() => given ?? newScaleConfig('template', 'template', '#006FD1', null, []), [given])
  const [tab, setTab] = useState<Tab>(importOnly ? 'variables' : (initialTab ?? 'suggested'))
  const [y, setY] = useState(top)

  const brand = useMemo(() => generateScale(template.params).source.oklch, [template.params])
  const [items, setItems] = useState<Suggestion[]>(() => suggestionsFor(brand))
  const [checked, setChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((s) => [suggestionKey(s), only ? only.includes(suggestionKey(s)) : s.selectedByDefault])),
  )
  const taken = state.doc.scales.map((s) => s.name)

  const ramps = useMemo(
    () => Object.fromEntries(items.map((s) => [suggestionKey(s), generateScale(newScaleConfig('x', s.name, s.hex, template, []).params).steps])),
    [items, template],
  )

  // From a color: the R1 form (name, format, color, pin or hue only).
  const complementary = items.find((s) => s.name === 'complementary')
  const [name, setName] = useState(() => uniqueName('accent', taken))
  const [format, setFormat] = useState<InputFormat>(template.inputFormat)
  const [colorText, setColorText] = useState(() => colorInputText(parseColor(complementary?.hex ?? '#006FD1') ?? { r: 0, g: 0.44, b: 0.82 }, complementary?.hex ?? '#006FD1', template.inputFormat))
  const [lastRgb, setLastRgb] = useState<RGB>(() => parseColor(colorText) ?? { r: 0, g: 0.44, b: 0.82 })
  const [hueOnly, setHueOnly] = useState(false)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const nameError = validateScaleName(name, taken)
  const colorValid = parseColor(colorText) !== null

  const setColor = (text: string): void => {
    setColorText(text)
    setSelectionError(null)
    const rgb = parseColor(text)
    if (rgb) setLastRgb(rgb)
  }

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = (): void => setY(Math.max(8, Math.min(top, window.innerHeight - el.offsetHeight - 8)))
    fit()
    // Content can grow without a tab change (e.g. "Not listed" opened): keep the footer on screen.
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [top, tab])

  useEffect(() => {
    const el = ref.current
    // Tabs first; import-only has no tabs, so the first color group (or Close).
    const first = el?.querySelector<HTMLElement>('[data-autofocus] input, [data-autofocus] button') ?? el?.querySelector<HTMLElement>('ul input') ?? el?.querySelector<HTMLElement>('button')
    first?.focus()
    const down = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])

  // From variables (v0.4): groups in this file's collections, fitted only once the tab is open.
  const info = state.local.variables
  const groups = useMemo(() => (tab === 'variables' && info ? findImportGroups(info, state.doc) : null), [tab, info, state.doc])
  const fits = useMemo(() => {
    const out: Record<string, { fit: FitResult; steps: ScaleStep[] }> = {}
    for (const g of groups ?? []) {
      if (g.skip) continue
      const fit = fitGroup(g)
      out[g.key] = { fit, steps: generateScale(fit.params).steps }
    }
    return out
  }, [groups])
  const [imports, setImports] = useState<Record<string, boolean>>({})
  const importPicked = (groups ?? []).filter((g) => !g.skip && imports[g.key])

  const shown = items.filter((s) => (tab === 'harmony' ? s.kind === 'harmony' : s.kind !== 'harmony'))
  const picked = shown.filter((s) => checked[suggestionKey(s)])
  /** Names the shown suggestions get, unique against existing scales and each other. */
  const names = suggestionNames(shown, taken)
  const warnings = tab === 'suggested' ? shown.filter((s) => s.warning) : []

  const add = (): void => {
    const configs: ScaleConfig[] = []
    const slots: { slot: SuggestionRole; scaleId: string }[] = []
    if (tab === 'variables') {
      const used = [...taken]
      for (const g of importPicked) {
        const c = importScale(g, newId(), used, fits[g.key]?.fit)
        used.push(c.name)
        configs.push(c)
      }
    } else if (tab === 'color') {
      if (nameError || !colorValid) return
      const c = newScaleConfig(newId(), name, colorText.trim(), template, taken)
      configs.push({ ...c, inputFormat: format, params: { ...c.params, pinMode: hueOnly ? 'hue' : 'pin' } })
    } else {
      const used = [...taken]
      for (const s of picked) {
        const c = newScaleConfig(newId(), names[suggestionKey(s)] ?? s.name, s.hex, template, used)
        used.push(c.name)
        configs.push(c)
        if (s.role) slots.push({ slot: s.role, scaleId: c.id })
      }
    }
    if (configs.length === 0) return
    dispatch({ type: 'ADD_SCALES', configs, slots })
    onClose()
  }

  const useSelection = (): void => {
    setSelectionError(null)
    once<SelectionColorHandler>('SELECTION_COLOR', (res) => {
      if ('error' in res) setSelectionError(res.error)
      else {
        const rgb = parseColor(res.hex)
        if (rgb) setColor(colorInputText(rgb, rgbToHex(rgb), format))
      }
    })
    emit<ReadSelectionColorHandler>('READ_SELECTION_COLOR')
  }

  const count = tab === 'variables' ? importPicked.length : picked.length
  const label = tab === 'color' ? 'Add scale' : tab === 'variables' ? (count === 1 ? 'Import 1 scale' : `Import ${count} scales`) : count === 1 ? 'Add 1 scale' : `Add ${count} scales`
  const disabled = tab === 'color' ? nameError !== null || !colorValid : count === 0

  return (
    <div
      ref={ref}
      role="dialog"
      aria-labelledby="add-scales-title"
      class={styles.popover}
      style={{ top: `${y}px` }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <header class={styles.header}>
        <h2 id="add-scales-title" class={styles.title}>
          {importOnly ? 'Import from variables' : 'Add scales'}
        </h2>
        <IconButton aria-label="Close" title="Close" onClick={onClose}>
          <IconCloseSmall24 />
        </IconButton>
      </header>

      {importOnly ? null : (
        <div data-autofocus role="group" aria-label="Source of the new scales">
          <SegmentedControl options={TABS} value={tab} onValueChange={(v: string) => setTab(v as Tab)} />
        </div>
      )}

      {tab === 'variables' ? (
        <ImportList groups={groups} fits={fits} checked={imports} onToggle={(key, v) => setImports({ ...imports, [key]: v })} />
      ) : tab === 'color' ? (
        <div class={styles.form}>
          <div class={panel.field}>
            <label class={panel.label} for="add-name">
              Name
            </label>
            <div class={nameError ? `${panel.input} ${panel.inputInvalid}` : panel.input}>
              <Textbox id="add-name" value={name} onValueInput={setName} spellCheck={false} aria-invalid={nameError !== null} aria-describedby={nameError ? 'add-name-error' : undefined} />
            </div>
            {nameError ? (
              <p id="add-name-error" class={panel.error} role="alert">
                {nameErrorMessage(nameError)}
              </p>
            ) : null}
          </div>
          <div class={panel.field}>
            <span class={panel.label} id="add-format-label">
              Format
            </span>
            <div role="group" aria-labelledby="add-format-label">
              <SegmentedControl
                options={FORMATS}
                value={format}
                onValueChange={(v: string) => {
                  const f = v as InputFormat
                  setFormat(f)
                  setColorText(colorInputText(lastRgb, rgbToHex(lastRgb), f))
                }}
              />
            </div>
          </div>
          <div class={panel.field}>
            <label class={panel.label} for="add-color">
              Base color
            </label>
            <ColorField
              id="add-color"
              label="Base color"
              text={colorText}
              onTextInput={setColor}
              rgb={lastRgb}
              format={format}
              onFormatChange={(f) => {
                setFormat(f)
                setColorText(colorInputText(lastRgb, rgbToHex(lastRgb), f))
              }}
              onPick={(rgb) => setColor(colorInputText(rgb, rgbToHex(rgb), format))}
              invalid={!colorValid}
              describedBy={colorValid ? undefined : 'add-color-error'}
            />
            {colorValid ? null : (
              <p id="add-color-error" class={panel.error} role="alert">
                Use HEX, HSL or OKLCH
              </p>
            )}
          </div>
          <div class={panel.row}>
            <Button secondary onClick={useSelection}>
              Use selected layer
            </Button>
            <span class={panel.hint}>or paste any color</span>
          </div>
          {selectionError ? (
            <p class={panel.error} role="alert">
              {selectionError}
            </p>
          ) : null}
          <Checkbox value={hueOnly} onValueChange={setHueOnly}>
            Use the hue only (don't pin the exact color)
          </Checkbox>
        </div>
      ) : (
        <div class={styles.body}>
          <p class={styles.intro}>
            Built from {template.name} ({Math.round(brand.h)}°). Each becomes its own scale with the same steps and curves.
          </p>
          <ul class={styles.list}>
            {shown.map((s) => (
              <li key={suggestionKey(s)} class={styles.row}>
                <Checkbox value={checked[suggestionKey(s)] ?? false} onValueChange={(v: boolean) => setChecked({ ...checked, [suggestionKey(s)]: v })}>
                  {names[suggestionKey(s)] ?? s.name}
                </Checkbox>
                <span class={styles.note}>{note(s)}</span>
                <MiniRamp steps={ramps[suggestionKey(s)] ?? []} />
              </li>
            ))}
          </ul>
          {warnings.map((s) =>
            s.warning ? (
              <div key={suggestionKey(s)} class={styles.warning} role="note">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 2.5 14 13H2Z M8 6.5v3 M8 11v.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
                </svg>
                <span class={styles.warningText}>{s.warning.message}</span>
                <button type="button" class={styles.warningAction} onClick={() => setItems(items.map((x) => (suggestionKey(x) === suggestionKey(s) ? applySuggestedHue(x) : x)))}>
                  Use {s.warning.suggestedHue}°
                </button>
              </div>
            ) : null,
          )}
        </div>
      )}

      <footer class={styles.footer}>
        <Button secondary onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={disabled} onClick={add}>
          {label}
        </Button>
      </footer>
    </div>
  )
}

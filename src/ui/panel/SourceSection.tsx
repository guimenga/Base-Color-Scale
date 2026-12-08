import { Button, Dropdown, IconButton, IconEyedropperSmall24, SegmentedControl, Textbox } from '@create-figma-plugin/ui'
import { emit, once } from '@create-figma-plugin/utilities'
import { h } from 'preact'
import { useEffect, useState } from 'preact/hooks'

import { parseColor, rgbToHex, type ScaleParams } from '../../engine/colorEngine'
import { bareHex, colorInputText } from '../../lib/format'
import { nameErrorMessage, validateScaleName } from '../../lib/names'
import { nearestIndex } from '../../lib/scaleEdits'
import type { ReadSelectionColorHandler, SelectionColorHandler } from '../../types/events'
import type { InputFormat } from '../../types/state'
import { Section } from '../components/Section'
import { useScaleModel } from '../model'
import { useStore } from '../store'
import styles from './panel.css'

interface EyeDropperResult {
  sRGBHex: string
}
interface EyeDropperLike {
  open: () => Promise<EyeDropperResult>
}
type EyeDropperCtor = new () => EyeDropperLike

function eyeDropper(): EyeDropperCtor | null {
  const w = window as unknown as { EyeDropper?: EyeDropperCtor }
  return typeof w.EyeDropper === 'function' ? w.EyeDropper : null
}

const FORMAT_OPTIONS = [
  { value: 'hex', children: 'HEX' },
  { value: 'hsl', children: 'HSL' },
  { value: 'oklch', children: 'OKLCH' },
]

export function SourceSection() {
  const { state, dispatch } = useStore()
  const model = useScaleModel()
  const { config, result } = model
  const open = state.local.sections.source
  const format: InputFormat = config ? config.inputFormat : state.draft.inputFormat
  const otherNames = state.doc.scales.filter((s) => s.id !== config?.id).map((s) => s.name)

  const formatted = (source: string, fmt: InputFormat): string => {
    const rgb = parseColor(source)
    return rgb ? colorInputText(rgb, rgbToHex(rgb), fmt) : source
  }
  const initialText = (): string => (format === 'hex' ? bareHex(result.source.hex) : model.params.source)

  const [colorText, setColorText] = useState(initialText)
  const [nameText, setNameText] = useState(model.name)
  const [selectionError, setSelectionError] = useState<string | null>(null)

  // Reset the local fields when another scale becomes active.
  const scaleKey = config?.id ?? 'new'
  useEffect(() => {
    setColorText(initialText())
    setNameText(config ? config.name : state.draft.name)
    setSelectionError(null)
  }, [scaleKey])

  const colorValid = parseColor(colorText) !== null
  const nameError = validateScaleName(nameText, otherNames)

  const patchParams = (patch: Partial<ScaleParams>): void => {
    if (config) dispatch({ type: 'UPDATE_SCALE', id: config.id, update: (s) => ({ ...s, params: { ...s.params, ...patch } }) })
    else {
      const draftPatch: Partial<typeof state.draft> = {}
      if (patch.source !== undefined) draftPatch.source = patch.source
      if (patch.pinMode !== undefined) draftPatch.pinMode = patch.pinMode
      if (patch.pinStep !== undefined) draftPatch.pinStep = patch.pinStep
      dispatch({ type: 'DRAFT', patch: draftPatch })
    }
  }

  const setSource = (text: string): void => {
    setColorText(text)
    setSelectionError(null)
    const valid = parseColor(text) !== null
    if (!config) dispatch({ type: 'DRAFT', patch: valid ? { inputValid: true, source: text.trim() } : { inputValid: false } })
    else if (valid) patchParams({ source: text.trim() })
  }

  const setFormat = (value: string): void => {
    const fmt = value as InputFormat
    setColorText(formatted(model.params.source, fmt))
    if (config) dispatch({ type: 'UPDATE_SCALE', id: config.id, update: (s) => ({ ...s, inputFormat: fmt }) })
    else dispatch({ type: 'DRAFT', patch: { inputFormat: fmt } })
  }

  const setName = (text: string): void => {
    setNameText(text)
    if (!config) dispatch({ type: 'DRAFT', patch: { name: text } })
    else if (validateScaleName(text, otherNames) === null) dispatch({ type: 'UPDATE_SCALE', id: config.id, update: (s) => ({ ...s, name: text }) })
  }

  const useSelection = (): void => {
    setSelectionError(null)
    once<SelectionColorHandler>('SELECTION_COLOR', (res) => {
      if ('error' in res) setSelectionError(res.error)
      else setSource(formatted(res.hex, format))
    })
    emit<ReadSelectionColorHandler>('READ_SELECTION_COLOR')
  }

  const Dropper = eyeDropper()
  const pickWithEyedropper = async (): Promise<void> => {
    if (!Dropper) return
    try {
      const res = await new Dropper().open()
      setSource(formatted(res.sRGBHex, format))
    } catch {
      // Cancelled.
    }
  }

  const pinMode = model.params.pinMode
  const autoIndex = result.pinIndex !== null && model.params.pinStep === 'auto' ? result.pinIndex : nearestIndex(result)
  const pinOptions = [
    { value: 'auto', text: `Auto · ${result.steps[autoIndex]?.name ?? ''}` },
    '-' as const,
    ...result.steps.map((s) => ({ value: String(s.index), text: s.name })),
  ]
  const pinValue = model.params.pinStep === 'auto' ? 'auto' : String(model.params.pinStep)
  const pinnedName = result.pinIndex !== null ? result.steps[result.pinIndex].name : null
  const summary = `${bareHex(result.source.hex)} · ${pinnedName ? `pinned ${pinnedName}` : 'hue only'}`

  return (
    <Section
      id="source"
      title="Source"
      summary={summary}
      open={open}
      onToggle={() => dispatch({ type: 'TOGGLE_SECTION', id: 'source' })}
    >
      <div class={styles.field}>
        <label class={styles.label} for="scale-name">
          Name
        </label>
        <div class={nameError ? `${styles.input} ${styles.inputInvalid}` : styles.input}>
          <Textbox
            id="scale-name"
            value={nameText}
            onValueInput={setName}
            spellCheck={false}
            aria-invalid={nameError !== null}
            aria-describedby={nameError ? 'scale-name-error' : undefined}
          />
        </div>
        {nameError ? (
          <p id="scale-name-error" class={styles.error} role="alert">
            {nameErrorMessage(nameError)}
            {config ? ` · still "${config.name}"` : ''}
          </p>
        ) : null}
      </div>

      <div class={styles.field}>
        <span class={styles.label} id="format-label">
          Format
        </span>
        <div role="group" aria-labelledby="format-label">
          <SegmentedControl options={FORMAT_OPTIONS} value={format} onValueChange={setFormat} />
        </div>
      </div>

      <div class={styles.field}>
        <label class={styles.label} for="base-color">
          Base color
        </label>
        <div class={colorValid ? styles.colorRow : `${styles.colorRow} ${styles.inputInvalid}`}>
          <span class={styles.swatch} style={{ background: result.source.hex }} aria-hidden="true" />
          <Textbox
            id="base-color"
            value={colorText}
            onValueInput={setSource}
            spellCheck={false}
            aria-invalid={!colorValid}
            aria-describedby={colorValid ? undefined : 'base-color-error'}
          />
          {Dropper ? (
            <IconButton onClick={() => void pickWithEyedropper()} aria-label="Pick a color from the screen" title="Pick a color from the screen">
              <IconEyedropperSmall24 />
            </IconButton>
          ) : null}
        </div>
        {colorValid ? null : (
          <p id="base-color-error" class={styles.error} role="alert">
            Use HEX, HSL or OKLCH
          </p>
        )}
      </div>

      <div class={styles.field}>
        <div class={styles.row}>
          <Button secondary onClick={useSelection} aria-describedby={selectionError ? 'selection-error' : undefined}>
            Use selected layer
          </Button>
          <span class={styles.hint}>or paste any color</span>
        </div>
        {selectionError ? (
          <p id="selection-error" class={styles.error} role="alert">
            {selectionError}
          </p>
        ) : null}
      </div>

      <fieldset class={styles.radioGroup}>
        <legend>Exact color</legend>
        <div class={styles.radio}>
          <input
            type="radio"
            id="pin-mode-pin"
            name="pin-mode"
            checked={pinMode === 'pin'}
            onChange={() => patchParams({ pinMode: 'pin' })}
          />
          <label for="pin-mode-pin">Pin to step</label>
          <div class={styles.radioExtra}>
            <Dropdown
              options={pinOptions}
              value={pinValue}
              disabled={pinMode !== 'pin'}
              aria-label="Pinned step"
              onValueChange={(v: string) => patchParams({ pinStep: v === 'auto' ? 'auto' : Number(v) })}
            />
          </div>
        </div>
        <div class={styles.radio}>
          <input
            type="radio"
            id="pin-mode-hue"
            name="pin-mode"
            checked={pinMode === 'hue'}
            onChange={() => patchParams({ pinMode: 'hue' })}
          />
          <label for="pin-mode-hue">Use the hue only</label>
        </div>
      </fieldset>
    </Section>
  )
}

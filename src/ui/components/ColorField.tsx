import { IconButton, IconEyedropperSmall24, Textbox } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useRef, useState } from 'preact/hooks'

import { parseColor, rgbToHex, type RGB } from '../../engine/colorEngine'
import type { InputFormat } from '../../types/state'
import { useStore } from '../store'
import { cx } from '../util'
import { ColorPicker } from './ColorPicker'
import { eyeDropper } from './eyedropper'
import styles from './ColorField.css'

interface ColorFieldProps {
  id: string
  /** Accessible name of the color, e.g. "Base color". */
  label: string
  text: string
  onTextInput: (text: string) => void
  /** The last valid color, shown in the swatch and the picker. */
  rgb: RGB
  format: InputFormat
  onFormatChange: (format: InputFormat) => void
  /** A color chosen with the picker or the eyedropper. */
  onPick: (rgb: RGB) => void
  invalid?: boolean
  describedBy?: string
}

/** Swatch button (opens the color picker) + text field + eyedropper. */
export function ColorField({ id, label, text, onTextInput, rgb, format, onFormatChange, onPick, invalid, describedBy }: ColorFieldProps) {
  const { state, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const swatchRef = useRef<HTMLButtonElement>(null)
  const hex = rgbToHex(rgb)
  const Dropper = eyeDropper()

  const pickWithEyedropper = async (): Promise<void> => {
    if (!Dropper) return
    try {
      const res = await new Dropper().open()
      const next = parseColor(res.sRGBHex)
      if (next) onPick(next)
    } catch {
      // Cancelled.
    }
  }

  return (
    <div class={cx(styles.row, invalid && styles.invalid)}>
      <button
        ref={swatchRef}
        type="button"
        class={styles.swatch}
        style={{ background: hex }}
        aria-label={`${label} ${hex}: open color picker`}
        title="Open color picker"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      <div class={styles.text}>
        <Textbox
          id={id}
          value={text}
          onValueInput={onTextInput}
          spellCheck={false}
          aria-invalid={invalid === true}
          aria-describedby={describedBy}
        />
      </div>
      {Dropper ? (
        <IconButton onClick={() => void pickWithEyedropper()} aria-label="Pick a color from the screen" title="Pick a color from the screen">
          <IconEyedropperSmall24 />
        </IconButton>
      ) : null}
      {open && swatchRef.current ? (
        <ColorPicker
          rgb={rgb}
          format={format}
          onFormatChange={onFormatChange}
          mode={state.doc.ui.pickerMode}
          onModeChange={(m) => dispatch({ type: 'SET_UI', patch: { pickerMode: m } })}
          onChange={onPick}
          onClose={(returnFocus) => {
            setOpen(false)
            if (returnFocus) swatchRef.current?.focus()
          }}
          anchor={swatchRef.current}
          label={label}
        />
      ) : null}
    </div>
  )
}

import { Button } from '@create-figma-plugin/ui'
import { h } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'

import { rgbToHex, type RGB } from '../../engine/colorEngine'
import { bareHex } from '../../lib/format'
import { stepMultiplier } from '../../lib/keys'
import styles from './ColorPicker.css'

/** Images are sampled at most this big on the long side (SPEC 14b). */
const MAX_SIDE = 2048

interface Sampled {
  data: Uint8ClampedArray
  width: number
  height: number
}

interface ImageSamplerProps {
  bytes: Uint8Array
  onPick: (rgb: RGB) => void
  onCancel: () => void
}

/**
 * Picks a pixel from an image fill of the selected layer: click a point, or
 * move the crosshair with the arrow keys (Shift = 10 px) and press Enter.
 */
export function ImageSampler({ bytes, onPick, onCancel }: ImageSamplerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [img, setImg] = useState<Sampled | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 })

  useEffect(() => boxRef.current?.focus(), [])

  useEffect(() => {
    let alive = true
    createImageBitmap(new Blob([new Uint8Array(bytes)]))
      .then((bmp) => {
        if (!alive) return
        const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
        const width = Math.max(1, Math.round(bmp.width * scale))
        const height = Math.max(1, Math.round(bmp.height * scale))
        const canvas = canvasRef.current
        const ctx = canvas?.getContext('2d', { willReadFrequently: true })
        if (!canvas || !ctx) return
        canvas.width = width
        canvas.height = height
        ctx.drawImage(bmp, 0, 0, width, height)
        bmp.close()
        setImg({ data: ctx.getImageData(0, 0, width, height).data, width, height })
        setPos({ x: Math.floor(width / 2), y: Math.floor(height / 2) })
        boxRef.current?.focus()
      })
      .catch(() => {
        if (alive) setError('This image format could not be read')
      })
    return () => {
      alive = false
    }
  }, [bytes])

  const colorAt = (x: number, y: number): RGB | null => {
    if (!img) return null
    const i = (y * img.width + x) * 4
    return { r: img.data[i] / 255, g: img.data[i + 1] / 255, b: img.data[i + 2] / 255 }
  }
  const fromPointer = (e: MouseEvent): { x: number; y: number } | null => {
    const canvas = canvasRef.current
    if (!canvas || !img) return null
    const r = canvas.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * img.width)
    const y = Math.floor(((e.clientY - r.top) / r.height) * img.height)
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null
    return { x, y }
  }
  const pick = (p: { x: number; y: number }): void => {
    const c = colorAt(p.x, p.y)
    if (c) onPick(c)
  }

  const current = colorAt(pos.x, pos.y)
  const hex = current ? rgbToHex(current) : null

  return (
    <div class={styles.sampler}>
      <div
        ref={boxRef}
        class={styles.samplerArea}
        tabIndex={0}
        role="application"
        aria-label="Image from the selection. Arrow keys move the crosshair, Shift moves 10 pixels, Enter picks, Escape goes back."
        aria-describedby="sampler-value"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onCancel()
            return
          }
          if (!img) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            pick(pos)
            return
          }
          const k = Math.max(1, Math.round(stepMultiplier(e)))
          const d = e.key === 'ArrowLeft' ? [-k, 0] : e.key === 'ArrowRight' ? [k, 0] : e.key === 'ArrowUp' ? [0, -k] : e.key === 'ArrowDown' ? [0, k] : null
          if (!d) return
          e.preventDefault()
          setPos({ x: Math.min(img.width - 1, Math.max(0, pos.x + d[0])), y: Math.min(img.height - 1, Math.max(0, pos.y + d[1])) })
        }}
      >
        <span class={styles.samplerFrame}>
          <canvas
            ref={canvasRef}
            class={styles.samplerCanvas}
            width={1}
            height={1}
            onPointerMove={(e) => {
              const p = fromPointer(e)
              if (p) setPos(p)
            }}
            onClick={(e) => {
              const p = fromPointer(e)
              if (p) pick(p)
            }}
          />
          {img ? (
            <span
              class={styles.crosshair}
              style={{ left: `${((pos.x + 0.5) / img.width) * 100}%`, top: `${((pos.y + 0.5) / img.height) * 100}%`, background: hex ?? undefined }}
              aria-hidden="true"
            />
          ) : null}
        </span>
        {!img && !error ? <span class={styles.samplerNote}>Reading image…</span> : null}
        {error ? (
          <span class={styles.samplerNote} role="alert">
            {error}
          </span>
        ) : null}
      </div>
      <div class={styles.row}>
        <span class={styles.samplerSwatch} style={{ background: hex ?? 'transparent' }} aria-hidden="true" />
        <span id="sampler-value" class={styles.samplerHex} aria-live="polite">
          {hex ? bareHex(hex) : '—'}
        </span>
        <Button secondary onClick={onCancel}>
          Back
        </Button>
      </div>
    </div>
  )
}

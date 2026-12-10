import { rgbToHex } from '../engine/colorEngine'
import type { SelectionPaintResult } from '../types/events'

/** The first visible solid fill of the first selected layer that has one, as "#RRGGBB". */
export function selectedSolidFill(): string | null {
  for (const node of figma.currentPage.selection) {
    if (!('fills' in node)) continue
    const fills = node.fills
    if (fills === figma.mixed || !Array.isArray(fills)) continue
    for (let i = fills.length - 1; i >= 0; i--) {
      const paint: Paint = fills[i]
      if (paint.type === 'SOLID' && paint.visible !== false) {
        return rgbToHex(paint.color)
      }
    }
  }
  return null
}

/** Images are sent to the UI at most this big; larger ones are scaled down there. */
const MAX_IMAGE_BYTES = 40 * 1024 * 1024

/**
 * The top visible fill of the first selected layer that has fills: a solid
 * color, or an image's bytes for the picker's image sampler (SPEC 14b).
 */
export async function selectedPaint(): Promise<SelectionPaintResult> {
  for (const node of figma.currentPage.selection) {
    if (!('fills' in node)) continue
    const fills = node.fills
    if (fills === figma.mixed || !Array.isArray(fills)) continue
    for (let i = fills.length - 1; i >= 0; i--) {
      const paint: Paint = fills[i]
      if (paint.visible === false) continue
      if (paint.type === 'SOLID') return { kind: 'solid', hex: rgbToHex(paint.color) }
      if (paint.type === 'IMAGE' && paint.imageHash) {
        const image = figma.getImageByHash(paint.imageHash)
        const bytes = image ? await image.getBytesAsync() : null
        if (!bytes) return { error: 'This image could not be read' }
        if (bytes.length > MAX_IMAGE_BYTES) return { error: 'This image is too large to sample' }
        return { kind: 'image', bytes }
      }
      // Gradients, videos and patterns: look no further than the top fill.
      break
    }
  }
  return { error: 'Select a layer with a solid fill or an image' }
}

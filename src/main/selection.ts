import { rgbToHex } from '../engine/colorEngine'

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

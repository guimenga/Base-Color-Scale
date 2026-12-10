/**
 * "Add palette to file" (SPEC §11). Draws what the UI computed; no color math
 * here. The whole write is one undo step.
 */
import { rgbToHex, type RGB } from '../engine/colorEngine'
import type { OperationResult } from '../types/events'
import type { PaletteCard, PaletteGrid, PalettePayload, PaletteScale } from '../types/palette'

const PALETTE_KEY = 'bcs:palette'
const CARD_WIDTH = 120
const BLOCK_HEIGHT = 80
const GAP = 12
const GRID_COLUMNS = 6
const TEXT: RGB = { r: 0x1e / 255, g: 0x1e / 255, b: 0x1e / 255 }
const TEXT_SECONDARY: RGB = { r: 0x6e / 255, g: 0x6e / 255, b: 0x6e / 255 }
const WHITE: RGB = { r: 1, g: 1, b: 1 }
const BORDER: RGB = { r: 0xe6 / 255, g: 0xe6 / 255, b: 0xe6 / 255 }

interface Fonts {
  regular: FontName
  medium: FontName
  semibold: FontName
}

const PREFERRED_FAMILIES = ['Inter', 'Roboto', 'Helvetica Neue', 'Helvetica', 'Arial']

/** Inter Regular / Medium / Semi Bold; if Inter is missing, the first available family from a list of common sans-serifs. */
async function loadFonts(): Promise<Fonts> {
  const inter: Fonts = {
    regular: { family: 'Inter', style: 'Regular' },
    medium: { family: 'Inter', style: 'Medium' },
    semibold: { family: 'Inter', style: 'Semi Bold' },
  }
  try {
    await Promise.all([figma.loadFontAsync(inter.regular), figma.loadFontAsync(inter.medium), figma.loadFontAsync(inter.semibold)])
    return inter
  } catch {
    const fonts = await figma.listAvailableFontsAsync()
    const styles = (family: string): string[] => fonts.filter((f) => f.fontName.family === family).map((f) => f.fontName.style)
    const family =
      PREFERRED_FAMILIES.find((f) => styles(f).includes('Regular')) ?? fonts.find((f) => f.fontName.style === 'Regular')?.fontName.family
    if (!family) throw new Error('No usable font found')
    const have = styles(family)
    const pick = (...wanted: string[]): FontName => ({ family, style: wanted.find((s) => have.includes(s)) ?? 'Regular' })
    const out: Fonts = { regular: pick('Regular'), medium: pick('Medium', 'Regular'), semibold: pick('Semi Bold', 'SemiBold', 'Bold', 'Regular') }
    await Promise.all([figma.loadFontAsync(out.regular), figma.loadFontAsync(out.medium), figma.loadFontAsync(out.semibold)])
    return out
  }
}

function solid(color: RGB): SolidPaint {
  return { type: 'SOLID', color: { r: color.r, g: color.g, b: color.b } }
}

function text(content: string, font: FontName, size: number, color: RGB, name?: string): TextNode {
  const t = figma.createText()
  t.fontName = font
  t.fontSize = size
  t.characters = content
  t.fills = [solid(color)]
  if (name) t.name = name
  return t
}

/** An auto-layout frame that hugs its content and has no fill. */
function stack(name: string, direction: 'VERTICAL' | 'HORIZONTAL', spacing: number): FrameNode {
  const f = figma.createFrame()
  f.name = name
  f.layoutMode = direction
  f.primaryAxisSizingMode = 'AUTO'
  f.counterAxisSizingMode = 'AUTO'
  f.itemSpacing = spacing
  f.fills = []
  f.clipsContent = false
  return f
}

async function swatchCard(card: PaletteCard, stepName: boolean, fonts: Fonts, local: Set<string>): Promise<FrameNode> {
  const f = stack(card.name, 'VERTICAL', 4)
  f.counterAxisSizingMode = 'FIXED'
  f.resize(CARD_WIDTH, f.height)

  const block = figma.createFrame()
  block.name = 'Swatch'
  block.resize(CARD_WIDTH, BLOCK_HEIGHT)
  block.cornerRadius = 8
  let paint: SolidPaint = solid(card.rgb)
  // Deleted variables can still be fetched by id (Figma keeps them for undo): bind only to
  // local variables that exist and still hold this exact color.
  if (card.variableId && local.has(card.variableId)) {
    const variable = await figma.variables.getVariableByIdAsync(card.variableId)
    const hex = rgbToHex(card.rgb)
    const same =
      variable !== null &&
      variable.resolvedType === 'COLOR' &&
      Object.values(variable.valuesByMode).every((v) => typeof v === 'object' && v !== null && 'r' in v && rgbToHex({ r: v.r, g: v.g, b: v.b }) === hex)
    if (variable && same) paint = figma.variables.setBoundVariableForPaint(paint, 'color', variable)
  }
  block.fills = [paint]
  if (stepName) {
    block.layoutMode = 'VERTICAL'
    block.primaryAxisSizingMode = 'FIXED'
    block.counterAxisSizingMode = 'FIXED'
    block.paddingLeft = 8
    block.paddingTop = 8
    block.appendChild(text(card.pinned ? `${card.name} · pinned` : card.name, fonts.semibold, 12, card.ink, 'Step'))
  }
  f.appendChild(block)

  card.lines.forEach((line, i) => {
    f.appendChild(text(line, i === 0 ? fonts.medium : fonts.regular, 11, i === 0 ? TEXT : TEXT_SECONDARY))
  })
  return f
}

function gridCell(content: string, fill: RGB, ink: RGB, stroke: boolean, fonts: Fonts, width = 36): FrameNode {
  const c = figma.createFrame()
  c.name = content || 'Cell'
  c.resize(width, 22)
  c.layoutMode = 'HORIZONTAL'
  c.primaryAxisSizingMode = 'FIXED'
  c.counterAxisSizingMode = 'FIXED'
  c.primaryAxisAlignItems = 'CENTER'
  c.counterAxisAlignItems = 'CENTER'
  c.fills = [solid(fill)]
  if (stroke) {
    c.strokes = [solid(BORDER)]
    c.strokeWeight = 1
    c.strokeAlign = 'INSIDE'
  }
  if (content) c.appendChild(text(content, fonts.regular, 10, ink))
  return c
}

function contrastGrid(grid: PaletteGrid, fonts: Fonts): FrameNode {
  const f = stack('Contrast grid', 'VERTICAL', 8)
  f.appendChild(text('Contrast grid · text step (rows) on background step (columns)', fonts.semibold, 12, TEXT, 'Title'))

  const table = stack('Grid', 'VERTICAL', 1)
  const header = stack('Header', 'HORIZONTAL', 1)
  header.appendChild(gridCell('', WHITE, TEXT, false, fonts))
  for (const name of grid.headers) header.appendChild(gridCell(name, WHITE, TEXT_SECONDARY, false, fonts))
  table.appendChild(header)
  grid.rows.forEach((row, r) => {
    const line = stack(grid.headers[r], 'HORIZONTAL', 1)
    line.appendChild(gridCell(grid.headers[r], WHITE, TEXT_SECONDARY, false, fonts))
    for (const cell of row) line.appendChild(gridCell(cell.text, cell.fill, cell.ink, cell.stroke, fonts))
    table.appendChild(line)
  })
  f.appendChild(table)

  const legend = stack('Legend', 'HORIZONTAL', 12)
  for (const item of grid.legend) {
    const entry = stack(item.label, 'HORIZONTAL', 4)
    entry.counterAxisAlignItems = 'CENTER'
    const key = gridCell('', item.cell.fill, item.cell.ink, item.cell.stroke, fonts, 12)
    key.resize(12, 12)
    entry.appendChild(key)
    entry.appendChild(text(item.label, fonts.regular, 11, TEXT))
    legend.appendChild(entry)
  }
  f.appendChild(legend)
  return f
}

async function fillPalette(frame: FrameNode, scale: PaletteScale, payload: PalettePayload, fonts: Fonts, local: Set<string>): Promise<void> {
  frame.name = `Palette / ${scale.name}`
  frame.layoutMode = 'VERTICAL'
  frame.primaryAxisSizingMode = 'AUTO'
  frame.counterAxisSizingMode = 'AUTO'
  frame.itemSpacing = 24
  frame.paddingLeft = frame.paddingRight = frame.paddingTop = frame.paddingBottom = 32
  frame.cornerRadius = 16
  frame.fills = [solid(WHITE)]
  frame.setPluginData(PALETTE_KEY, scale.scaleId)

  const header = stack('Header', 'VERTICAL', 4)
  header.appendChild(text(scale.name, fonts.semibold, 20, TEXT, 'Name'))
  header.appendChild(text(scale.subtitle, fonts.regular, 12, TEXT_SECONDARY, 'Details'))
  frame.appendChild(header)

  const swatches = stack('Swatches', payload.layout === 'column' ? 'VERTICAL' : 'HORIZONTAL', GAP)
  if (payload.layout === 'grid') {
    swatches.layoutWrap = 'WRAP'
    swatches.counterAxisSpacing = 16
    swatches.primaryAxisSizingMode = 'FIXED'
    swatches.resize(GRID_COLUMNS * CARD_WIDTH + (GRID_COLUMNS - 1) * GAP, swatches.height)
  }
  for (const card of scale.cards) swatches.appendChild(await swatchCard(card, payload.stepName, fonts, local))
  frame.appendChild(swatches)

  if (scale.grid) frame.appendChild(contrastGrid(scale.grid, fonts))
}

function findPalette(scaleId: string): FrameNode | null {
  const frames = figma.currentPage.findAllWithCriteria({ types: ['FRAME'], pluginData: { keys: [PALETTE_KEY] } })
  return frames.find((f) => f.getPluginData(PALETTE_KEY) === scaleId) ?? null
}

export async function addPalette(payload: PalettePayload): Promise<OperationResult> {
  if (payload.scales.length === 0) return { action: 'palette', ok: false, message: 'No scale to add' }
  const fonts = await loadFonts()
  const local = new Set((await figma.variables.getLocalVariablesAsync('COLOR')).map((v) => v.id))
  const added: FrameNode[] = []
  const updated: FrameNode[] = []

  for (const scale of payload.scales) {
    const existing = payload.replaceExisting ? findPalette(scale.scaleId) : null
    if (existing) {
      // "Replace existing" is checked: the user asked for this frame's contents to be rebuilt.
      for (const child of [...existing.children]) child.remove()
      await fillPalette(existing, scale, payload, fonts, local)
      updated.push(existing)
    } else {
      const frame = figma.createFrame()
      figma.currentPage.appendChild(frame)
      await fillPalette(frame, scale, payload, fonts, local)
      added.push(frame)
    }
  }

  // New frames go side by side, centered in the viewport.
  if (added.length > 0) {
    const total = added.reduce((w, f) => w + f.width, 0) + (added.length - 1) * 40
    const center = figma.viewport.center
    let x = center.x - total / 2
    for (const f of added) {
      f.x = Math.round(x)
      f.y = Math.round(center.y - f.height / 2)
      x += f.width + 40
    }
  }

  const all = [...updated, ...added]
  figma.currentPage.selection = all
  figma.viewport.scrollAndZoomIntoView(all)
  figma.commitUndo()

  const names = payload.scales.map((s) => s.name).join(', ')
  const plural = payload.scales.length > 1 ? 'palettes' : 'palette'
  const message = added.length === 0 ? `Updated ${plural} for ${names}` : updated.length === 0 ? `Added ${plural} for ${names}` : `Added or updated ${plural} for ${names}`
  return { action: 'palette', ok: true, message }
}

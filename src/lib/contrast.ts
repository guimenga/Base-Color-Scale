/** Pure contrast helpers for the Contrast view and the canvas palette. */
import { apcaContrast, contrastRatio, wcagTextLevel, type RGB, type ScaleStep, type WcagLevel } from '../engine/colorEngine'

const AA = 4.5

export interface ContrastSummary {
  /** Steps that reach AA (4.5:1) with white or black text. */
  reachAA: number
  total: number
  /** First step from which white text reaches AA on every darker step, or null. */
  whiteFrom: string | null
}

export function contrastSummary(steps: ScaleStep[]): ContrastSummary {
  const reachAA = steps.filter((s) => s.onWhite >= AA || s.onBlack >= AA).length
  let whiteFrom: string | null = null
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].onWhite >= AA) whiteFrom = steps[i].name
    else break
  }
  return { reachAA, total: steps.length, whiteFrom }
}

/** "11/11 reach AA with white or black · white text from 600" */
export function summaryText(s: ContrastSummary): string {
  const white = s.whiteFrom ? `white text from ${s.whiteFrom}` : 'white text never reaches AA'
  return `${s.reachAA}/${s.total} reach AA with white or black · ${white}`
}

export interface CustomRow {
  index: number
  ratio: number
  level: WcagLevel
  /** APCA Lc of the step as text on the background (info only). */
  lc: number
}

export function customBgRows(steps: ScaleStep[], bg: RGB): CustomRow[] {
  return steps.map((s) => {
    const ratio = contrastRatio(s.rgb, bg)
    return { index: s.index, ratio, level: wcagTextLevel(ratio), lc: apcaContrast(s.rgb, bg) }
  })
}

/** "4/11 reach AA on #F5F5F5" */
export function customSummaryText(rows: CustomRow[], bgHex: string): string {
  return `${rows.filter((r) => r.ratio >= AA).length}/${rows.length} reach AA on ${bgHex}`
}

export interface GridCell {
  /** Text step index (row). */
  text: number
  /** Background step index (column). */
  bg: number
  ratio: number
  level: WcagLevel
}

/** n × n grid: rows are text steps, columns are background steps. */
export function contrastGrid(steps: ScaleStep[]): GridCell[][] {
  return steps.map((t) =>
    steps.map((b) => {
      const ratio = contrastRatio(t.rgb, b.rgb)
      return { text: t.index, bg: b.index, ratio, level: wcagTextLevel(ratio) }
    }),
  )
}

/** APCA Lc for display: magnitude, rounded ("Lc 92"). Polarity is implied by the ink. Info only. */
export function formatLc(lc: number): string {
  return `Lc ${Math.round(Math.abs(lc))}`
}

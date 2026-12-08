/** The EyeDropper API (Chromium). Figma desktop supports it; other hosts may not, so callers hide the button when it is missing. */
interface EyeDropperResult {
  sRGBHex: string
}
interface EyeDropperLike {
  open: () => Promise<EyeDropperResult>
}
export type EyeDropperCtor = new () => EyeDropperLike

export function eyeDropper(): EyeDropperCtor | null {
  const w = window as unknown as { EyeDropper?: EyeDropperCtor }
  return typeof w.EyeDropper === 'function' ? w.EyeDropper : null
}

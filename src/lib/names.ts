/** Pure helpers for scale names (slugs). */

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export type NameError = 'empty' | 'format' | 'taken'

export function validateScaleName(name: string, otherNames: string[]): NameError | null {
  if (name.length === 0) return 'empty'
  if (!SLUG.test(name)) return 'format'
  if (otherNames.includes(name)) return 'taken'
  return null
}

export function nameErrorMessage(error: NameError): string {
  switch (error) {
    case 'empty':
      return 'Give the scale a name'
    case 'format':
      return 'Use lowercase letters, numbers and single hyphens'
    case 'taken':
      return 'Another scale already uses this name'
  }
}

/** "brand" → "brand", or "brand-2", "brand-3" … when taken. */
export function uniqueName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base
  let i = 2
  while (taken.includes(`${base}-${i}`)) i++
  return `${base}-${i}`
}

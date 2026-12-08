import { emit } from '@create-figma-plugin/utilities'

import type { NotifyHandler } from '../types/events'

/** Copies text from inside the plugin iframe (the async Clipboard API is not available there). */
export function copyText(text: string): void {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(ta)
  emit<NotifyHandler>('NOTIFY', ok ? `Copied ${text}` : 'Could not copy')
}

/** Calls `fn` at most once per animation frame with the latest arguments. */
export function rafThrottle<A extends unknown[]>(fn: (...args: A) => void): { call: (...args: A) => void; flush: () => void; cancel: () => void } {
  let frame = 0
  let pending: A | null = null
  const run = (): void => {
    frame = 0
    if (pending) {
      const args = pending
      pending = null
      fn(...args)
    }
  }
  return {
    call: (...args: A) => {
      pending = args
      if (!frame) frame = requestAnimationFrame(run)
    },
    flush: () => {
      if (frame) cancelAnimationFrame(frame)
      run()
    },
    cancel: () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      pending = null
    },
  }
}

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ')
}

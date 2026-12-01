/**
 * Cmd/Ctrl + a letter, matched by physical key (e.code) as well as e.key, so
 * shortcuts still work with input methods or non-Latin keyboard layouts.
 */
export function isModKey(e: KeyboardEvent, letter: string): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return false
  return e.code === `Key${letter.toUpperCase()}` || e.key.toLowerCase() === letter.toLowerCase()
}

export const modLabel = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'

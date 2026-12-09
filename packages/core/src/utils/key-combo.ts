const MODIFIERS = ['ctrl', 'alt', 'shift', 'meta'] as const
export const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)

const ALIASES: Record<string, string> = {
  control: 'ctrl',
  option: 'alt',
  cmd: 'meta',
  command: 'meta',
  super: 'meta',
  mod: IS_MAC ? 'meta' : 'ctrl',
  esc: 'escape',
  return: 'enter',
  spacebar: 'space',
}

/**
 * Keys named instead of written: the characters `+ - , |` and whitespace separate parts and
 * combos, so `ctrl--` would parse to nothing. Never store these keys as their character.
 */
const KEY_NAMES: Record<string, string> = {
  ' ': 'space',
  '-': 'minus',
  '+': 'plus',
  ',': 'comma',
  '|': 'pipe',
}

/**
 * Canonical form ("ctrl+alt+s") of a shortcut written like the modal's `keyPress`
 * ("ctrl-s", "Ctrl+Alt+S", "mod s"). Several alternatives may be separated by `,` or `|`.
 */
export function normalizeKeyCombos(value: string): string[] {
  return value
    .split(/[,|]+/)
    .map((combo) => {
      const parts = combo
        .trim()
        .toLowerCase()
        .split(/[+\-\s]+/)
        .filter(Boolean)
        .map((p) => ALIASES[p] ?? p)
      const mods = MODIFIERS.filter((m) => parts.includes(m))
      const key = parts.filter((p) => !(MODIFIERS as readonly string[]).includes(p)).pop()
      return key ? [...mods, key].join('+') : ''
    })
    .filter(Boolean)
}

/** Canonical form of the key pressed in `e`, comparable with {@link normalizeKeyCombos}. */
export function keyComboOf(
  e: Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'key'>
) {
  const key = KEY_NAMES[e.key] ?? e.key.toLowerCase()
  const mods = MODIFIERS.filter((m) => e[`${m}Key`])
  return [...mods, key].join('+')
}

/**
 * Stored form of the key pressed in `e` ("mod-shift-s"), as the preferences keep it. The
 * platform's primary modifier (⌘ on Mac, Ctrl elsewhere) is stored as `mod`, so a shortcut
 * synced to another platform uses that platform's primary modifier.
 */
export function formatKeyCombo(e: Parameters<typeof keyComboOf>[0]) {
  const primary = IS_MAC ? 'meta' : 'ctrl'
  return keyComboOf(e)
    .split('+')
    .map((part) => (part === primary ? 'mod' : part))
    .join('-')
}

/** Combos (canonical form) that both shortcuts contain */
export function sharedKeyCombos(a: string, b: string): string[] {
  const other = normalizeKeyCombos(b)
  return [...new Set(normalizeKeyCombos(a).filter((combo) => other.includes(combo)))]
}

/** `shortcut` without the alternatives matching `combos` (canonical form); the rest keep their spelling */
export function withoutKeyCombos(shortcut: string, combos: string[]): string {
  return shortcut
    .split(/[,|]+/)
    .map((combo) => combo.trim())
    .filter((combo) => combo && !combos.includes(normalizeKeyCombos(combo)[0] ?? ''))
    .join(',')
}

/**
 * Run `action` when the shortcut is pressed while focus is inside `target`.
 * Like modal buttons, plain keys are ignored while typing in a field.
 * Returns a function that removes the listener.
 */
export function onKeyCombo(target: HTMLElement, shortcut: string, action: () => void) {
  const combos = normalizeKeyCombos(shortcut)
  if (!combos.length) return () => {}
  const listener = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null
    const typing = el && (['INPUT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable)
    if (typing && !(e.ctrlKey || e.altKey || e.metaKey)) return
    if (!combos.includes(keyComboOf(e))) return
    e.preventDefault()
    e.stopPropagation()
    action()
  }
  target.addEventListener('keydown', listener)
  return () => target.removeEventListener('keydown', listener)
}

const MODIFIERS = ['ctrl', 'alt', 'shift', 'meta'] as const
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform)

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

/** Stored form of the key pressed in `e` ("ctrl-shift-s"), as the preferences keep it */
export function formatKeyCombo(e: Parameters<typeof keyComboOf>[0]) {
  return keyComboOf(e).split('+').join('-')
}

// Track existing bindings on each window, including ones added after a fallback.
const primaryBindings = new WeakMap<HTMLElement, Set<string[]>>()

/**
 * Run `action` when the shortcut is pressed while focus is inside `target`.
 * Like modal buttons, plain keys are ignored while typing in a field.
 * A fallback is only active when no primary binding on the same target claims the combo.
 * Returns a function that removes the listener.
 */
export function onKeyCombo(
  target: HTMLElement,
  shortcut: string,
  action: () => void,
  { fallback = false } = {}
) {
  const combos = normalizeKeyCombos(shortcut)
  if (!combos.length) return () => {}
  if (!fallback) {
    const bindings = primaryBindings.get(target) ?? new Set<string[]>()
    bindings.add(combos)
    primaryBindings.set(target, bindings)
  }
  const listener = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null
    const typing = el && (['INPUT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable)
    if (typing && !(e.ctrlKey || e.altKey || e.metaKey)) return
    const combo = keyComboOf(e)
    if (!combos.includes(combo)) return
    if (fallback) {
      if (e.defaultPrevented) return
      for (const primary of primaryBindings.get(target) ?? []) {
        if (primary.includes(combo)) return
      }
    }
    e.preventDefault()
    e.stopPropagation()
    action()
  }
  target.addEventListener('keydown', listener)
  return () => {
    target.removeEventListener('keydown', listener)
    if (!fallback) {
      const bindings = primaryBindings.get(target)
      bindings?.delete(combos)
      if (!bindings?.size) primaryBindings.delete(target)
    }
  }
}

import { createSignal, For, onCleanup, Show } from 'solid-js'
import { formatKeyCombo, IS_MAC, normalizeKeyCombos } from '../utils/key-combo'
import './KeyCombo.scss'

const MODIFIERS = ['ctrl', 'alt', 'shift', 'meta'] as const
type Modifier = (typeof MODIFIERS)[number]
const MODIFIER_KEYS: Record<string, Modifier> = {
  Control: 'ctrl',
  Alt: 'alt',
  Shift: 'shift',
  Meta: 'meta',
}
const KEY_LABELS: Record<string, string> = {
  ctrl: IS_MAC ? '⌃' : 'Ctrl',
  alt: IS_MAC ? '⌥' : 'Alt',
  shift: IS_MAC ? '⇧' : 'Shift',
  meta: IS_MAC ? '⌘' : 'Win',
  space: 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  enter: '↵',
  escape: 'Esc',
  minus: '-',
  plus: '+',
  comma: ',',
  pipe: '|',
}

/** Keycaps of the first combo in a stored shortcut */
const keysOf = (value: string) => normalizeKeyCombos(value)[0]?.split('+') ?? []
const keyLabel = (key: string) =>
  KEY_LABELS[key] ?? (key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1))
/** Display text of a canonical combo ("ctrl+shift+s" → "Ctrl + Shift + S") */
export const keyComboLabel = (combo: string) => combo.split('+').map(keyLabel).join(' + ')

/**
 * Keyboard shortcut recorder (`.ipe-key-combo`). Click or tab in to record: held modifiers show
 * live as keycaps, the first non-modifier key commits. Esc cancels, Backspace/Delete clears.
 *
 * Keys are handled by a native listener on the capture button, not Solid's delegated events:
 * the modal closes on Esc from a document listener, and only an element-level stopPropagation
 * reliably runs before it.
 */
export function KeyCombo(props: {
  id?: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  labels: { idle: string; recording: string; hint: string; clear: string }
}) {
  const [recording, setRecording] = createSignal(false)
  const [held, setHeld] = createSignal<Modifier[]>([])
  const [saved, setSaved] = createSignal(false)
  let flash = 0
  onCleanup(() => clearTimeout(flash))

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    const capture = e.currentTarget as HTMLButtonElement
    if (e.type === 'keyup') {
      setHeld(MODIFIERS.filter((m) => e[`${m}Key`]))
      return
    }
    if (e.key === 'Escape') return capture.blur()
    if (e.key === 'Backspace' || e.key === 'Delete') {
      props.onChange('')
      return capture.blur()
    }
    if (MODIFIER_KEYS[e.key]) {
      setHeld(MODIFIERS.filter((m) => e[`${m}Key`]))
      return
    }
    props.onChange(formatKeyCombo(e))
    clearTimeout(flash)
    setSaved(true)
    flash = window.setTimeout(() => setSaved(false), 700)
    capture.blur()
  }

  const keys = () => (recording() ? held() : keysOf(props.value))

  return (
    <div
      class={[
        'ipe-key-combo',
        {
          'ipe-is-recording': recording(),
          'ipe-is-saved': saved(),
          'ipe-is-disabled': !!props.disabled,
        },
      ]}
    >
      <button
        type="button"
        id={props.id}
        class="ipe-key-combo__capture"
        disabled={props.disabled}
        aria-label={
          recording()
            ? props.labels.recording
            : props.value
              ? keysOf(props.value).map(keyLabel).join(' + ')
              : props.labels.idle
        }
        ref={(el) => {
          el.addEventListener('keydown', onKey)
          el.addEventListener('keyup', onKey)
        }}
        // Safari does not focus buttons on click. Keep recording tied to actual focus.
        onClick={(e) => e.currentTarget.focus({ preventScroll: true })}
        onFocus={() => {
          setHeld([])
          setRecording(true)
        }}
        onBlur={() => setRecording(false)}
      >
        <Show when={recording()}>
          <span class="ipe-key-combo__dot" aria-hidden="true" />
        </Show>
        <Show
          when={keys().length}
          fallback={
            <span class="ipe-key-combo__placeholder">
              {recording() ? props.labels.recording : props.labels.idle}
            </span>
          }
        >
          <For each={keys()}>
            {(key, i) => (
              <>
                <Show when={i() > 0}>
                  <span class="ipe-key-combo__plus">+</span>
                </Show>
                <kbd class="ipe-key-combo__key">{keyLabel(key)}</kbd>
              </>
            )}
          </For>
          <Show when={recording()}>
            <span class="ipe-key-combo__plus">+</span>
            <span class="ipe-key-combo__more">…</span>
          </Show>
        </Show>
      </button>
      <Show when={props.value && !recording() && !props.disabled}>
        <button
          type="button"
          class="ipe-key-combo__clear"
          aria-label={props.labels.clear}
          title={props.labels.clear}
          onClick={() => props.onChange('')}
        >
          ×
        </button>
      </Show>
      <Show when={recording()}>
        <span class="ipe-key-combo__hint">{props.labels.hint}</span>
      </Show>
    </div>
  )
}

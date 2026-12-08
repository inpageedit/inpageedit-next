import { createSignal, Show } from 'solid-js'
import type { JSX } from '@solidjs/web'
import { IconSwap } from './icons'
import './TwinSwapInput.scss'

export interface TwinSwapField {
  name: string
  id?: string
  label?: JSX.Element
  value: string
  onInput: (value: string) => void
  required?: boolean
  disabled?: boolean
  placeholder?: string
}

/**
 * Two text inputs side by side (stacked on narrow screens) with a button that swaps their values.
 * Controlled: values come from `inputs[i].value` and changes go to `inputs[i].onInput`.
 */
export function TwinSwapInput(props: {
  inputs: [TwinSwapField, TwinSwapField]
  /** Accessible name of the swap button */
  swapLabel: string
  swappable?: boolean
  class?: string
}) {
  const [turns, setTurns] = createSignal(0)
  const locked = () => props.swappable === false || props.inputs.some((input) => input.disabled)
  const swap = () => {
    if (locked()) return
    const [a, b] = props.inputs
    const va = a.value
    a.onInput(b.value)
    b.onInput(va)
    setTurns((n) => n + 1)
  }

  // Read fields through props on every access: callers usually pass a fresh array literal,
  // and re-creating the inputs from it would lose focus on each keystroke.
  const Input = (p: { index: 0 | 1 }) => {
    const input = () => props.inputs[p.index]
    const id = () => input().id
    return (
      <div
        class={[
          'ipe-twin-swap-input__field',
          p.index === 0 ? 'ipe-twin-swap-input__field--left' : 'ipe-twin-swap-input__field--right',
        ]}
      >
        <Show when={input().label}>
          <label for={id()}>
            {input().label}
            <Show when={input().required}>
              {' '}
              <span class="ipe-required">*</span>
            </Show>
          </label>
        </Show>
        <input
          type="text"
          id={id()}
          name={input().name}
          value={input().value}
          required={input().required}
          disabled={input().disabled}
          placeholder={input().placeholder}
          onInput={(e) => input().onInput(e.currentTarget.value)}
        />
      </div>
    )
  }

  return (
    <div class={['ipe-twin-swap-input', props.class]}>
      <Input index={0} />
      <Input index={1} />
      <div class="ipe-twin-swap-input__swap">
        <button
          type="button"
          aria-label={props.swapLabel}
          title={props.swapLabel}
          disabled={locked()}
          onClick={swap}
        >
          <IconSwap
            style={{
              transform: `rotateY(${turns() * -180}deg)`,
              transition: 'transform 200ms ease',
            }}
          />
        </button>
      </div>
    </div>
  )
}

import { createEffect, For, onCleanup } from 'solid-js'
import type { JSX } from '@solidjs/web'
import './Tabs.scss'

export interface TabItem<T extends string> {
  value: T
  label: JSX.Element
}

/**
 * The tab strip of every IPE window (`.ipe-tabs`): a pill track whose active tab is filled with
 * the primary colour. One line that scrolls sideways when it runs out of room: the cut-off ends fade, a mouse
 * wheel scrolls it, and the active tab glides to the centre. Arrow keys, Home and End move between
 * tabs (roving tabindex), as in the WAI-ARIA tabs pattern.
 *
 * For switching views only; picking a value is `Segmented`.
 */
export function Tabs<T extends string>(props: {
  value: T
  items: TabItem<T>[]
  onChange: (value: T) => void
  label?: string
  class?: string
}) {
  let strip!: HTMLDivElement
  // Cleanup belongs to the component body: Solid 2 forbids onCleanup inside a ref callback
  let observer: ResizeObserver | undefined
  onCleanup(() => observer?.disconnect())
  const tabOf = (value: string) =>
    strip.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`)

  const ref = (el: HTMLDivElement) => {
    strip = el
    const update = () => {
      el.classList.toggle('ipe-has-before', el.scrollLeft > 1)
      el.classList.toggle('ipe-has-after', el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    }
    el.addEventListener('scroll', update, { passive: true })
    observer = new ResizeObserver(update)
    observer.observe(el)
    // A vertical wheel scrolls a strip that overflows sideways; a stacked (vertical) strip never
    // overflows sideways, so it is left alone
    el.addEventListener(
      'wheel',
      (e) => {
        if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
        e.preventDefault()
        el.scrollLeft += e.deltaY
      },
      { passive: false }
    )
  }

  // Centre the active tab: the tabs beside it come into view on both sides. Scroll the strip
  // itself rather than scrollIntoView, which would also scroll the window and the page around it.
  // The first run (opening the window) jumps there instead of gliding.
  let first = true
  createEffect(
    () => props.value,
    (value) => {
      const tab = tabOf(value)
      const instant = first
      first = false
      if (!tab || strip.scrollWidth <= strip.clientWidth) return
      const box = strip.getBoundingClientRect()
      const rect = tab.getBoundingClientRect()
      const by = rect.left + rect.width / 2 - (box.left + box.width / 2)
      if (Math.abs(by) > 1) strip.scrollBy({ left: by, behavior: instant ? 'instant' : 'smooth' })
    }
  )

  const onKeyDown = (e: KeyboardEvent) => {
    const values = props.items.map((item) => item.value)
    const at = values.indexOf(props.value)
    const next = {
      ArrowLeft: at - 1,
      ArrowUp: at - 1,
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      Home: 0,
      End: values.length - 1,
    }[e.key]
    if (next === undefined || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const value = values[(next + values.length) % values.length]
    props.onChange(value)
    queueMicrotask(() => tabOf(value)?.focus())
  }

  return (
    <div
      class={['ipe-tabs', props.class]}
      role="tablist"
      aria-label={props.label}
      ref={ref}
      onKeyDown={onKeyDown}
    >
      <For each={props.items}>
        {(item) => (
          <button
            type="button"
            role="tab"
            class={{ 'ipe-tabs__tab': true, 'ipe-is-active': props.value === item.value }}
            aria-selected={props.value === item.value ? 'true' : 'false'}
            tabindex={props.value === item.value ? 0 : -1}
            data-value={item.value}
            onClick={() => props.onChange(item.value)}
          >
            {item.label}
          </button>
        )}
      </For>
    </div>
  )
}

import type { InPageEdit } from '@inpageedit/core'
import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/**
 * The IPE instance the docs theme boots against the mock wiki (theme/index.ts). It loads after
 * the page renders, so wait for it rather than reading `window.ipe` once.
 */
export function whenIpe(): Promise<InPageEdit> {
  return new Promise((resolve) => {
    const poll = () => {
      const ipe = (window as any).ipe as InPageEdit | undefined
      if (ipe) void ipe.ready.then(() => resolve(ipe))
      else setTimeout(poll, 100)
    }
    poll()
  })
}

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Add `is-shown` to every `[data-reveal]` inside `root` once it scrolls into view. */
export function useReveal(root: Ref<HTMLElement | undefined>) {
  let observer: IntersectionObserver | undefined
  onMounted(() => {
    const targets = root.value?.querySelectorAll<HTMLElement>('[data-reveal]') ?? []
    if (reducedMotion()) {
      targets.forEach((el) => el.classList.add('is-shown'))
      return
    }
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-shown')
          observer!.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -15% 0px' }
    )
    targets.forEach((el) => observer!.observe(el))
  })
  onBeforeUnmount(() => observer?.disconnect())
}

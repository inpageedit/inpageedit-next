import type { InPageEdit } from '@inpageedit/core'
import { onBeforeUnmount, onMounted, type Ref } from 'vue'

let ready: Promise<InPageEdit> | undefined
/**
 * A context of the IPE the docs theme boots against the mock wiki (theme/index.ts), through the
 * same `__IPE_MODULES__` queue wiki users have: it takes modules before and after IPE starts and
 * runs them once IPE is ready. Plugins installed on this context are its children.
 */
export function whenIpe(): Promise<InPageEdit> {
  return (ready ??= new Promise((resolve) => {
    ;(window.__IPE_MODULES__ ||= []).push(function docsSpotlight(ctx: InPageEdit) {
      resolve(ctx)
    })
  }))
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

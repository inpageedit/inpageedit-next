<script setup lang="ts">
import type { InPageEdit } from '@inpageedit/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fill, type Copy } from './copy'
import { whenIpe } from './ipe'
import { lang, t } from './lang'

/**
 * "Write a plugin as you scroll": each step's code (a slot per language, so VitePress highlights
 * it) is a real plugin installed on the docs site's IPE when the step reaches the middle of the
 * screen, and disposed when the reader scrolls back above it. Keep each `apply` identical to the
 * code shown in spotlight/1.0.md: the text comes from `demo` in the copy.
 */
interface Step {
  inject: string[]
  apply(ctx: InPageEdit, demo: Copy['demo']): void
}
const STEPS: Step[] = [
  {
    inject: ['toolbox', 'quickEditUI'],
    apply(ctx, demo) {
      ctx.toolbox.addButton({
        id: 'hello-brick',
        icon: '👋',
        tooltip: demo.buttonTip,
        onClick: () => ctx.quickEditUI.open({ title: 'Example' }),
      })
    },
  },
  {
    inject: [],
    apply(ctx, demo) {
      ctx.on('quick-edit-ui/opened', ({ slots }) => {
        const tip = document.createElement('p')
        tip.className = 'spot-demo-tip'
        tip.textContent = demo.notice
        ctx.mount(slots.notices, tip)
      })
    },
  },
  {
    inject: [],
    apply(ctx, demo) {
      ctx.on('quick-edit-ui/opened', (view) => {
        ctx.effect(() =>
          view.addTab({
            name: 'stats',
            label: demo.tab,
            render(container) {
              container.textContent = fill(demo.count, { n: view.getText().length })
            },
          })
        )
      })
    },
  },
  {
    inject: [],
    apply(ctx, demo) {
      // The page switches the demo IPE to English along with itself
      ctx.i18n.define(lang.value === 'en' ? '$en' : '$zh-hans', {
        'quickEditUI.title.edit': demo.titleOverride,
      })
    },
  },
  {
    inject: [],
    apply(ctx, demo) {
      const prefs = ctx.preferences.define('helloBrick', {
        schema: ctx.Schema.object({
          greeting: ctx.Schema.string().default(demo.greeting),
        }),
        form: {
          title: 'Hello Brick',
          fields: [{ key: 'greeting', type: 'text', label: demo.greetingLabel }],
        },
      })
      ctx.on('quick-edit-ui/opened', ({ slots }) => {
        const hi = document.createElement('p')
        hi.className = 'spot-demo-tip'
        hi.textContent = prefs.get('greeting')
        ctx.mount(slots.notices, hi)
      })
    },
  },
]
const steps = computed(() => t.value.act4.steps)
/** What each step adds, so the stage can point at it */
const ADDED: ((win: Element | null) => Element | null | undefined)[] = [
  () => document.querySelector('#ipe-toolbox__hello-brick button'),
  (win) => win?.querySelector('.spot-demo-tip'),
  (win) => win?.querySelector('.ipe-tabs__tab[data-value="stats"]'),
  (win) => win?.querySelector('.ipe-modal-modal__title'),
  (win) => [...(win?.querySelectorAll('.spot-demo-tip') ?? [])].at(-1),
]
/** Steps whose effect shows in the quick-edit window */
const WINDOW_FROM = 2
const SETTINGS_STEP = 5

const root = ref<HTMLElement>()
const settingsBtn = ref<HTMLElement>()
/** The reader closed the stage window */
const userClosed = ref(false)
const stage = ref<HTMLElement>()
const stepEls = ref<HTMLElement[]>([])
/** How many steps are installed */
const active = ref(0)
const narrow = ref(false)

let ipe: InPageEdit | undefined
const forks: ({ dispose(): void } | undefined)[] = []
let view: { modal: any } | undefined
let toolbox: HTMLElement | undefined

function syncPlugins(n: number) {
  if (!ipe) return
  STEPS.forEach((step, i) => {
    if (i < n && !forks[i]) {
      forks[i] = ipe!.plugin({
        name: `spotlight-step-${i + 1}`,
        inject: step.inject,
        apply: (ctx: InPageEdit) => step.apply(ctx, t.value.demo),
      } as any)
    } else if (i >= n && forks[i]) {
      forks[i]!.dispose()
      forks[i] = undefined
    }
  })
}

/** The stage is sticky: while the section is on screen its rect stays put in the viewport */
function stageBox() {
  return stage.value!.getBoundingClientRect()
}

/** Slide between the page corner and the stage instead of jumping; scroll-following stays instant */
let glideTimer = 0
function glideToolbox(on: boolean) {
  if (!toolbox) return
  clearTimeout(glideTimer)
  toolbox.style.transition =
    'right 0.6s cubic-bezier(0.3, 1.3, 0.5, 1), bottom 0.6s cubic-bezier(0.3, 1.3, 0.5, 1)'
  placeToolbox(on)
  glideTimer = window.setTimeout(() => toolbox?.style.removeProperty('transition'), 650)
}

function placeToolbox(on: boolean) {
  toolbox ??= document.getElementById('ipe-edit-toolbox') ?? undefined
  if (!toolbox || !ipe) return
  if (!on) {
    toolbox.style.removeProperty('right')
    toolbox.style.removeProperty('bottom')
    return
  }
  const box = stageBox()
  // Keep it on screen while the stage is still scrolling into place
  toolbox.style.right = `${window.innerWidth - box.right + 16}px`
  toolbox.style.bottom = `${Math.max(16, window.innerHeight - box.bottom + 16)}px`
}

function placeWindow() {
  if (!view || narrow.value) return
  const box = stageBox()
  const modal = view.modal.get$modal()
  modal.style.position = 'fixed'
  modal.style.transform = 'none'
  modal.style.left = `${box.left + 24}px`
  const top = Math.max(box.top, 80) + 56
  modal.style.top = `${top}px`
  const win = view.modal.get$window()
  // Leave the stage's right edge to the toolbox
  win.style.width = `${box.width - 24 - 88}px`
  win.style.maxHeight = `${Math.min(box.bottom, window.innerHeight) - top - 24}px`
}

/**
 * The window is held inside the stage by `placeWindow`; a drag would move it against that and
 * throw it off screen. Swallow the header's pointerdown before the modal's drag handler sees it
 * (stopImmediatePropagation: when the header itself is the target, both run on the same node).
 */
function pinWindow(modal: any) {
  modal.get$modal().classList.remove('ipe-is-draggable')
  modal
    .get$header()
    .addEventListener('pointerdown', (e: PointerEvent) => e.stopImmediatePropagation(), {
      capture: true,
    })
  // × stays for looks but only wiggles: the window belongs to the demo
  modal.get$header().addEventListener(
    'click',
    (e: MouseEvent) => {
      const close = (e.target as Element).closest('.ipe-modal-modal__close')
      if (!close) return
      e.preventDefault()
      e.stopImmediatePropagation()
      pulse(close, 'spot-nope', 450)
    },
    { capture: true }
  )
  // Cancel, Esc or a save still close it: offer it back. closeWindow clears `view` first, so
  // a window the page itself closes never counts.
  modal.on(modal.Event.Destroy, () => {
    if (view?.modal !== modal) return
    view = undefined
    userClosed.value = true
  })
}

/** Follow the stage until it sticks */
let frame = 0
function onScroll() {
  if (frame || active.value === 0) return
  frame = requestAnimationFrame(() => {
    frame = 0
    placeToolbox(active.value > 0)
    placeWindow()
  })
}

/** The step whose addition still has to be pointed at, once it is on screen */
let pendingFlash = 0
function flash(step: number) {
  pendingFlash = 0
  requestAnimationFrame(() => {
    pulse(ADDED[step - 1]?.(view?.modal.get$window() ?? null))
  })
}
function pulse(el: Element | null | undefined, className = 'spot-new', duration = 1900) {
  if (!el) return
  el.classList.remove(className)
  void (el as HTMLElement).offsetWidth
  el.classList.add(className)
  // A timer, not animationend: reduced motion has no animation to end
  setTimeout(() => el.classList.remove(className), duration)
}

/** Resolves once the window is gone: quick edit treats a closing window as still open */
function closeWindow(): Promise<void> {
  const modal = view?.modal
  view = undefined
  if (!modal) return Promise.resolve()
  return new Promise((resolve) => {
    modal.on(modal.Event.Destroy, () => resolve())
    modal.close()
  })
}

/** On narrow screens the window is full-screen: open it only when asked (`manual`) */
async function reopenWindow(manual = false) {
  userClosed.value = false
  await closeWindow()
  if (!ipe || active.value < WINDOW_FROM || (narrow.value && !manual)) return
  const opened = await (ipe as any).quickEditUI.open({ title: 'Example' })
  if (!opened) return
  if (active.value < WINDOW_FROM) return void opened.modal.close()
  view = opened
  // Full screen on phones: the reader needs × to get back to the page
  if (!narrow.value) pinWindow(opened.modal)
  placeWindow()
  if (pendingFlash) flash(pendingFlash)
}

/** Opening and closing run one after another, however fast the reader scrolls */
let queue = Promise.resolve()
const enqueue = (task: () => Promise<void>) => (queue = queue.then(task, task))
const openWindow = (manual = false) => enqueue(() => reopenWindow(manual))

watch(active, (n, old) => {
  syncPlugins(n)
  pendingFlash = n > old ? n : 0
  // The toolbox needs a moment to unfold
  if (pendingFlash && pendingFlash < WINDOW_FROM) setTimeout(() => flash(n), 500)
  // Step 5 also brings the stage's settings button
  if (n >= SETTINGS_STEP && old < SETTINGS_STEP) void nextTick(() => pulse(settingsBtn.value))
  toolbox ??= document.getElementById('ipe-edit-toolbox') ?? undefined
  if (n > 0 !== old > 0) glideToolbox(n > 0)
  else placeToolbox(n > 0)
  if (n > 0) void whenIpe().then((ipe: any) => ipe.toolbox.toggle(true))
  if (n >= WINDOW_FROM && !narrow.value) void openWindow()
  else if (old >= WINDOW_FROM) void enqueue(closeWindow)
})

/** Another language: reinstall the steps with its text and reopen the window */
watch(lang, () => {
  const n = active.value
  syncPlugins(0)
  syncPlugins(n)
  if (n >= WINDOW_FROM && !narrow.value) void openWindow()
})

const openSettings = () =>
  void (ipe as any)?.preferencesUI.openPlugin('Hello Brick', ['helloBrick'])

let stepObserver: IntersectionObserver | undefined
let inSection = false
let sectionObserver: IntersectionObserver | undefined
onMounted(async () => {
  narrow.value = window.matchMedia('(max-width: 767px)').matches
  ipe = await whenIpe()
  stepObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const i = stepEls.value.indexOf(entry.target as HTMLElement)
        if (!inSection) return
        if (entry.isIntersecting) active.value = i + 1
        // Scrolled back above the first step
        else if (i === 0 && entry.boundingClientRect.top > 0) active.value = 0
      }
    },
    { rootMargin: '-50% 0px -50% 0px' }
  )
  stepEls.value.forEach((el) => stepObserver!.observe(el))
  // The section counts as on screen only while its bottom is below 90% of the viewport: past
  // that the sticky stage starts to scroll away, and the toolbox and window following it end up
  // under the nav bar. Everything is put back before then.
  sectionObserver = new IntersectionObserver(
    ([entry]) => {
      inSection = entry.isIntersecting
      if (!inSection) active.value = 0
      else
        active.value = stepEls.value.filter(
          (el) => el.getBoundingClientRect().top < innerHeight / 2
        ).length
    },
    { rootMargin: '-90% 0px 0px 0px' }
  )
  sectionObserver.observe(root.value!)
  // A saved greeting shows in a freshly opened window
  ipe.on('preferences-ui/saved', () => {
    if (active.value < SETTINGS_STEP || narrow.value) return
    pendingFlash = SETTINGS_STEP
    void openWindow()
  })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onScroll)
  cancelAnimationFrame(frame)
  stepObserver?.disconnect()
  sectionObserver?.disconnect()
  active.value = 0
  syncPlugins(0)
  clearTimeout(glideTimer)
  toolbox?.style.removeProperty('transition')
  placeToolbox(false)
  void enqueue(closeWindow)
})
</script>

<template>
  <div ref="root" class="spot-scrolly">
    <div class="spot-scrolly__steps">
      <div
        v-for="(step, i) in steps"
        :key="i"
        ref="stepEls"
        class="spot-scrolly__step"
        :class="{ 'is-in': active > i, 'is-current': active === i + 1 }"
      >
        <div class="spot-scrolly__label">
          <span class="spot-scrolly__num">{{ i + 1 }}</span>
          <h3>{{ step.title }}</h3>
        </div>
        <p>{{ step.desc }}</p>
        <div class="spot-scrolly__code vp-doc">
          <slot :name="lang === 'en' ? `step${i + 1}-en` : `step${i + 1}`" />
        </div>
        <button
          v-if="narrow && i > 0"
          class="spot-btn spot-btn--small"
          :disabled="active <= i"
          @click="openWindow(true)"
        >
          {{ t.act4.openWindow }}
        </button>
      </div>
    </div>
    <div class="spot-scrolly__aside">
      <div ref="stage" class="spot-scrolly__stage">
        <div class="spot-scrolly__page">
          <div class="spot-scrolly__page-title">Example</div>
          <div class="spot-scrolly__line" style="width: 92%" />
          <div class="spot-scrolly__line" style="width: 78%" />
          <div class="spot-scrolly__line" style="width: 85%" />
          <div class="spot-scrolly__line" style="width: 40%" />
        </div>
        <div class="spot-scrolly__status">
          {{ fill(t.act4.status, { n: active, total: STEPS.length }) }}
        </div>
        <button
          v-if="userClosed && active >= WINDOW_FROM && !narrow"
          class="spot-btn spot-btn--primary spot-scrolly__reopen"
          @click="openWindow(true)"
        >
          {{ t.act4.reopen }}
        </button>
        <button
          v-if="active >= SETTINGS_STEP"
          ref="settingsBtn"
          class="spot-btn spot-btn--small spot-scrolly__settings"
          @click="openSettings"
        >
          {{ t.act4.openSettings }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.spot-scrolly {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  gap: 40px;
  align-items: start;
}
.spot-scrolly__steps {
  padding: 10vh 0 30vh;
}
.spot-scrolly__step {
  min-height: 70vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  opacity: 0.35;
  transition: opacity 0.4s;
}
.spot-scrolly__step.is-current {
  opacity: 1;
}
.spot-scrolly__label {
  display: flex;
  align-items: center;
  gap: 12px;
}
.spot-scrolly__label h3 {
  margin: 0;
  font-family: var(--brick-font-display);
  font-size: 22px;
}
.spot-scrolly__num {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--brick-primary);
  color: var(--brick-on-primary);
  font-weight: 800;
  box-shadow: 0 3px 0 var(--brick-primary-strong);
}
.spot-scrolly__step p {
  margin: 0;
  color: var(--vp-c-text-2);
}
.spot-scrolly__code {
  transform: translateX(-24px);
  opacity: 0;
  transition:
    transform 0.5s cubic-bezier(0.3, 1.4, 0.5, 1),
    opacity 0.4s;
}
.spot-scrolly__step.is-in .spot-scrolly__code {
  transform: none;
  opacity: 1;
}
.spot-scrolly__code :deep(div[class*='language-']) {
  margin: 0;
}

.spot-scrolly__aside {
  position: sticky;
  top: calc(var(--vp-nav-height, 64px) + 24px);
  height: calc(100vh - var(--vp-nav-height, 64px) - 48px);
}
.spot-scrolly__stage {
  position: relative;
  height: 100%;
  border-radius: 16px;
  border: 2px dashed var(--brick-border);
  background: var(--brick-surface);
  overflow: hidden;
}
.spot-scrolly__page {
  padding: 24px;
}
.spot-scrolly__page-title {
  font-family: var(--brick-font-display);
  font-size: 26px;
  font-weight: 800;
  padding-bottom: 8px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--brick-border);
}
.spot-scrolly__line {
  height: 10px;
  border-radius: 5px;
  background: var(--brick-border);
  margin-bottom: 12px;
}
.spot-scrolly__reopen {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}
.spot-scrolly__settings {
  position: absolute;
  top: 16px;
  right: 16px;
}
.spot-scrolly__status {
  position: absolute;
  left: 16px;
  bottom: 16px;
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--brick-bg);
  color: var(--vp-c-text-2);
  font-size: 13px;
}

@media (max-width: 767px) {
  .spot-scrolly {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .spot-scrolly__aside {
    order: -1;
    z-index: 1;
    height: 30vh;
  }
  .spot-scrolly__steps {
    padding: 0 0 20vh;
  }
  .spot-scrolly__step {
    min-height: 60vh;
  }
}
</style>

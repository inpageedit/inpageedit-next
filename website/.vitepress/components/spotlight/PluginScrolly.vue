<script setup lang="ts">
import type { InPageEdit } from '@inpageedit/core'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { whenIpe } from './ipe'

/**
 * "Write a plugin as you scroll": each step's code (a slot, so VitePress highlights it) is a real
 * plugin installed on the docs site's IPE when the step reaches the middle of the screen, and
 * disposed when the reader scrolls back above it. Keep each `apply` identical to the code shown
 * in spotlight/1.0.md.
 */
interface Step {
  title: string
  desc: string
  inject: string[]
  apply(ctx: InPageEdit): void
}
const STEPS: Step[] = [
  {
    title: '往工具盒里加一个按钮',
    desc: '右下角的工具盒多了一块积木，点它会打开示例页的快速编辑。',
    inject: ['toolbox', 'quickEditUI'],
    apply(ctx) {
      ctx.toolbox.addButton({
        id: 'hello-brick',
        icon: '👋',
        tooltip: '打开示例页',
        onClick: () => ctx.quickEditUI.open({ title: 'Example' }),
      })
    },
  },
  {
    title: '往快速编辑窗口里放点东西',
    desc: '窗口留好了插槽（slots），插件往里放内容，不用去翻 DOM。',
    inject: [],
    apply(ctx) {
      ctx.on('quick-edit-ui/opened', ({ slots }) => {
        const tip = document.createElement('p')
        tip.className = 'spot-demo-tip'
        tip.textContent = '👋 这条提示是插件放进来的'
        ctx.mount(slots.notices, tip)
      })
    },
  },
  {
    title: '再加一个选项卡',
    desc: '「字数」选项卡出现在「编辑」旁边。往回滚动，插件被卸载，它加的东西也一起消失。',
    inject: [],
    apply(ctx) {
      ctx.on('quick-edit-ui/opened', (view) => {
        ctx.effect(() =>
          view.addTab({
            name: 'stats',
            label: '字数',
            render(container) {
              container.textContent = `共 ${view.getText().length} 个字符`
            },
          })
        )
      })
    },
  },
]

const root = ref<HTMLElement>()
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
        apply: step.apply,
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
  await closeWindow()
  if (!ipe || active.value < 2 || (narrow.value && !manual)) return
  const opened = await (ipe as any).quickEditUI.open({ title: 'Example' })
  if (!opened) return
  if (active.value < 2) return void opened.modal.close()
  view = opened
  placeWindow()
}

/** Opening and closing run one after another, however fast the reader scrolls */
let queue = Promise.resolve()
const enqueue = (task: () => Promise<void>) => (queue = queue.then(task, task))
const openWindow = (manual = false) => enqueue(() => reopenWindow(manual))

watch(active, (n, old) => {
  syncPlugins(n)
  placeToolbox(n > 0)
  if (n > 0) void whenIpe().then((ipe: any) => ipe.toolbox.toggle(true))
  if (n >= 2 && !narrow.value) void openWindow()
  else if (old >= 2) void enqueue(closeWindow)
})

let stepObserver: IntersectionObserver | undefined
let sectionObserver: IntersectionObserver | undefined
onMounted(async () => {
  narrow.value = window.matchMedia('(max-width: 767px)').matches
  ipe = await whenIpe()
  stepObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const i = stepEls.value.indexOf(entry.target as HTMLElement)
        if (entry.isIntersecting) active.value = i + 1
        // Scrolled back above the first step
        else if (i === 0 && entry.boundingClientRect.top > 0) active.value = 0
      }
    },
    { rootMargin: '-50% 0px -50% 0px' }
  )
  stepEls.value.forEach((el) => stepObserver!.observe(el))
  sectionObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) active.value = 0
  })
  sectionObserver.observe(root.value!)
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
  placeToolbox(false)
  void enqueue(closeWindow)
})
</script>

<template>
  <div ref="root" class="spot-scrolly">
    <div class="spot-scrolly__steps">
      <div
        v-for="(step, i) in STEPS"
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
          <slot :name="`step${i + 1}`" />
        </div>
        <button
          v-if="narrow && i > 0"
          class="spot-btn spot-btn--small"
          :disabled="active <= i"
          @click="openWindow(true)"
        >
          打开窗口看看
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
        <div class="spot-scrolly__status">已安装 {{ active }} / {{ STEPS.length }} 个插件</div>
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

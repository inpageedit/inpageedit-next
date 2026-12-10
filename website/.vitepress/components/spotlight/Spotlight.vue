<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import SpotlightOpening from './SpotlightOpening.vue'
import PluginScrolly from './PluginScrolly.vue'
import { useReveal, whenIpe } from './ipe'
import { initLang, lang, restoreIpeLanguage, setLang, t } from './lang'
import './spotlight.scss'

const root = ref<HTMLElement>()
useReveal(root)
onMounted(initLang)
onBeforeUnmount(restoreIpeLanguage)

/** Run something on the docs site's IPE; its services are typed loosely here */
const withIpe = (run: (ipe: any) => unknown) => () => void whenIpe().then(run)

const openSettings = withIpe((ipe) => ipe.preferencesUI.open())
const openMarket = withIpe((ipe) => ipe.preferencesUI.open('market'))
const openToolbox = withIpe((ipe) => ipe.toolbox.toggle(true))
const openEdit = withIpe((ipe) => ipe.quickEditUI.open({ title: 'Example' }))
const openAnother = withIpe((ipe) => ipe.quickEditUI.open({ title: 'Sandbox' }))

const KEY_COLORS = ['#ff5a5f', '#ffc83d', '#3d8bff', '#2fc46b', '#ff8a3d', '#9b6bff']

/** Look and action of each tool card; the text comes from the copy, in the same order */
const TOOLS = [
  { icon: '📤', color: '#3d8bff', action: withIpe((ipe) => ipe.quickUploadUI.open()) },
  {
    icon: '🔗',
    color: '#2fc46b',
    action: withIpe((ipe) => ipe.quickUsageUI.showBacklinks({ title: 'Example' })),
  },
  {
    icon: '🚚',
    color: '#ff8a3d',
    action: withIpe((ipe) => ipe.quickMoveUI.open({ from: 'Example' })),
  },
  {
    icon: '🔍',
    color: '#9b6bff',
    action: withIpe((ipe) =>
      ipe.quickEditUI.open({ title: 'Example' }).then((view: any) => view?.activateTab('diff'))
    ),
  },
]
const DEV_LINKS = ['/development/', '/development/', '/llms.txt']

const switchLang = () => setLang(lang.value === 'zh' ? 'en' : 'zh')
</script>

<template>
  <div ref="root" class="spotlight" :lang="lang === 'zh' ? 'zh-CN' : 'en'">
    <button class="spot-lang" @click="switchLang">{{ t.langSwitch }}</button>

    <SpotlightOpening />

    <!-- Act 1 -->
    <section id="spotlight-act-1" class="spot-act">
      <div class="spot-act__text" data-reveal>
        <span class="spot-kicker">{{ t.act1.kicker }}</span>
        <h2>{{ t.act1.title }}</h2>
        <p>{{ t.act1.text }}</p>
        <div class="spot-actions">
          <button class="spot-btn spot-btn--primary" @click="openSettings">
            {{ t.act1.settings }}
          </button>
          <button class="spot-btn" @click="openMarket">{{ t.act1.market }}</button>
          <button class="spot-btn" @click="openToolbox">{{ t.act1.toolbox }}</button>
        </div>
      </div>
      <div class="spot-act__visual" data-reveal>
        <div class="spot-board">
          <button v-for="(c, i) in KEY_COLORS" :key="c" class="spot-key" :style="{ '--c': c }">
            {{ t.act1.keys[i] }}
          </button>
        </div>
        <p class="spot-hint">{{ t.act1.hint }}</p>
      </div>
    </section>

    <!-- Act 2 -->
    <section class="spot-act spot-act--flip">
      <div class="spot-act__text" data-reveal>
        <span class="spot-kicker">{{ t.act2.kicker }}</span>
        <h2>{{ t.act2.title }}</h2>
        <ul class="spot-list">
          <li v-for="point in t.act2.points" :key="point">{{ point }}</li>
        </ul>
        <div class="spot-actions">
          <button class="spot-btn spot-btn--primary" @click="openEdit">{{ t.act2.open }}</button>
          <button class="spot-btn" @click="openAnother">{{ t.act2.another }}</button>
        </div>
      </div>
      <div class="spot-act__visual" data-reveal>
        <div class="spot-window">
          <div class="spot-window__head">
            <span>{{ t.act2.windowTitle }}</span
            ><span class="spot-dots" />
          </div>
          <div class="spot-window__tabs">
            <span v-for="(tab, i) in t.act2.tabs" :key="tab" class="spot-tab" :style="{ '--i': i }">
              {{ tab }}
            </span>
          </div>
          <div class="spot-window__body">
            <div class="spot-scrolly-line" style="width: 90%" />
            <div class="spot-scrolly-line" style="width: 70%" />
            <div class="spot-scrolly-line" style="width: 82%" />
          </div>
        </div>
      </div>
    </section>

    <!-- Act 3 -->
    <section class="spot-act spot-act--stack">
      <div class="spot-act__text spot-act__text--center" data-reveal>
        <span class="spot-kicker">{{ t.act3.kicker }}</span>
        <h2>{{ t.act3.title }}</h2>
      </div>
      <div class="spot-tools">
        <button
          v-for="(tool, i) in TOOLS"
          :key="tool.icon"
          class="spot-tool"
          :style="{ '--c': tool.color, '--i': i }"
          data-reveal
          @click="tool.action"
        >
          <span class="spot-tool__icon">{{ tool.icon }}</span>
          <strong>{{ t.act3.tools[i].title }}</strong>
          <span>{{ t.act3.tools[i].text }}</span>
          <span class="spot-tool__go">{{ t.act3.go }}</span>
        </button>
      </div>
    </section>

    <!-- Act 4: wider, so the real quick-edit window on the stage keeps its tab bar on one line -->
    <section class="spot-act spot-act--stack spot-act--wide">
      <div class="spot-act__text spot-act__text--center" data-reveal>
        <span class="spot-kicker">{{ t.act4.kicker }}</span>
        <h2>{{ t.act4.title }}</h2>
        <p>{{ t.act4.text }}</p>
      </div>
      <!-- The code of each step, one slot per language (step1, step1-en…), passed through -->
      <PluginScrolly>
        <template v-for="name in Object.keys($slots)" :key="name" #[name]>
          <slot :name="name" />
        </template>
      </PluginScrolly>
      <div class="spot-dev">
        <a
          v-for="(item, i) in t.act4.dev"
          :key="item.title"
          class="spot-dev__card"
          :href="DEV_LINKS[i]"
          data-reveal
        >
          <strong>{{ item.title }}</strong>
          <span>{{ item.text }}</span>
        </a>
      </div>
    </section>

    <!-- Ending -->
    <section id="spotlight-try" class="spot-act spot-act--stack spot-try">
      <div class="spot-act__text spot-act__text--center" data-reveal>
        <span class="spot-kicker">{{ t.ending.kicker }}</span>
        <h2>{{ t.ending.title }}</h2>
        <p>{{ t.ending.text }}</p>
      </div>
      <div class="spot-try__code vp-doc" data-reveal><slot name="try" /></div>
      <div class="spot-actions spot-actions--center" data-reveal>
        <a
          v-for="(link, i) in t.ending.links"
          :key="link.href"
          class="spot-btn"
          :class="{ 'spot-btn--primary': i === 0 }"
          :href="link.href"
        >
          {{ link.text }}
        </a>
      </div>
    </section>
  </div>
</template>

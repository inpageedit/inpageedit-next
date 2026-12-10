<script setup lang="ts">
import { ref } from 'vue'
import SpotlightOpening from './SpotlightOpening.vue'
import PluginScrolly from './PluginScrolly.vue'
import { useReveal, whenIpe } from './ipe'
import './spotlight.scss'

const root = ref<HTMLElement>()
useReveal(root)

/** Run something on the docs site's IPE; its services are typed loosely here */
const withIpe = (run: (ipe: any) => unknown) => () => void whenIpe().then(run)

const openSettings = withIpe((ipe) => ipe.preferencesUI.open())
const openMarket = withIpe((ipe) => ipe.preferencesUI.open('market'))
const openToolbox = withIpe((ipe) => ipe.toolbox.toggle(true))
const openEdit = withIpe((ipe) => ipe.quickEditUI.open({ title: 'Example' }))
const openAnother = withIpe((ipe) => ipe.quickEditUI.open({ title: 'Sandbox' }))

const TABS = ['编辑', '预览', '差异', '模板', '图片', '链入']

const TOOLS = [
  {
    icon: '📤',
    color: '#3d8bff',
    title: '快速上传',
    text: '一次传一堆文件，每个文件单独改名、写描述、选许可协议；截图直接粘贴进编辑框。',
    action: withIpe((ipe) => ipe.quickUploadUI.open()),
  },
  {
    icon: '🔗',
    color: '#2fc46b',
    title: '使用情况',
    text: '这页用了哪些模板和图片、谁链接了它、谁嵌入了它，在快速编辑里切个选项卡就能看。',
    action: withIpe((ipe) => ipe.quickUsageUI.showBacklinks({ title: 'Example' })),
  },
  {
    icon: '🚚',
    color: '#ff8a3d',
    title: '快速移动',
    text: '讨论页和子页面默认一起搬，和 MediaWiki 的移动页面表单一样。',
    action: withIpe((ipe) => ipe.quickMoveUI.open({ from: 'Example' })),
  },
  {
    icon: '🔍',
    color: '#9b6bff',
    title: '快速差异',
    text: '不用跳页面就能看差异；IP、导入的用户和被删除的修订信息都按 MediaWiki 的样子显示。',
    action: withIpe((ipe) =>
      ipe.quickEditUI.open({ title: 'Example' }).then((view: any) => view?.activateTab('diff'))
    ),
  },
]

const DEV = [
  {
    title: '在线上 wiki 里热更新',
    text: '本地起一个开发服务器，加载进任意装了 IPE 1.0 的 wiki。改一行代码，只有这个插件被替换，不用刷新页面。',
    link: '/development/',
  },
  {
    title: '插件发到 npm',
    text: '用 TypeScript 写、打包、发布，放进自己的注册表，用户在插件商店里一键安装。',
    link: '/development/',
  },
  {
    title: '让编程助手来写',
    text: 'IPE 给编程助手准备了 skills 和 llms.txt，让它先读一遍，写出来的就是 1.0 的写法。',
    link: '/llms.txt',
  },
]
</script>

<template>
  <div ref="root" class="spotlight">
    <SpotlightOpening />

    <!-- Act 1 -->
    <section id="spotlight-act-1" class="spot-act">
      <div class="spot-act__text" data-reveal>
        <span class="spot-kicker">第一幕</span>
        <h2>可爱积木风，整个换新</h2>
        <p>
          厚边按钮按下去会下沉，边角圆润，颜色鲜亮，整个界面像一盒刚拆封的积木。设置面板和插件商店也一起重做了：插件的设置收进各自的齿轮里，被站点锁定的设置会告诉你是谁锁的。
        </p>
        <div class="spot-actions">
          <button class="spot-btn spot-btn--primary" @click="openSettings">打开设置面板</button>
          <button class="spot-btn" @click="openMarket">逛逛插件商店</button>
          <button class="spot-btn" @click="openToolbox">展开工具盒</button>
        </div>
      </div>
      <div class="spot-act__visual" data-reveal>
        <div class="spot-board">
          <button
            v-for="(c, i) in ['#ff5a5f', '#ffc83d', '#3d8bff', '#2fc46b', '#ff8a3d', '#9b6bff']"
            :key="c"
            class="spot-key"
            :style="{ '--c': c }"
          >
            {{ ['编辑', '预览', '差异', '移动', '上传', '设置'][i] }}
          </button>
        </div>
        <p class="spot-hint">按一下试试，会下沉的哦</p>
      </div>
    </section>

    <!-- Act 2 -->
    <section class="spot-act spot-act--flip">
      <div class="spot-act__text" data-reveal>
        <span class="spot-kicker">第二幕</span>
        <h2>快速编辑，换了个新窗口</h2>
        <ul class="spot-list">
          <li>窗口可以拖着走，也能同时开好几个，并排对照着改</li>
          <li>编辑、预览、差异、模板、图片、链入，选项卡一键切换</li>
          <li>手机上自动全屏，拇指也好按</li>
        </ul>
        <div class="spot-actions">
          <button class="spot-btn spot-btn--primary" @click="openEdit">打开快速编辑</button>
          <button class="spot-btn" @click="openAnother">再开一个</button>
        </div>
      </div>
      <div class="spot-act__visual" data-reveal>
        <div class="spot-window">
          <div class="spot-window__head"><span>编辑：Example</span><span class="spot-dots" /></div>
          <div class="spot-window__tabs">
            <span v-for="(tab, i) in TABS" :key="tab" class="spot-tab" :style="{ '--i': i }">{{
              tab
            }}</span>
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
        <span class="spot-kicker">第三幕</span>
        <h2>顺手的工具，一块块补齐</h2>
      </div>
      <div class="spot-tools">
        <button
          v-for="(tool, i) in TOOLS"
          :key="tool.title"
          class="spot-tool"
          :style="{ '--c': tool.color, '--i': i }"
          data-reveal
          @click="tool.action"
        >
          <span class="spot-tool__icon">{{ tool.icon }}</span>
          <strong>{{ tool.title }}</strong>
          <span>{{ tool.text }}</span>
          <span class="spot-tool__go">试一试 →</span>
        </button>
      </div>
    </section>

    <!-- Act 4: wider, so the real quick-edit window on the stage keeps its tab bar on one line -->
    <section class="spot-act spot-act--stack spot-act--wide">
      <div class="spot-act__text spot-act__text--center" data-reveal>
        <span class="spot-kicker">第四幕</span>
        <h2>写插件，像搭积木一样</h2>
        <p>
          往下滚，左边的代码会一段段装进这个页面里正在运行的 IPE；往回滚，它们又会被干净地拆掉。
        </p>
      </div>
      <PluginScrolly>
        <template #step1><slot name="step1" /></template>
        <template #step2><slot name="step2" /></template>
        <template #step3><slot name="step3" /></template>
      </PluginScrolly>
      <div class="spot-dev">
        <a
          v-for="item in DEV"
          :key="item.title"
          class="spot-dev__card"
          :href="item.link"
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
        <span class="spot-kicker">抢先体验</span>
        <h2>现在就把 1.0 装上</h2>
        <p>1.0 正在候选版本阶段。把下面这段放进你的 <code>Special:MyPage/common.js</code>：</p>
      </div>
      <div class="spot-try__code vp-doc" data-reveal><slot name="try" /></div>
      <div class="spot-actions spot-actions--center" data-reveal>
        <a class="spot-btn spot-btn--primary" href="/guide/v1">读 1.0 预告</a>
        <a class="spot-btn" href="/guide/migration-1.0">用户迁移指南</a>
        <a class="spot-btn" href="/development/migration-1.0">开发者迁移指南</a>
      </div>
    </section>
  </div>
</template>

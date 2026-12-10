<script setup lang="ts">
import { withBase } from 'vitepress'

const COLORS = ['#ff5a5f', '#ffc83d', '#3d8bff', '#2fc46b']
</script>

<template>
  <a class="spot-entry" :href="withBase('/spotlight/1.0')">
    <span class="spot-entry__bricks" aria-hidden="true">
      <span
        v-for="(c, i) in COLORS"
        :key="c"
        class="spot-entry__brick"
        :style="{ '--c': c, '--i': i }"
      />
    </span>
    <span class="spot-entry__text">
      <strong>InPageEdit 1.0 专题上线</strong>
      <span>推倒重来，用积木拼出你的编辑器：新界面、新窗口、新工具，还能边滚边写插件。</span>
    </span>
    <span class="spot-entry__go">进入专题 →</span>
  </a>
</template>

<style scoped>
.spot-entry {
  display: flex;
  align-items: center;
  gap: 20px;
  margin: 16px 0;
  padding: 16px 20px;
  border-radius: 16px;
  border: 2px solid var(--brick-primary);
  background: var(--brick-primary-soft);
  box-shadow: 0 5px 0 var(--brick-primary-strong);
  color: var(--brick-text) !important;
  text-decoration: none !important;
  transition:
    transform 0.08s,
    box-shadow 0.08s;
}
.spot-entry:active {
  transform: translateY(5px);
  box-shadow: 0 0 0 var(--brick-primary-strong);
}
.spot-entry__bricks {
  flex: none;
  display: grid;
  grid-template-columns: repeat(2, 22px);
  gap: 3px;
}
.spot-entry__brick {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--c);
  box-shadow: 0 3px 0 color-mix(in srgb, var(--c) 65%, #000);
  animation: spot-entry-hop 2.4s calc(var(--i) * 0.15s) ease-in-out infinite;
}
.spot-entry__text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.6;
}
.spot-entry__text strong {
  font-family: var(--brick-font-display);
  font-size: 17px;
}
.spot-entry__text span {
  color: var(--vp-c-text-2);
  font-size: 14px;
}
.spot-entry__go {
  flex: none;
  padding: 6px 16px;
  border-radius: 999px;
  background: var(--brick-primary);
  color: var(--brick-on-primary);
  font-weight: 800;
  font-size: 14px;
  box-shadow: 0 3px 0 var(--brick-primary-strong);
}
@keyframes spot-entry-hop {
  0%,
  60%,
  100% {
    transform: none;
  }
  70% {
    transform: translateY(-6px);
  }
}
@media (max-width: 640px) {
  .spot-entry__go {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spot-entry__brick {
    animation: none;
  }
}
</style>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'

const el = ref<HTMLElement>()
let observer: ResizeObserver | undefined

// The default theme offsets its fixed navbar, sidebar and content by --vp-layout-top-height.
// The banner wraps on narrow screens, so its real height is measured; style.scss holds the
// pre-hydration fallback.
const setHeight = () => {
  if (!el.value) return
  document.documentElement.style.setProperty('--vp-layout-top-height', `${el.value.offsetHeight}px`)
}

onMounted(() => {
  setHeight()
  observer = new ResizeObserver(setHeight)
  if (el.value) observer.observe(el.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  document.documentElement.style.removeProperty('--vp-layout-top-height')
})
</script>

<template>
  <div ref="el" class="version-banner">
    本站是 InPageEdit 1.0（预发布）的文档，当前稳定版为 0.19：
    <a
      href="https://github.com/inpageedit/inpageedit-next/tree/v0.x/website"
      target="_blank"
      rel="noreferrer"
      >0.19 文档</a
    >
    ·
    <a :href="withBase('/guide/v1')">1.0 预告</a>
  </div>
</template>

<style scoped>
.version-banner {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: calc(var(--vp-z-index-nav) + 1);
  padding: 6px 16px;
  text-align: center;
  font-size: 13px;
  line-height: 20px;
  color: var(--vp-c-text-1);
  /* The soft brand color is translucent: lay it over the page background so content scrolling
     underneath does not show through */
  background: linear-gradient(var(--vp-c-brand-soft), var(--vp-c-brand-soft)), var(--vp-c-bg);
  border-bottom: 1px solid var(--vp-c-divider);
}

.version-banner a {
  font-weight: 500;
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.version-banner a:hover {
  color: var(--vp-c-brand-2);
}
</style>

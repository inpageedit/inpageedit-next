<script setup lang="ts">
import { withBase } from 'vitepress'

/** Tabler outline icons (MIT) of the real toolbox's buttons */
const BUTTONS = [
  {
    c: '#3d8bff',
    d: 'M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4M13.5 6.5l4 4',
    dir: 'up',
    n: 1,
  },
  {
    c: '#3fb6cf',
    d: 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6',
    dir: 'up',
    n: 2,
  },
  {
    c: '#f0652f',
    d: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 9l5 -5l5 5M12 4l0 12',
    dir: 'left',
    n: 1,
  },
  {
    c: '#f4b92e',
    d: 'M12 3l8 4.5v9l-8 4.5l-8 -4.5v-9zM12 12l8 -4.5M12 12v9M12 12l-8 -4.5',
    dir: 'left',
    n: 2,
  },
]
</script>

<template>
  <a class="spot-entry" :href="withBase('/spotlight/1.0')">
    <span class="spot-entry__toolbox" aria-hidden="true">
      <span
        v-for="(b, i) in BUTTONS"
        :key="i"
        class="spot-entry__btn"
        :class="`is-${b.dir}`"
        :style="{ '--c': b.c, '--n': b.n, '--i': i }"
      >
        <svg viewBox="0 0 24 24"><path :d="b.d" /></svg>
      </span>
      <span class="spot-entry__toggle">
        <svg viewBox="0 0 24 24"><path d="M12 5l0 14M5 12l14 0" /></svg>
      </span>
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
/* A mini toolbox that keeps opening and closing, as the real one does in the corner */
.spot-entry__toolbox {
  --b: 24px;
  --step: 28px;
  position: relative;
  flex: none;
  width: calc(var(--b) + var(--step) * 2 + 8px);
  height: calc(var(--b) + var(--step) * 2 + 8px);
}
.spot-entry__toggle,
.spot-entry__btn {
  position: absolute;
  right: 0;
  bottom: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
}
.spot-entry__toggle {
  --c: #3f45b5;
  width: calc(var(--b) + 6px);
  height: calc(var(--b) + 6px);
  right: -3px;
  bottom: -3px;
  background: var(--c);
  box-shadow: 0 3px 0 color-mix(in srgb, var(--c) 65%, #000);
  animation: spot-entry-toggle 3.2s ease-in-out infinite;
}
.spot-entry__btn {
  width: var(--b);
  height: var(--b);
  background: var(--c);
  box-shadow: 0 2px 0 color-mix(in srgb, var(--c) 65%, #000);
  animation: spot-entry-up 3.2s calc(var(--i) * 60ms) cubic-bezier(0.3, 1.5, 0.5, 1) infinite;
}
.spot-entry__btn.is-left {
  animation-name: spot-entry-left;
}
.spot-entry svg {
  width: 62%;
  height: 62%;
  fill: none;
  stroke: #fff;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@keyframes spot-entry-toggle {
  0%,
  10%,
  80%,
  100% {
    transform: none;
  }
  20%,
  70% {
    transform: rotate(135deg);
  }
}
@keyframes spot-entry-up {
  0%,
  10%,
  85%,
  100% {
    transform: scale(0.3);
    opacity: 0;
  }
  25%,
  70% {
    transform: translateY(calc(var(--n) * var(--step) * -1));
    opacity: 1;
  }
}
@keyframes spot-entry-left {
  0%,
  10%,
  85%,
  100% {
    transform: scale(0.3);
    opacity: 0;
  }
  25%,
  70% {
    transform: translateX(calc(var(--n) * var(--step) * -1));
    opacity: 1;
  }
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
@media (max-width: 640px) {
  .spot-entry__go {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .spot-entry__toggle,
  .spot-entry__btn {
    animation: none;
  }
  /* Shown open */
  .spot-entry__btn.is-up {
    transform: translateY(calc(var(--n) * var(--step) * -1));
  }
  .spot-entry__btn.is-left {
    transform: translateX(calc(var(--n) * var(--step) * -1));
  }
}
</style>

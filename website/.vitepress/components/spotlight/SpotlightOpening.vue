<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import OldWindow from './OldWindow.vue'
import { reducedMotion } from './ipe'
import { t } from './lang'

/**
 * old → crack → fall → build → done: the 0.19 window splits into bricks that fall away, then new
 * bricks drop in and stack into "1.0".
 */
type Phase = 'old' | 'crack' | 'fall' | 'build' | 'done'
const phase = ref<Phase>('old')

const COLS = 6
const ROWS = 4
/** Deterministic jitter, so server and client render the same pieces */
const jitter = (i: number, salt: number) => (Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453) % 1
const pieces = Array.from({ length: COLS * ROWS }, (_, i) => {
  const col = i % COLS
  const row = Math.floor(i / COLS)
  const cx = (col + 0.5) / COLS - 0.5
  const cy = (row + 0.5) / ROWS - 0.5
  return {
    clip: `inset(${(row / ROWS) * 100}% ${100 - ((col + 1) / COLS) * 100}% ${100 - ((row + 1) / ROWS) * 100}% ${(col / COLS) * 100}% round 6px)`,
    style: {
      '--gx': `${cx * 18}px`,
      '--gy': `${cy * 18}px`,
      '--fx': `${cx * 260 + jitter(i, 1) * 90}px`,
      '--fr': `${jitter(i, 2) * 160}deg`,
      '--fd': `${(ROWS - 1 - row) * 60 + Math.abs(jitter(i, 3)) * 140}ms`,
    },
  }
})

/** "1.0" on an 8 × 5 grid */
const GLYPH = ['.X...XXX', 'XX...X.X', '.X...X.X', '.X...X.X', '.X.X.XXX']
const COLORS = ['#ff5a5f', '#ffc83d', '#3d8bff', '#2fc46b', '#ff8a3d', '#9b6bff']
const bricks = GLYPH.flatMap((line, row) =>
  [...line].flatMap((cell, col) =>
    cell === 'X'
      ? [
          {
            key: `${row}-${col}`,
            style: {
              gridRow: row + 1,
              gridColumn: col + 1,
              '--c': COLORS[(row * 3 + col * 5) % COLORS.length],
              // Bottom rows land first, as if stacked by hand
              '--d': `${(GLYPH.length - 1 - row) * 140 + col * 35}ms`,
            },
          },
        ]
      : []
  )
)

let timers: number[] = []
function play() {
  timers.forEach(clearTimeout)
  timers = []
  if (reducedMotion()) {
    phase.value = 'done'
    return
  }
  phase.value = 'old'
  const at = (ms: number, next: Phase) =>
    timers.push(window.setTimeout(() => (phase.value = next), ms))
  at(1300, 'crack')
  at(1900, 'fall')
  at(2900, 'build')
  at(4500, 'done')
}
onMounted(play)
onBeforeUnmount(() => timers.forEach(clearTimeout))

const scrollDown = () =>
  document.getElementById('spotlight-act-1')?.scrollIntoView({ behavior: 'smooth' })
</script>

<template>
  <section class="spot-opening" :class="`is-${phase}`">
    <div class="spot-opening__stage">
      <div
        v-if="phase === 'old' || phase === 'crack' || phase === 'fall'"
        class="spot-opening__old"
      >
        <!-- Whole until it cracks: clipped pieces leave hairline seams -->
        <OldWindow v-if="phase === 'old'" />
        <template v-else>
          <div
            v-for="(piece, i) in pieces"
            :key="i"
            class="spot-opening__piece"
            :style="[piece.style, { clipPath: piece.clip }]"
          >
            <OldWindow />
          </div>
        </template>
        <span class="spot-opening__caption">InPageEdit 0.19</span>
      </div>
      <div
        v-if="phase === 'build' || phase === 'done'"
        class="spot-opening__glyph"
        aria-label="1.0"
      >
        <span v-for="brick in bricks" :key="brick.key" class="spot-brick" :style="brick.style" />
      </div>
    </div>

    <div class="spot-opening__copy">
      <span class="spot-badge">{{ t.opening.badge }}</span>
      <h1 class="spot-opening__title">InPageEdit <em>1.0</em></h1>
      <p class="spot-opening__slogan">{{ t.opening.slogan }}</p>
      <div class="spot-actions">
        <button class="spot-btn spot-btn--primary" @click="scrollDown">
          {{ t.opening.explore }}
        </button>
        <a class="spot-btn" href="#spotlight-try">{{ t.opening.tryCanary }}</a>
        <button class="spot-btn spot-btn--ghost" :disabled="phase !== 'done'" @click="play">
          {{ t.opening.replay }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.spot-opening {
  min-height: calc(100vh - var(--vp-nav-height, 64px));
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 28px;
  padding: 24px 24px 48px;
  overflow: hidden;
}
.spot-opening__stage {
  position: relative;
  width: min(440px, 88vw);
  aspect-ratio: 16 / 11;
  display: grid;
  place-items: center;
}

/* ---- the 0.19 window and its pieces ---- */
.spot-opening__old {
  position: absolute;
  inset: 0;
}
.spot-opening__piece {
  position: absolute;
  inset: 0;
  transition:
    transform 0.45s cubic-bezier(0.3, 1.6, 0.5, 1),
    filter 0.45s;
}
.is-old .spot-opening__old {
  animation: spot-wobble 1.3s ease-in-out;
}
.is-crack .spot-opening__piece {
  transform: translate(var(--gx), var(--gy));
  filter: drop-shadow(0 3px 0 rgba(0, 0, 0, 0.25));
}
.is-fall .spot-opening__piece {
  transform: translate(var(--gx), var(--gy));
  animation: spot-fall 0.9s cubic-bezier(0.55, 0, 0.9, 0.4) var(--fd) forwards;
}
.spot-opening__caption {
  position: absolute;
  left: 50%;
  bottom: -36px;
  transform: translateX(-50%);
  color: var(--vp-c-text-2);
  font-size: 13px;
  white-space: nowrap;
  transition: opacity 0.3s;
}
.is-crack .spot-opening__caption,
.is-fall .spot-opening__caption {
  opacity: 0;
}

@keyframes spot-wobble {
  0%,
  60%,
  100% {
    transform: none;
  }
  70% {
    transform: rotate(-1.2deg);
  }
  80% {
    transform: rotate(1.2deg);
  }
  90% {
    transform: rotate(-0.6deg);
  }
}
@keyframes spot-fall {
  to {
    transform: translate(var(--fx), 120vh) rotate(var(--fr));
  }
}

/* ---- "1.0" in bricks ---- */
.spot-opening__glyph {
  --s: clamp(28px, 8vw, 46px);
  display: grid;
  grid-template-columns: repeat(8, var(--s));
  grid-template-rows: repeat(5, var(--s));
  gap: calc(var(--s) * 0.08);
}
.spot-opening__glyph .spot-brick {
  width: var(--s);
  height: var(--s);
  animation: spot-drop 0.7s cubic-bezier(0.3, 0, 0.4, 1) var(--d) both;
}
.is-done .spot-opening__glyph .spot-brick {
  animation: none;
}
@keyframes spot-drop {
  0% {
    transform: translateY(-110vh);
  }
  70% {
    transform: translateY(0) scale(1.08, 0.86);
  }
  85% {
    transform: translateY(-6%) scale(0.96, 1.04);
  }
  100% {
    transform: none;
  }
}

/* ---- copy ---- */
.spot-opening__copy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
  transition:
    opacity 0.5s,
    transform 0.5s;
}
.spot-opening:not(.is-done) .spot-opening__copy {
  opacity: 0;
  transform: translateY(16px);
}
.spot-opening__title {
  margin: 0;
  font-family: var(--brick-font-display);
  font-size: clamp(40px, 8vw, 72px);
  font-weight: 900;
  line-height: 1.1;
  letter-spacing: -0.02em;
}
.spot-opening__title em {
  font-style: normal;
  color: var(--brick-primary);
}
.spot-opening__slogan {
  margin: 0;
  font-size: clamp(17px, 3vw, 22px);
  color: var(--vp-c-text-2);
}
</style>

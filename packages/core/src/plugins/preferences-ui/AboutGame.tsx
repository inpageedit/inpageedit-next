import { createSignal, onCleanup, Show } from 'solid-js'
import './AboutGame.scss'

type Translate = (key: string, params?: Record<string, unknown>) => string

/**
 * Prompts by tier; every four rounds the tier goes up. Language-neutral on purpose: wiki terms
 * and wikitext read the same in every UI language.
 */
const TIERS = [
  [
    'revert',
    'sandbox',
    'Main Page',
    'watchlist',
    'talk page',
    'rollback',
    'minor edit',
    'edit summary',
    'user page',
    'template',
  ],
  [
    '[[Main Page]]',
    "'''bold'''",
    "''italic''",
    '~~~~',
    '{{Notice}}',
    '== Heading ==',
    '<ref>citation</ref>',
    '#REDIRECT [[Sandbox]]',
  ],
  [
    '{{Notice|text=Hello}}',
    '[[File:Example.png|thumb|200px]]',
    '{{#if:{{{1|}}}|yes|no}}',
    '<nowiki>{{not a template}}</nowiki>',
    '{{subst:Welcome|~~~~}}',
    '[[Category:Pages with too many braces]]',
  ],
  [
    '{{{{{{{{{{{{1}}}}}}}}}}}}',
    '{{{{{|safesubst:}}}#if:{{{1|}}}|{{{{{1}}}}}}}',
    '{{#invoke:String|sub|{{{{{{1}}}}}}|1|{{#expr:2*{{{n|1}}}}}}}',
    '{{#switch:{{{{{{x}}}}}}|#default={{!}}{{!}}}}',
    '[[{{{{{1}}}}}|{{#tag:ref|{{{{{2}}}}}}}]]',
    '{{#if:{{#if:{{#if:{{{1|}}}|a}}|b}}|c|{{{{{d}}}}}}}',
  ],
]
const ROUNDS_PER_TIER = 4
/** From this tier on, the input shakes with every keystroke */
const SHAKY_TIER = 2
/** Typing rate (chars per second) over the recent keystrokes that sets the input on fire */
const FIRE_CPS = 7
/** Keystrokes older than this no longer count toward the rate */
const FIRE_WINDOW = 1500
/** A rate needs a few keystrokes before it means anything */
const FIRE_MIN_KEYS = 4
const DONE_MS = 380
const REASONS = 6
const EXPIRIES = 5
/** Seconds per prompt: a base plus a little per character */
const timeFor = (text: string) => 3 + text.length * 0.35

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

/** Look-alikes for the sabotage typo; anything else becomes a random letter */
const LOOKALIKE: Record<string, string> = {
  '{': '[',
  '}': ']',
  '[': '{',
  ']': '}',
  '|': 'l',
  l: '1',
  '1': 'l',
  o: '0',
  '0': 'o',
  i: 'l',
  e: 'a',
  a: 'e',
  m: 'n',
  n: 'm',
}
/** From this tier on, prompts may carry a typo, a dropped character or two swapped neighbours */
const SABOTAGE_TIER = 2

/** Mess the prompt up once: a typo, a dropped character or two swapped neighbours */
const sabotageOnce = (text: string) => {
  const at = Math.floor(Math.random() * (text.length - 1))
  const kind = Math.floor(Math.random() * 3)
  if (kind === 0) {
    const c = text[at]
    const typo = LOOKALIKE[c] ?? String.fromCharCode(97 + Math.floor(Math.random() * 26))
    return text.slice(0, at) + typo + text.slice(at + 1)
  }
  if (kind === 1) return text.slice(0, at) + text.slice(at + 1)
  return text.slice(0, at) + text[at + 1] + text[at] + text.slice(at + 2)
}
/** Late tiers play dirty: tier 3 sometimes, the brace tier always, sometimes twice */
const sabotage = (text: string, tier: number) => {
  if (tier < SABOTAGE_TIER) return text
  const times = tier === SABOTAGE_TIER ? (Math.random() < 0.5 ? 1 : 0) : Math.random() < 0.5 ? 2 : 1
  let out = text
  for (let i = 0; i < times; i++) out = sabotageOnce(out)
  // A swap of two equal characters changes nothing; try once more
  return out === text && times > 0 ? sabotageOnce(text) : out
}
const tierOf = (round: number) => Math.min(Math.floor(round / ROUNDS_PER_TIER), TIERS.length - 1)
/** Length of the prefix of `typed` that matches `target` */
const matchLength = (typed: string, target: string) => {
  let i = 0
  while (i < typed.length && i < target.length && typed[i] === target[i]) i++
  return i
}

/**
 * The about tab's easter egg: a typing game. The clock starts on the first keystroke; a prompt
 * typed in full flashes a tick and moves on by itself. Prompts climb from plain words to absurdly
 * nested wikitext. Typos cost nothing but time; running out of time gets you blocked.
 *
 * Signals are only written from event handlers and timers: Solid 2 rejects writes in the
 * component body, so every signal starts at round one's values.
 */
export function AboutGame(props: { t: Translate }) {
  const t = props.t
  const first = pick(TIERS[0])
  const [round, setRound] = createSignal(0)
  const [score, setScore] = createSignal(0)
  const [target, setTarget] = createSignal(first)
  const [typed, setTyped] = createSignal('')
  const [started, setStarted] = createSignal(false)
  const [deadline, setDeadline] = createSignal(0)
  const [now, setNow] = createSignal(0)
  const [done, setDone] = createSignal(false)
  const [blocked, setBlocked] = createSignal<{ reason: number; expiry: number }>()
  const [jolt, setJolt] = createSignal(0)
  const [onFire, setOnFire] = createSignal(false)

  let input: HTMLInputElement | undefined
  let fx: HTMLDivElement | undefined
  let timer = 0
  let coolDown = 0
  let keyTimes: number[] = []

  const tier = () => tierOf(round())
  const total = () => timeFor(target()) * 1000
  const left = () => (started() ? Math.max(deadline() - now(), 0) : total())
  const matched = () => matchLength(typed(), target())
  const wrong = () => typed().length > matched()

  const stopTimer = () => clearInterval(timer)
  const runTimer = () => {
    stopTimer()
    timer = window.setInterval(() => {
      const at = performance.now()
      setNow(at)
      if (!done() && at >= deadline()) block()
    }, 100)
  }
  onCleanup(() => {
    stopTimer()
    clearTimeout(coolDown)
  })

  const showPrompt = (r: number) => {
    const list = TIERS[tierOf(r)]
    const fresh = list.filter((x) => x !== target())
    const text = sabotage(pick(fresh.length ? fresh : list), tierOf(r))
    setTarget(text)
    setTyped('')
    if (input) input.value = ''
    const at = performance.now()
    setNow(at)
    setDeadline(at + timeFor(text) * 1000)
  }

  const block = () => {
    stopTimer()
    setOnFire(false)
    setBlocked({
      reason: Math.floor(Math.random() * REASONS),
      expiry: Math.floor(Math.random() * EXPIRIES),
    })
  }

  const burn = (count: number) => {
    if (!fx || !input) return
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span')
      el.className = 'ipe-about-game__flame'
      el.textContent = '🔥'
      el.style.left = `${Math.random() * input.offsetWidth}px`
      el.style.top = `${input.offsetHeight / 2}px`
      el.style.fontSize = `${14 + Math.random() * 14}px`
      el.style.setProperty('--drift', `${Math.round(Math.random() * 40 - 20)}px`)
      el.addEventListener('animationend', () => el.remove())
      fx.append(el)
    }
  }

  const onInput = (value: string) => {
    if (blocked() || done()) return
    const goal = target()
    setTyped(value)
    if (!started()) {
      const at = performance.now()
      setStarted(true)
      setNow(at)
      setDeadline(at + timeFor(goal) * 1000)
      runTimer()
    }

    // Speed: a run of fast keystrokes sets the box on fire; a pause puts it out
    const at = performance.now()
    keyTimes = [...keyTimes.filter((x) => at - x < FIRE_WINDOW), at]
    const span = (at - keyTimes[0]) / 1000
    const hot = keyTimes.length >= FIRE_MIN_KEYS && (keyTimes.length - 1) / span >= FIRE_CPS
    setOnFire(hot)
    if (hot) burn(2)
    clearTimeout(coolDown)
    coolDown = window.setTimeout(() => setOnFire(false), 500)

    if (tierOf(round()) >= SHAKY_TIER) setJolt((n) => n + 1)

    if (value === goal) {
      setDone(true)
      setScore((s) => s + goal.length)
      const r = round() + 1
      setTimeout(() => {
        if (blocked()) return
        setDone(false)
        setRound(r)
        showPrompt(r)
      }, DONE_MS)
    }
  }

  /** "Appeal": a fresh game, clock waiting for the first keystroke again */
  const restart = () => {
    stopTimer()
    keyTimes = []
    setBlocked(undefined)
    setStarted(false)
    setDone(false)
    setOnFire(false)
    setRound(0)
    setScore(0)
    setJolt(0)
    showPrompt(0)
    setTimeout(() => input?.focus())
  }

  setTimeout(() => input?.focus())

  return (
    <div class="ipe-about-game">
      <div class="ipe-about-game__bar">
        <strong>{t('game.title')}</strong>
        <span class="ipe-about-game__stats">
          {t('game.round', { n: round() + 1 })} · {t('game.score', { n: score() })}
        </span>
      </div>
      <div class="ipe-about-game__card">
        <Show
          when={!blocked()}
          fallback={
            <div class="ipe-about-game__blocked" role="alert">
              <strong>🔨 {t('game.blocked')}</strong>
              <span>{t('game.reason', { reason: t(`game.reasons.${blocked()?.reason}`) })}</span>
              <span>{t('game.expiry', { expiry: t(`game.expiries.${blocked()?.expiry}`) })}</span>
              <span class="ipe-about-game__final">{t('game.final', { n: score() })}</span>
              <button type="button" class="ipe-modal-btn ipe-is-primary" onClick={restart}>
                {t('game.appeal')}
              </button>
            </div>
          }
        >
          <div class={['ipe-about-game__timer', { 'ipe-is-waiting': !started() }]}>
            <span style={{ width: `${(left() / total()) * 100}%` }} />
          </div>
          <div class={['ipe-about-game__prompt', `ipe-is-tier-${tier()}`]}>
            <span class="ipe-is-ok">{target().slice(0, matched())}</span>
            <Show when={wrong()}>
              <span class="ipe-is-bad">{target()[matched()] ?? '⏎'}</span>
            </Show>
            <span>{target().slice(matched() + (wrong() ? 1 : 0))}</span>
          </div>
          <div class="ipe-about-game__field">
            <input
              ref={(el) => (input = el)}
              class={[
                'ipe-about-game__input',
                `ipe-is-tier-${tier()}`,
                // Two keyframe names, alternated, so every keystroke replays the shake
                jolt() > 0 && `ipe-is-jolt-${jolt() % 2 ? 'a' : 'b'}`,
                { 'ipe-is-on-fire': onFire(), 'ipe-is-done': done() },
              ]}
              type="text"
              aria-label={target()}
              spellcheck={false}
              autocomplete="off"
              autocapitalize="off"
              readonly={done()}
              placeholder={t('game.placeholder')}
              onInput={(e) => onInput(e.currentTarget.value)}
              onKeyDown={(e) => {
                // Enter does nothing here; keep it from reaching the modal
                if (e.key === 'Enter') {
                  e.preventDefault()
                  e.stopPropagation()
                }
              }}
            />
            <Show when={done()}>
              <span class="ipe-about-game__tick" aria-hidden="true">
                ✓
              </span>
            </Show>
            <div class="ipe-about-game__fx" ref={(el) => (fx = el)} aria-hidden="true" />
          </div>
        </Show>
      </div>
      <p class="ipe-about-game__hint">{t('game.hint')}</p>
    </div>
  )
}

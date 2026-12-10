import { computed, ref } from 'vue'
import { COPY, type Lang } from './copy'
import { whenIpe } from './ipe'

const STORAGE_KEY = 'spotlight-lang'

/** English on the server; the client picks the reader's language after hydration */
export const lang = ref<Lang>('en')
export const t = computed(() => COPY[lang.value])

/** The demo IPE's language before the page switched it */
let ipeLanguage: string | undefined

/**
 * `?lang=` (a shareable link) wins over the last choice, which wins over the browser: Chinese
 * when its first preferred language is any zh (`zh`, `zh-CN`, `zh-TW`…), English otherwise
 */
export function initLang() {
  const query = new URLSearchParams(location.search).get('lang')
  const stored = localStorage.getItem(STORAGE_KEY)
  const pick = query ?? stored ?? (navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en')
  setLang(pick === 'zh' ? 'zh' : 'en', false)
}

export function setLang(next: Lang, remember = true) {
  lang.value = next
  if (remember) {
    localStorage.setItem(STORAGE_KEY, next)
    const url = new URL(location.href)
    url.searchParams.set('lang', next)
    history.replaceState(history.state, '', url)
  }
  // The real windows the page opens speak the page's language too. setLanguage does not touch
  // the visitor's saved preference.
  void whenIpe().then((ctx) => {
    ipeLanguage ??= ctx.i18n.language
    void ctx.i18n.setLanguage(next === 'en' ? 'en' : ipeLanguage)
  })
}

/** Leaving the page: hand the demo IPE its own language back */
export function restoreIpeLanguage() {
  if (ipeLanguage === undefined) return
  const previous = ipeLanguage
  ipeLanguage = undefined
  void whenIpe().then((ctx) => ctx.i18n.setLanguage(previous))
}

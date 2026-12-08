/**
 * Web-autoloader entry point
 *
 * For forward compatibility, do not change the file name
 * If you are building a library, please use the `@inpageedit/core/core` entry point
 */

import { InPageEdit } from './core.js'

// re-export all
export * from './core.js'

// Safe guard
window.RLQ ||= []
window.__IPE_MODULES__ ||= []

// Auto load if the site is MediaWiki
runOnce('InPageEdit#autoload', () => {
  const baseURL = detectMediaWikiApiEndpoint()
  if (baseURL) {
    autoload({
      baseURL,
      InPageEdit,
    })
  }
})
async function autoload(
  _overload: {
    baseURL?: string
    InPageEdit: typeof InPageEdit
  } = { baseURL: detectMediaWikiApiEndpoint(), InPageEdit: InPageEdit }
) {
  const { baseURL, InPageEdit: IPE } = _overload

  // InPageEdit 1.0 is already running (a user trying it from their own JS): leave the page to it.
  // 1.0 stops a running 0.19 itself, so either load order ends with 1.0 alone.
  if ((window as any)[Symbol.for('InPageEdit.autoloaded')]) {
    console.warn('[InPageEdit] InPageEdit 1.0 is already loaded, skipping 0.19')
    return
  }

  // 防止多次运行
  if (typeof window?.ipe?.stop === 'function') {
    console.warn('[InPageEdit] Already loaded, disposing...')
    await window.ipe.stop()
  }

  const oldGlobalVar: any = (window as any).InPageEdit || {}
  const ipe = new IPE({
    apiConfigs: {
      baseURL,
    },
    legacyPreferences: oldGlobalVar?.myPreferences || {},
  })

  // Merge into global variables
  window.ipe = ipe

  // Start the App
  await ipe.start()

  // Trigger the mw.hook
  window.RLQ.push(() => {
    mw.hook('InPageEdit.ready').fire(ipe)
  })

  // Initialize global modules
  if (Array.isArray(window.__IPE_MODULES__)) {
    const installedModules = [] as any[]
    while (window.__IPE_MODULES__.length) {
      try {
        const payload = window.__IPE_MODULES__.shift()
        typeof payload === 'function' && payload?.(ipe)
        installedModules.push(payload)
      } catch (error) {
        console.error('[InPageEdit] Failed to initialize module:', error)
      }
    }
    window.__IPE_MODULES__ = {
      push: (payload) => {
        typeof payload === 'function' && payload(ipe)
        installedModules.push(payload)
      },
    }
    ipe.on('dispose', () => {
      window.__IPE_MODULES__ = installedModules
    })
  }

  // 花里胡哨的加载提示
  ipe.logger('AUTOLOAD').info(
    '\n' +
      '    ____      ____                   ______    ___ __ \n   /  _/___  / __ \\____ _____ ____  / ____/___/ (_) /_\n   / // __ \\/ /_/ / __ `/ __ `/ _ \\/ __/ / __  / / __/\n _/ // / / / ____/ /_/ / /_/ /  __/ /___/ /_/ / / /_  \n/___/_/ /_/_/    \\__,_/\\__, /\\___/_____/\\__,_/_/\\__/  \n                      /____/                v' +
      ipe.version +
      `
- Wiki API Endpoint: ${baseURL}
- Documentation:     ${Endpoints.HOME_URL}
- Bug Reports:       ${Endpoints.GITHUB_URL}`
  )
}

function detectMediaWikiApiEndpoint(): string | undefined {
  const isMediaWiki =
    document.querySelector('meta[name="generator"][content^="MediaWiki"]') !== null
  const apiBase = document
    .querySelector<HTMLLinkElement>('link[rel="EditURI"]')
    ?.href?.split('?')[0]
  return isMediaWiki && apiBase ? apiBase : undefined
}

function runOnce(key: string, fn: Function) {
  const sym = Symbol.for(key)
  if ((window as any)[sym]) {
    return false
  }
  ;(window as any)[sym] = true
  fn()
  return true
}

// HMR
if (import.meta.hot) {
  const SEPARATOR = `\n${'='.repeat(20)} [InPageEdit] HMR ${'='.repeat(20)}\n`
  import.meta.hot.accept(async (modules) => {
    const apiBase = detectMediaWikiApiEndpoint()!
    const IPE = modules?.InPageEdit as unknown as typeof InPageEdit
    if (!apiBase || !IPE) {
      console.warn(SEPARATOR.trimStart(), 'missing modules', SEPARATOR.trimEnd())
      location.reload()
      return
    }

    console.info(SEPARATOR.trimStart(), "I'm so hot!", modules, SEPARATOR.trimEnd())
    await window?.ipe?.stop()
    window.ipe = undefined as any
    autoload({
      baseURL: apiBase,
      InPageEdit: IPE,
    })
  })
}

// 类型定义

// Global types declaration
declare global {
  const ipe: InPageEdit
  interface Window {
    ipe: InPageEdit
    __IPE_MODULES__: {
      push(payload: (ipe: InPageEdit) => void): void
    }
  }
}

// MediaWiki ResourceLoader Queue
declare global {
  interface Window {
    RLQ: {
      push(callback: () => void): void
      push(depAndCallback: [string, () => void]): void
      push(depsAndCallback: [string[], () => void]): void
    }
  }
}

// declare mw.hook
declare global {
  namespace mw {
    /**
     * @see https://doc.wikimedia.org/mediawiki-core/master/js/Hook.html
     * @see https://github.com/wikimedia-gadgets/types-mediawiki/blob/9b4e7c3b9034d64a44a0667229a6d9585fe09b30/mw/hook.d.ts
     */
    interface Hook<T extends any[] = any[]> {
      add(...handler: Array<(...data: T) => any>): this
      deprecate(msg: string): this
      fire(...data: T): this
      remove(...handler: Array<(...data: T) => any>): this
    }
    function hook(name: 'InPageEdit.ready'): Hook<[InPageEdit]>
  }
}

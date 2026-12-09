import type { InPageEdit, Plugin } from '@inpageedit/engine'

/** What user code may put into `window.__IPE_MODULES__`: any Cordis plugin (function, object, class). */
export type IPEModule = Plugin<InPageEdit>

declare global {
  interface Window {
    __IPE_MODULES__: { push(...modules: IPEModule[]): number } | IPEModule[]
  }
}

/**
 * Turn `window.__IPE_MODULES__` into a live queue. Modules already in the array and modules pushed
 * (or assigned) later are installed with `ipe.plugin()` once the builtin services are ready,
 * so they can be disposed and their locks/defaults are traced to them.
 *
 * Resolves after the modules present at startup are installed.
 */
export function installModuleQueue(ipe: InPageEdit): Promise<void> {
  const logger = ipe.logger('MODULES')
  const initial = Array.isArray(window.__IPE_MODULES__) ? [...window.__IPE_MODULES__] : []
  let serial = 0
  const install = (mod: IPEModule) => {
    // Locks and defaults show the owning plugin's name; an anonymous arrow function would
    // otherwise report the root context, which tells the user nothing.
    serial += 1
    if (typeof mod === 'function' && !mod.name) {
      Object.defineProperty(mod, 'name', { value: `__IPE_MODULES__#${serial}` })
    } else if (mod && typeof mod === 'object' && !(mod as { name?: string }).name) {
      ;(mod as { name?: string }).name = `__IPE_MODULES__#${serial}`
    }
    return ipe.ready.then((ctx) => {
      try {
        ctx.plugin(mod as any)
      } catch (error) {
        logger.error('Failed to install module', mod, error)
      }
    })
  }
  let count = initial.length
  const queue = {
    push(...modules: IPEModule[]) {
      modules.forEach(install)
      return (count += modules.length)
    },
  }
  Object.defineProperty(window, '__IPE_MODULES__', {
    configurable: true,
    get: () => queue,
    set: (value: unknown) => {
      // `window.__IPE_MODULES__ = window.__IPE_MODULES__ || []` assigns the queue to itself:
      // never push the queue into itself.
      if (value === queue) return
      for (const mod of Array.isArray(value) ? value : [value])
        if (mod) queue.push(mod as IPEModule)
    },
  })
  return Promise.all(initial.map(install)).then(() => undefined)
}

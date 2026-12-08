import type { InPageEdit, Plugin } from '@inpageedit/engine'

declare global {
  var __IPE_HMR__: ((prev: Plugin, next: Plugin, file: string) => void) | undefined
}

/**
 * Dev only. The `ipe:plugin-hmr` Vite plugin calls this when a plugin entry re-executes:
 * every fork of the old plugin is disposed and the new plugin is installed in its place,
 * with the same parent context and config. Dependants reload through Cordis.
 */
export function installHmrRuntime(ipe: InPageEdit) {
  const logger = ipe.logger('HMR')
  globalThis.__IPE_HMR__ = (prev, next, file) => {
    const runtime = ipe.registry.get(prev)
    if (!runtime) return
    const forks = runtime.children.map((fork) => ({ parent: fork.parent, config: fork.config }))
    runtime.dispose()
    for (const { parent, config } of forks) parent.plugin(next as any, config)
    logger.info(`reloaded ${forks.length} instance(s) from ${file}`)
  }
}

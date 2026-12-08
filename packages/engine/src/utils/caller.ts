import type { Context } from '@cordisjs/core'

/**
 * Name of the plugin owning `ctx` (nearest named ancestor), for messages like
 * "locked by …". Anonymous functions report "anonymous".
 */
export function callerName(ctx: Context): string {
  let scope: any = ctx.scope
  while (scope) {
    const name = scope.runtime?.name
    if (name && name !== 'apply') return name
    if (!scope.parent || scope.parent.scope === scope) break
    scope = scope.parent.scope
  }
  return 'anonymous'
}

/** The plugin scopes from `ctx` up to the root, nearest first. */
export function scopeChain(ctx: Context): object[] {
  const chain: object[] = []
  let scope: any = ctx.scope
  while (scope && !chain.includes(scope)) {
    chain.push(scope)
    scope = scope.parent?.scope
  }
  return chain
}

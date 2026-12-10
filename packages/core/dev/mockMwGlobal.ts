/**
 * Just enough of MediaWiki's `mw` global for the dev playground and the docs demo, behaving like
 * the real one where core relies on it: `mw.config` is an `mw.Map`, `mw.hook` remembers its last
 * firing, RLQ runs callbacks at once and takes the `[modules, callback]` form.
 */

/** `mw.Map`: `get()` returns every value, `get(key)` one of them */
export class MockMwMap<T extends Record<string, any> = Record<string, any>> {
  constructor(public values: T = {} as T) {}
  get(): T
  get<K extends keyof T>(key: K, fallback?: T[K]): T[K]
  get(key?: keyof T, fallback?: unknown) {
    if (key === undefined) return this.values
    return key in this.values ? this.values[key] : (fallback ?? null)
  }
  set<K extends keyof T>(key: K, value: T[K]) {
    this.values[key] = value
  }
  exists(key: keyof T) {
    return key in this.values
  }
}

/**
 * A `mw.hook(name)`: one instance per name, and a handler added after a firing runs at once
 * with that firing's data. Logs each call, to watch gadgets and IPE talk in the console.
 */
export class MockMwHook<T extends any[] = any[]> {
  private static readonly registry = new Map<string, MockMwHook<any[]>>()
  private handlers: Array<(...data: T) => unknown> = []
  private lastFired: T | undefined

  private constructor(private readonly name: string) {}

  static get<T extends any[] = any[]>(name: string): MockMwHook<T> {
    let hook = MockMwHook.registry.get(name)
    if (!hook) MockMwHook.registry.set(name, (hook = new MockMwHook(name)))
    return hook as MockMwHook<T>
  }

  add(...handlers: Array<(...data: T) => unknown>): this {
    console.info('[mock mw.hook]', this.name, 'add', handlers)
    this.handlers.push(...handlers)
    if (this.lastFired) for (const handler of handlers) handler(...this.lastFired)
    return this
  }
  fire(...data: T): this {
    console.info('[mock mw.hook]', this.name, 'fire', data)
    this.lastFired = data
    for (const handler of [...this.handlers]) handler(...data)
    return this
  }
  remove(...handlers: Array<(...data: T) => unknown>): this {
    console.info('[mock mw.hook]', this.name, 'remove', handlers)
    this.handlers = this.handlers.filter((handler) => !handlers.includes(handler))
    return this
  }
  deprecate(message: string): this {
    console.info('[mock mw.hook]', this.name, 'deprecate', message)
    return this
  }
}

type RLQEntry = (() => void) | [string | string[], () => void]

/** Install `mw` and an RLQ that runs at once, then run what was queued before. */
export function installMockMwGlobal(config: Record<string, any>) {
  const w = window as any
  w.mw = {
    config: new MockMwMap(config),
    hook: (name: string) => MockMwHook.get(name),
  }
  // Every module counts as loaded: the `[modules, callback]` form runs its callback at once too
  const run = (entry: RLQEntry) => (typeof entry === 'function' ? entry() : entry[1]())
  const queue: RLQEntry[] = Array.isArray(w.RLQ) ? w.RLQ : []
  w.RLQ = { push: run }
  queue.forEach(run)
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** Structural equality for JSON-like values (preferences, cached metadata). */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      const present = Object.prototype.hasOwnProperty.call(a, i)
      if (present !== Object.prototype.hasOwnProperty.call(b, i)) return false
      if (present && !deepEqual(a[i], b[i])) return false
    }
    return true
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a)
    const kb = Object.keys(b)
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]))
  }
  return false
}

/** Flatten `{ a: { b: 'x' } }` into `{ 'a.b': 'x' }`. Keys starting with `_` are comments and skipped. */
export function flattenMessages(
  input: Record<string, unknown>,
  prefix = '',
  out: Record<string, string> = {}
): Record<string, string> {
  for (const [key, value] of Object.entries(input)) {
    if (key.startsWith('_')) continue
    const path = prefix ? `${prefix}.${key}` : key
    if (isPlainObject(value)) flattenMessages(value, path, out)
    else if (typeof value === 'string') out[path] = value
  }
  return out
}

export function promiseWithResolvers<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

import { describe, expect, it } from 'vitest'
import { deepEqual } from './object.js'

describe('deepEqual', () => {
  it('compares independently created JSON values structurally', () => {
    expect(deepEqual({ a: [1, null], b: false }, { b: false, a: [1, null] })).toBe(true)
    expect(deepEqual({ a: [1, null] }, { a: [1, 2] })).toBe(false)
  })

  it('distinguishes sparse entries from explicit undefined values in either order', () => {
    const explicit = [undefined, 'text']
    const sparse = Array(2)
    sparse[1] = 'text'
    expect(deepEqual(sparse, sparse.slice())).toBe(true)
    expect(deepEqual(sparse, explicit)).toBe(false)
    expect(deepEqual(explicit, sparse)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { packagePeople, personName } from './people'

describe('market people', () => {
  it('reads the name of every npm person form', () => {
    expect(personName('Ann Lee <ann@example.org> (https://example.org)')).toBe('Ann Lee')
    expect(personName({ name: 'Ann' })).toBe('Ann')
    expect(personName('<ann@example.org>')).toBeUndefined()
    expect(personName(null)).toBeUndefined()
  })

  it('lists the author first and each person once', () => {
    expect(
      packagePeople({ author: 'Ann <ann@example.org>', contributors: ['Bob', 'ann', 'Bob'] })
    ).toEqual(['Ann', 'Bob'])
    expect(packagePeople({ contributors: ['Bob'] })).toEqual(['Bob'])
    expect(packagePeople(undefined)).toEqual([])
  })
})

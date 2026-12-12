import { describe, expect, it } from 'vitest'
import { categoryGroups, localizedField, packageCategories } from './categories'
import type { MarketPackage } from './schema'

const pkg = (extra: Partial<MarketPackage>) => ({ id: 'x', name: 'X', ...extra }) as MarketPackage

describe('market categories', () => {
  it('reads every category, maps skin to theme, and falls back to the single category', () => {
    expect(packageCategories(pkg({ categories: ['fun', 'skin', 'theme'] }))).toEqual([
      'fun',
      'theme',
    ])
    expect(packageCategories(pkg({ category: 'editor' }))).toEqual(['editor'])
  })

  it('files a plugin under each known category, or other', () => {
    expect(categoryGroups(pkg({ categories: ['fun', 'april-fool', 'skin'] }))).toEqual([
      'fun',
      'theme',
    ])
    expect(categoryGroups(pkg({ categories: ['utility'] }))).toEqual(['other'])
    expect(categoryGroups(pkg({}))).toEqual(['other'])
  })

  it('localizes name and description along the locale chain', () => {
    const p = pkg({ description: 'Desc', i18n: { 'zh-hans': { name: '名称' } } })
    expect(localizedField(p, 'name', ['zh-tw', 'zh-hant', 'zh-hans', 'en'])).toBe('名称')
    expect(localizedField(p, 'description', ['zh-hans', 'en'])).toBe('Desc')
    expect(localizedField(p, 'name', ['ja', 'en'])).toBe('X')
  })
})

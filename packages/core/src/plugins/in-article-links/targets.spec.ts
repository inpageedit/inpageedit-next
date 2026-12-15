import { describe, expect, it } from 'vitest'
import type { IWikiTitle } from '@inpageedit/engine'
import { compareFromLink, quickEditTargetFromLink } from './targets'

/** Minimal title: `special` is the canonical special page name ("Edit", "Diff"…) */
function title(prefixed: string, special?: string): IWikiTitle {
  const main = prefixed.replace(/^[^:]+:/, '')
  return {
    getPrefixedDBKey: () => prefixed,
    getMainText: () => main,
    getMainDBKey: () => main,
    isSpecial: (name: string) => !!special && special.toLowerCase() === name.toLowerCase(),
    getNamespaceId: () => (/^Special:/i.test(prefixed) ? -1 : 0),
  } as unknown as IWikiTitle
}

function link(query: string, t = title('Foo'), extra: { redlink?: boolean; pageId?: number } = {}) {
  const params = new URLSearchParams(query)
  return { title: t, params, action: params.get('action') || 'view', ...extra }
}

describe('quickEditTargetFromLink', () => {
  it('普通编辑链接给出标题', () => {
    expect(quickEditTargetFromLink(link('action=edit'), { redlinks: true })).toEqual({
      title: 'Foo',
      pageId: undefined,
      revision: undefined,
      section: undefined,
    })
  })

  it('解析段落、模板段落与旧版本', () => {
    expect(
      quickEditTargetFromLink(link('action=edit&section=2'), { redlinks: true })?.section
    ).toBe(2)
    expect(
      quickEditTargetFromLink(link('action=edit&section=T-3'), { redlinks: true })?.section
    ).toBe(3)
    expect(
      quickEditTargetFromLink(link('action=edit&section=new'), { redlinks: true })?.section
    ).toBe('new')
    expect(
      quickEditTargetFromLink(link('action=edit&oldid=42'), { redlinks: true })?.revision
    ).toBe(42)
  })

  it('非编辑链接、preload 与 undo 不处理', () => {
    expect(quickEditTargetFromLink(link(''), { redlinks: true })).toBeNull()
    expect(quickEditTargetFromLink(link('action=edit&preload=X'), { redlinks: true })).toBeNull()
    expect(
      quickEditTargetFromLink(link('action=edit&undoafter=1&undo=2'), { redlinks: true })
    ).toBeNull()
  })

  it('特殊页面自己的 action=edit 与 TemplateData 编辑器链接不处理', () => {
    const interwiki = link('action=edit&prefix=foo', title('Special:Interwiki', 'Interwiki'))
    expect(quickEditTargetFromLink(interwiki, { redlinks: true })).toBeNull()
    expect(
      quickEditTargetFromLink(link('action=edit&templatedata=edit'), { redlinks: true })
    ).toBeNull()
  })

  it('关闭红链选项时跳过红链', () => {
    const red = link('action=edit&redlink=1', title('Bar'), { redlink: true })
    expect(quickEditTargetFromLink(red, { redlinks: false })).toBeNull()
    expect(quickEditTargetFromLink(red, { redlinks: true })?.title).toBe('Bar')
  })

  it('Special:Edit 需要带页面名，Special:NewSection 是新段落', () => {
    expect(
      quickEditTargetFromLink(link('', title('Special:Edit', 'edit')), { redlinks: true })
    ).toBeNull()
    expect(
      quickEditTargetFromLink(link('', title('Special:Edit/Foo', 'edit')), { redlinks: true })
        ?.title
    ).toBe('Special:Edit/Foo')
    expect(
      quickEditTargetFromLink(link('', title('Special:NewSection/Foo', 'newsection')), {
        redlinks: true,
      })?.section
    ).toBe('new')
  })
})

describe('compareFromLink', () => {
  it('diff 与 oldid 均为版本号', () => {
    expect(compareFromLink(link('diff=20&oldid=10'))).toEqual({ fromrev: 10, torev: 20 })
  })

  it('相对 diff', () => {
    expect(compareFromLink(link('diff=next&oldid=10'))).toEqual({ fromrev: 10, torelative: 'next' })
  })

  it('只有 diff 时与上一版本比较', () => {
    expect(compareFromLink(link('diff=20'))).toEqual({ fromrev: 20, torelative: 'prev' })
  })

  it('Special:Diff 的一段和两段形式', () => {
    expect(compareFromLink(link('', title('Special:Diff/10/20', 'diff')))).toEqual({
      fromrev: 10,
      torev: 20,
    })
    expect(compareFromLink(link('', title('Special:Diff/10', 'diff')))).toEqual({
      fromrev: 10,
      torelative: 'prev',
    })
  })

  it('非 diff 链接或无效版本号返回 null', () => {
    expect(compareFromLink(link('action=edit'))).toBeNull()
    expect(compareFromLink(link('diff=cur'))).toBeNull()
    expect(compareFromLink(link('diff=abc&oldid=10'))).toBeNull()
  })
})

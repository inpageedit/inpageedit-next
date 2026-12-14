// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { compareDiffLayout, hasDiffRows } from './layout'

const rows = {
  body: [
    '<tr><td colspan="2" class="diff-lineno">第1行：</td><td colspan="2" class="diff-lineno">第1行：</td></tr>',
    '<tr><td class="diff-marker"></td><td class="diff-context">Same</td><td class="diff-marker"></td><td class="diff-context">Same</td></tr>',
    '<tr><td class="diff-marker"></td><td class="diff-deletedline"><div><del class="diffchange">旧字</del></div></td><td class="diff-marker"></td><td class="diff-addedline"><div><ins class="diffchange">新字</ins></div></td></tr>',
  ].join(''),
}
const inline = {
  body: '<tr><td colspan="4"><div class="mw-diff-inline-changed"><del>Old</del><ins>New</ins></div></td></tr>',
}
const revisions = { fromrev: 1, torev: 2 }

describe('compareDiffLayout', () => {
  it('keeps the normal revision comparison when side by side is selected', async () => {
    const compare = vi.fn().mockResolvedValue(rows)
    const result = await compareDiffLayout(compare, revisions, 'table')
    expect(result).toMatchObject({ data: rows, layout: 'table', inlineUnavailable: false })
    expect(compare).toHaveBeenCalledExactlyOnceWith(revisions)
  })

  it('requests native inline HTML for unsaved wikitext without changing the text options', async () => {
    const compare = vi.fn().mockResolvedValue(inline)
    const texts = {
      fromtitle: 'Test',
      fromtext: 'Old',
      totitle: 'Test',
      totext: 'New',
      topst: true,
    }
    const result = await compareDiffLayout(compare, texts, 'inline')
    expect(result).toMatchObject({ data: inline, layout: 'inline' })
    expect(compare).toHaveBeenCalledExactlyOnceWith({ ...texts, difftype: 'inline' })
  })

  it('lets an explicit table selection override the saved preference', async () => {
    const compare = vi.fn().mockResolvedValue(rows)
    const input = { ...revisions, difftype: 'table' as const }
    expect((await compareDiffLayout(compare, input, 'inline')).layout).toBe('table')
    expect(compare).toHaveBeenCalledExactlyOnceWith(input)
  })

  it('reflows a table returned by a wiki that ignores the format, without a second request', async () => {
    const compare = vi.fn().mockResolvedValue(rows)
    const result = await compareDiffLayout(compare, revisions, 'inline')
    expect(result).toMatchObject({ layout: 'inline', inlineUnavailable: false })
    const template = document.createElement('template')
    template.innerHTML = result.data.body
    expect(template.content.querySelector('table')).toBeNull()
    expect(template.content.querySelectorAll('.mw-diff-inline-context')).toHaveLength(1)
    expect(template.content.querySelector('.mw-diff-inline-header')?.textContent).toBe('第1行：')
    expect(
      [...template.content.querySelectorAll('del, ins')].map((node) => node.textContent)
    ).toEqual(['旧字', '新字'])
    expect(compare).toHaveBeenCalledTimes(1)
  })

  it('retries once with table output when the wiki rejects inline and reflows it', async () => {
    const compare = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Unrecognized value for parameter difftype'), { code: 'badvalue' })
      )
      .mockResolvedValueOnce(rows)
    expect(await compareDiffLayout(compare, revisions, 'inline')).toMatchObject({
      layout: 'inline',
      inlineUnavailable: false,
      inlineOptionRejected: true,
    })
    expect(compare).toHaveBeenNthCalledWith(2, { ...revisions, difftype: 'table' })
  })

  it('only requests table output if native inline is already known to be unsupported', async () => {
    const compare = vi.fn().mockResolvedValue(rows)
    expect(await compareDiffLayout(compare, revisions, 'inline', false)).toMatchObject({
      layout: 'inline',
    })
    expect(compare).toHaveBeenCalledExactlyOnceWith({ ...revisions, difftype: 'table' })
  })

  it('keeps the full table when a custom diff row cannot be safely reflowed', async () => {
    const data = { body: '<tr><td class="custom-diff">A custom renderer</td></tr>' }
    const compare = vi.fn().mockResolvedValue(data)
    expect(await compareDiffLayout(compare, revisions, 'inline', false)).toMatchObject({
      data,
      layout: 'table',
      inlineUnavailable: true,
    })
  })

  it('recognizes table rows after cache comments', () => {
    expect(hasDiffRows('<!-- one -->\n <!-- two -->\n<tr><td>text</td></tr>')).toBe(true)
    expect(hasDiffRows('<!-- note -->\n<div>inline</div>')).toBe(false)
    expect(hasDiffRows('<!-- incomplete')).toBe(false)
  })

  it('does not retry unrelated API or permission errors', async () => {
    const error = Object.assign(new Error('Access denied'), { code: 'permissiondenied' })
    const compare = vi.fn().mockRejectedValue(error)
    await expect(compareDiffLayout(compare, revisions, 'inline')).rejects.toBe(error)
    expect(compare).toHaveBeenCalledTimes(1)
  })

  it('does not mistake an empty inline result for missing inline support', async () => {
    const compare = vi.fn().mockResolvedValue({ body: '' })
    expect(await compareDiffLayout(compare, revisions, 'inline')).toMatchObject({
      layout: 'inline',
      inlineUnavailable: false,
    })
    expect(compare).toHaveBeenCalledTimes(1)
  })
})

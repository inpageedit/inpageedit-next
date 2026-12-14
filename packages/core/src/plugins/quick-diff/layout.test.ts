import { describe, expect, it, vi } from 'vitest'
import { compareDiffLayout, hasDiffRows } from './layout'

const rows = { body: '<tr><td class="diff-addedline">New</td></tr>' }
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

  it('keeps the table already returned by a wiki that ignores the format', async () => {
    const compare = vi.fn().mockResolvedValue(rows)
    expect(await compareDiffLayout(compare, revisions, 'inline')).toMatchObject({
      data: rows,
      layout: 'table',
      inlineUnavailable: true,
    })
    expect(compare).toHaveBeenCalledTimes(1)
  })

  it('retries once with table output when the wiki rejects inline', async () => {
    const compare = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Unrecognized value for parameter difftype'), { code: 'badvalue' })
      )
      .mockResolvedValueOnce(rows)
    expect(await compareDiffLayout(compare, revisions, 'inline')).toMatchObject({
      data: rows,
      layout: 'table',
      inlineUnavailable: true,
    })
    expect(compare).toHaveBeenNthCalledWith(2, { ...revisions, difftype: 'table' })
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
  it('recognizes table rows after cache comments without treating comments as rows', () => {
    expect(hasDiffRows('<!-- one -->\n<!-- two --><tr><td>text</td></tr>')).toBe(true)
    expect(hasDiffRows('<!-- note -->\n<div>inline</div>')).toBe(false)
    expect(hasDiffRows('<!-- incomplete')).toBe(false)
  })

  it('only requests table output once native inline is known to be unavailable', async () => {
    const compare = vi.fn().mockResolvedValue(rows)
    expect(await compareDiffLayout(compare, revisions, 'inline', false)).toMatchObject({
      data: rows,
      layout: 'table',
      inlineUnavailable: true,
    })
    expect(compare).toHaveBeenCalledExactlyOnceWith({ ...revisions, difftype: 'table' })
  })
})

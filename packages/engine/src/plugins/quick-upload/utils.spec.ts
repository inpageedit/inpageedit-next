import { describe, expect, it } from 'vitest'
import { MediaWikiApiError } from 'wiki-saikou/core'
import {
  buildFilePageText,
  classifyUploadError,
  fileTitleKey,
  isExtensionAllowed,
  parseLicenses,
  renameByPattern,
  sanitizeFilename,
} from './utils.js'

describe('parseLicenses', () => {
  it('解析嵌套分组与选项', () => {
    const msg = [
      '* Creative Commons',
      '** CC-BY',
      '*** cc-by-4.0|CC BY 4.0',
      '*** cc-by-3.0|CC BY 3.0',
      '* PD|Public domain', // options stay in the open group, as in MediaWiki
      'ignored line',
    ].join('\n')
    expect(parseLicenses(msg)).toEqual([
      { value: '', label: 'Creative Commons', disabled: true, depth: 0 },
      { value: '', label: 'CC-BY', disabled: true, depth: 1 },
      { value: 'cc-by-4.0', label: 'CC BY 4.0', depth: 2 },
      { value: 'cc-by-3.0', label: 'CC BY 3.0', depth: 2 },
      { value: 'PD', label: 'Public domain', depth: 2 },
    ])
  })

  it('同级分组替换上一个分组', () => {
    const options = parseLicenses('* A\n** a|a\n* B\n** b|b')
    expect(options.map((o) => o.depth)).toEqual([0, 1, 0, 1])
  })

  it('空消息与 "-" 没有选项', () => {
    expect(parseLicenses('')).toEqual([])
    expect(parseLicenses('-')).toEqual([])
  })

  it('选项值里的竖线以最后一个为界', () => {
    expect(parseLicenses('* tpl|arg=1|Label')[0]).toMatchObject({
      value: 'tpl|arg=1',
      label: 'Label',
    })
  })
})

describe('buildFilePageText', () => {
  it('在描述后追加许可协议段落', () => {
    expect(buildFilePageText('desc', 'cc-by', 'Licensing')).toBe(
      'desc\n== Licensing ==\n{{cc-by}}\n'
    )
  })
  it('描述为空时不留空行', () => {
    expect(buildFilePageText('', 'cc-by', 'Licensing')).toBe('== Licensing ==\n{{cc-by}}\n')
  })
  it('描述已包含模板或未选许可协议时原样返回', () => {
    expect(buildFilePageText('x {{cc-by}}', 'cc-by', 'L')).toBe('x {{cc-by}}')
    expect(buildFilePageText('desc', '', 'L')).toBe('desc')
  })
})

describe('文件名与扩展名', () => {
  it('合并空白并去除首尾空白', () => {
    expect(sanitizeFilename('  a \t b.png ')).toBe('a b.png')
  })
  it('按扩展名判断，不区分大小写；列表为空时全部允许', () => {
    expect(isExtensionAllowed('A.PNG', ['png'])).toBe(true)
    expect(isExtensionAllowed('a.png.exe', ['png'])).toBe(false)
    expect(isExtensionAllowed('a.exe', [])).toBe(true)
  })
})

describe('classifyUploadError', () => {
  it.each(['copyuploaddisabled', 'copyuploadbaddomain'])('does not retry %s', (code) => {
    const error = new MediaWikiApiError([{ code, text: 'URL upload unavailable' } as any])
    expect(classifyUploadError(error)).toMatchObject({ kind: 'other', retryable: false })
  })

  it('文件过大不可重试', () => {
    const e = new MediaWikiApiError([{ code: 'file-too-large', text: 'too big' } as any])
    expect(classifyUploadError(e)).toMatchObject({ kind: 'tooLarge', retryable: false })
    expect(
      classifyUploadError(new Error('The file is larger than the maximum upload size'))
    ).toMatchObject({ kind: 'tooLarge', retryable: false })
  })
  it('网络错误可重试，并收集 cause 链上的信息', () => {
    const e = new Error('Request failed', { cause: new Error('Network timeout') })
    expect(classifyUploadError(e)).toEqual({
      kind: 'network',
      reasons: ['Request failed', 'Network timeout'],
      retryable: true,
    })
  })
  it('其他错误可重试', () => {
    expect(classifyUploadError({ error: { info: 'boom' } })).toEqual({
      kind: 'other',
      reasons: ['boom'],
      retryable: true,
    })
  })
})

describe('fileTitleKey', () => {
  it('treats underscores, spacing and first-letter case as the same title', () => {
    expect(fileTitleKey(' foo_bar  baz.png')).toBe('Foo bar baz.png')
    expect(fileTitleKey('Foo bar baz.png')).toBe(fileTitleKey('foo_bar_baz.png'))
    expect(fileTitleKey('Foo.PNG')).not.toBe(fileTitleKey('Foo.png'))
  })
})

describe('renameByPattern', () => {
  it('fills name, extension and a number padded to the batch size', () => {
    const names = Array.from({ length: 10 }, (_, i) => `IMG_${i}.jpg`)
    const out = renameByPattern('Event {n}.{ext}', names)
    expect(out[0]).toBe('Event 01.jpg')
    expect(out[9]).toBe('Event 10.jpg')
    expect(renameByPattern('{name} (trip).{ext}', ['a.b.png'])).toEqual(['a.b (trip).png'])
  })

  it('keeps names without an extension and unknown placeholders as typed', () => {
    expect(renameByPattern('{name}-{ext}-{x}', ['README'])).toEqual(['README--{x}'])
  })
})

import { describe, expect, it } from 'vitest'
import { extractSectionHeading, sectionAutocomment } from './wikitext.js'

describe('段落标题提取', () => {
  it('读取段落首行标题', () => {
    expect(extractSectionHeading('== 历史 ==\n正文')).toBe('历史')
    expect(extractSectionHeading('===Sub===\n')).toBe('Sub')
    expect(extractSectionHeading('== 带注释 == <!-- x -->\n')).toBe('带注释')
  })

  it('首行不是标题时返回 undefined', () => {
    expect(extractSectionHeading('序言内容\n== 历史 ==')).toBeUndefined()
    expect(extractSectionHeading('')).toBeUndefined()
  })

  it('autocomment 去掉链接与格式标记', () => {
    expect(sectionAutocomment("[[Foo|''Bar'']] 与 [[Baz]]")).toBe('/* Bar 与 Baz */')
    expect(sectionAutocomment(undefined)).toBe('')
  })
})

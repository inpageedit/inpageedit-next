import { describe, expect, it } from 'vitest'
import { findUnknownTemplateVariables, renderTemplate } from './index.js'

const SUMMARY = '{section.autocomment} [IPE-NEXT] Quick edit'
const SUMMARY_OLD = '{section.autocomment} [IPE-NEXT] Quick edit (From {revision.permalink})'
const CONDITIONAL =
  '{#section}/* {section.heading} */ {/section}[IPE-NEXT] Quick edit{#revision.isOld} (From [[Special:Permalink/{revision.id}|#{revision.id}]]){/revision.isOld}'

describe('模板引擎', () => {
  it('插值与点路径取值', () => {
    expect(renderTemplate('你好，{user.name}', { user: { name: 'Foo' } })).toBe('你好，Foo')
  })

  it('reads public own data, including dictionaries without prototypes', () => {
    const page = Object.assign(Object.create(null), { title: 'Example' })
    expect(renderTemplate('{page.title} ({page.unknown})', { page })).toBe('Example ()')
  })

  it('未定义变量渲染为空字符串', () => {
    expect(renderTemplate('a{nope}b')).toBe('ab')
    expect(renderTemplate('a{x.y.z}b', { x: null })).toBe('ab')
  })

  it('默认摘要模板：段落为空时去掉首部空白', () => {
    expect(renderTemplate(SUMMARY, {})).toBe('[IPE-NEXT] Quick edit')
    expect(renderTemplate(SUMMARY, { section: { autocomment: '/* 历史 */' } })).toBe(
      '/* 历史 */ [IPE-NEXT] Quick edit'
    )
    expect(
      renderTemplate(SUMMARY_OLD, { revision: { permalink: '[[Special:Permalink/123|#123]]' } })
    ).toBe('[IPE-NEXT] Quick edit (From [[Special:Permalink/123|#123]])')
  })

  it('条件与反向条件，新页面时不渲染空的 permalink', () => {
    const data = { section: { heading: '历史' }, revision: { id: 123, isOld: true } }
    expect(renderTemplate(CONDITIONAL, data)).toBe(
      '/* 历史 */ [IPE-NEXT] Quick edit (From [[Special:Permalink/123|#123]])'
    )
    expect(renderTemplate(CONDITIONAL, {})).toBe('[IPE-NEXT] Quick edit')
    expect(renderTemplate('{^x}none{/x}{#x}some{/x}', { x: 0 })).toBe('none')
    expect(renderTemplate('{^x}none{/x}{#x}some{/x}', { x: 1 })).toBe('some')
  })

  it('紧邻花括号的文本不构成语法', () => {
    expect(renderTemplate('#{id}', { id: 1 })).toBe('#1')
  })

  it('\\{ 是唯一转义，{{stub}} 必须转义', () => {
    expect(renderTemplate('\\{\\{stub}}')).toBe('{{stub}}')
    expect(renderTemplate('\\{section}', { section: 'x' })).toBe('{section}')
    // Unescaped: the inner {stub} is a variable and renders empty.
    expect(renderTemplate('{{stub}}')).toBe('{}')
  })

  it('不执行任何代码', () => {
    ;(globalThis as any).__pwned = false
    expect(renderTemplate('{{ (globalThis.__pwned = true) }}')).toBe(
      '{{ (globalThis.__pwned = true) }}'
    )
    expect((globalThis as any).__pwned).toBe(false)
  })

  it('非法标识符原样输出', () => {
    expect(renderTemplate('{ 中文 }{1,2}{}')).toBe('{ 中文 }{1,2}{}')
  })

  it('报告未知变量', () => {
    expect(findUnknownTemplateVariables(CONDITIONAL, ['section', 'revision'])).toEqual([])
    expect(findUnknownTemplateVariables('{secton.heading}', ['section'])).toEqual([
      'secton.heading',
    ])
  })
})

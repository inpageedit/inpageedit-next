import { describe, expect, it } from 'vitest'
import { apiEndpointOf, bootstrapOf, MissingPageContextError, readPageContext } from './rlconf'

const RLCONF = {
  wgServer: '//zh.example.org',
  wgScriptPath: '/w',
  wgArticlePath: '/wiki/$1',
  wgUserId: null,
  wgUserName: null,
  wgUserLanguage: 'zh-cn',
}

describe('RLCONF 推导', () => {
  it('协议相对的 wgServer 按页面协议补全 API 端点', () => {
    expect(apiEndpointOf(readPageContext(RLCONF))).toBe(
      `${location.protocol}//zh.example.org/w/api.php`
    )
  })

  it('匿名用户的 bootstrap 身份为 id 0', () => {
    expect(bootstrapOf(readPageContext(RLCONF)).user).toEqual({ id: 0, name: null })
  })

  it('缺少 RLCONF 时中止启动', () => {
    expect(() => readPageContext(undefined)).toThrow(MissingPageContextError)
  })

  it('读到的是冻结的浅拷贝', () => {
    const source = { ...RLCONF }
    const page = readPageContext(source)
    source.wgServer = 'changed'
    expect(page.wgServer).toBe('//zh.example.org')
    expect(Object.isFrozen(page)).toBe(true)
  })
})

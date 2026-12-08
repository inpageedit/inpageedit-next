import { describe, expect, it } from 'vitest'
import {
  apiEndpointOf,
  bootstrapOf,
  MissingPageContextError,
  readPageContext,
} from './page-context'

const CONFIG = {
  wgServer: '//zh.example.org',
  wgScriptPath: '/w',
  wgArticlePath: '/wiki/$1',
  wgUserId: null,
  wgUserName: null,
  wgUserLanguage: 'zh-cn',
}

describe('页面上下文推导', () => {
  it('协议相对的 wgServer 按页面协议补全 API 端点', () => {
    expect(apiEndpointOf(readPageContext(CONFIG))).toBe(
      `${location.protocol}//zh.example.org/w/api.php`
    )
  })

  it('匿名用户的 bootstrap 身份为 id 0', () => {
    expect(bootstrapOf(readPageContext(CONFIG)).user).toEqual({ id: 0, name: null })
  })

  it('mw.config 缺少站点变量时中止启动', () => {
    expect(() => readPageContext(undefined)).toThrow(MissingPageContextError)
  })

  it('读到的是浅拷贝，不受原对象后续修改影响', () => {
    const source = { ...CONFIG }
    const page = readPageContext(source)
    source.wgServer = 'changed'
    expect(page.wgServer).toBe('//zh.example.org')
  })
})

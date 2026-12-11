import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loginPage, pageLanguage } from '../src/login-page.ts'

test('preserves English and Simplified Chinese login options', () => {
  assert.equal(pageLanguage(), 'en')
  assert.equal(pageLanguage('fr-CA'), 'en')
  assert.equal(pageLanguage('en-US,zh-HK;q=0.8'), 'en')
  for (const tag of ['zh', 'zh-CN', 'zh-SG', 'zh-Hans', 'zh-Hans-HK']) {
    assert.equal(pageLanguage(tag), 'zh', tag)
  }
  assert.match(loginPage({ name: 'demo' }), /<html lang="en">/)
  assert.match(loginPage({ name: 'demo', language: 'zh' }), /<html lang="zh-CN">/)
})

test('supports Traditional Chinese regions and script tags', () => {
  for (const tag of ['zh-HK', 'zh-TW', 'zh-MO', 'zh-Hant', 'zh-Hant-HK', 'zh-hant-tw']) {
    assert.equal(pageLanguage(tag), 'zh-hant', tag)
  }
  assert.equal(pageLanguage('fr-CA, en-US;q=0.5, zh-Hant-HK;q=0.8'), 'zh-hant')
  assert.equal(pageLanguage('zh-HK;q=0, zh-CN;q=0.8'), 'zh')
  assert.equal(pageLanguage('xx_bad, *, zh-TW;q=0.8'), 'zh-hant')
})

test('renders the login and success views in Traditional Chinese', () => {
  const language = pageLanguage('zh-HK')
  const page = loginPage({ name: 'demo', language })
  assert.match(page, /<html lang="zh-Hant">/)
  assert.match(page, /連結 Wiki 帳號/)
  assert.match(page, /驗證並儲存/)
  assert.match(page, /如何取得機器人密碼/)
  const saved = loginPage({ name: 'demo', saved: { username: 'alice' }, language })
  assert.match(saved, /<html lang="zh-Hant">/)
  assert.match(saved, /設定完成！/)
  assert.match(saved, /<strong>alice<\/strong>/)
})

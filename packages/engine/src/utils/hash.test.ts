import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { md5, toHex } from './hash.js'

const expected = (input: string) => createHash('md5').update(input).digest('hex')

describe('MD5（用于计算 MediaWiki 文件哈希路径）', () => {
  it('与 node:crypto 结果一致', () => {
    for (const input of ['', 'hello', 'a'.repeat(1000), 'Example 文件.png']) {
      expect(toHex(md5(input))).toBe(expected(input))
    }
  })
})

// @vitest-environment happy-dom

import { render } from '@solidjs/web'
import { describe, expect, it, vi } from 'vitest'
import { FileLinks } from './FileLinks'

describe('FileLinks', () => {
  it.each([
    { title: '文件:Example.png', prefix: '文件' },
    { title: '  文件:Example.png  ', prefix: '文件' },
    { title: undefined, prefix: 'File' },
    { title: '', prefix: 'File' },
    { title: '  ', prefix: 'File' },
    { title: 'Example.png', prefix: 'File' },
    { title: ':Example.png', prefix: 'File' },
    { title: '文件:  ', prefix: 'File' },
  ])(
    'uses the $prefix namespace for wikitext with the supplied title $title',
    ({ title, prefix }) => {
      const onCopy = vi.fn()
      const onInsert = vi.fn()
      const container = document.createElement('div')
      const dispose = render(
        () => (
          <FileLinks
            filename="Example.png"
            title={title}
            labels={{ insert: 'Insert', copy: 'Copy', filename: 'File name' }}
            onCopy={onCopy}
            onInsert={onInsert}
          />
        ),
        container
      )
      try {
        const click = (label: string) => {
          const button = Array.from(container.querySelectorAll('button')).find(
            (button) => button.textContent?.trim() === label
          )
          expect(button).toBeDefined()
          button!.click()
        }

        click('Insert')
        click('File name')
        click(`[[${prefix}]]`)
        click('|thumb')

        expect(onInsert).toHaveBeenCalledExactlyOnceWith(`[[${prefix}:Example.png]]`)
        expect(onCopy.mock.calls).toEqual([
          ['Example.png'],
          [`[[${prefix}:Example.png]]`],
          [`[[${prefix}:Example.png|thumb]]`],
        ])
      } finally {
        dispose()
      }
    }
  )
})

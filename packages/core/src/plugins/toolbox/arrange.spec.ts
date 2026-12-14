// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { setupMockWiki } from '../../../dev/mock'
import { createBrowserInPageEdit, OfficialFeatures, readPageContext } from '../../browser'
import type { InPageEdit } from '@inpageedit/engine'

let ipe: ReturnType<typeof createBrowserInPageEdit>

beforeEach(async () => {
  setupMockWiki()
  ipe = createBrowserInPageEdit({ page: readPageContext() })
  ipe.plugin(OfficialFeatures)
  await ipe.start()
  await ipe.ready
})

afterEach(async () => {
  await ipe.stop()
})

const ours = () => ipe.toolbox.buttons().filter((b) => b.id.startsWith('t-'))
const domOrder = (group: string) =>
  [...ipe.toolbox.container!.querySelectorAll(`.ipe-toolbox__group--${group} [data-id^="t-"]`)]
    .filter((el) => el.tagName === 'LI')
    .map((el) => el.getAttribute('data-id'))

async function addButtons() {
  await new Promise<void>((resolve) =>
    ipe.plugin({
      inject: ['toolbox'],
      apply(ctx: InPageEdit) {
        for (const [id, index] of [
          ['t-a', 1],
          ['t-b', 2],
          ['t-c', 3],
        ] as const) {
          ctx.toolbox.addButton({ id, group: 'group2', icon: id, tooltip: id, index })
        }
        resolve()
      },
    })
  )
}

it('reorders and regroups buttons, and restores them when the arranging plugin goes', async () => {
  await addButtons()
  expect(ours().map((b) => b.id)).toEqual(['t-a', 't-b', 't-c'])

  let arranging!: InPageEdit
  const fork = ipe.plugin({
    inject: ['toolbox'],
    apply(ctx: InPageEdit) {
      arranging = ctx
      ctx.toolbox.arrange('t-c', { index: 0 })
      ctx.toolbox.arrange('t-b', { group: 'group1' })
    },
  })
  await new Promise((r) => setTimeout(r))
  expect(arranging).toBeDefined()
  expect(ours()).toEqual([
    { id: 't-b', group: 'group1', index: 2, tooltip: 't-b' },
    { id: 't-c', group: 'group2', index: 0, tooltip: 't-c' },
    { id: 't-a', group: 'group2', index: 1, tooltip: 't-a' },
  ])
  expect(domOrder('group2')).toEqual(['t-c', 't-a'])
  expect(domOrder('group1')).toEqual(['t-b'])

  fork.dispose()
  expect(ours().map((b) => `${b.group}:${b.id}`)).toEqual([
    'group2:t-a',
    'group2:t-b',
    'group2:t-c',
  ])
})

it('applies an arrangement to a button added later', async () => {
  ipe.plugin({
    inject: ['toolbox'],
    apply(ctx: InPageEdit) {
      ctx.toolbox.arrange('t-a', { index: 10 })
    },
  })
  await new Promise((r) => setTimeout(r))
  await addButtons()
  expect(ours().map((b) => b.id)).toEqual(['t-b', 't-c', 't-a'])
})

it('keeps the button element when an unrelated arrangement changes', async () => {
  await addButtons()
  const fork = ipe.plugin({
    inject: ['toolbox'],
    apply(ctx: InPageEdit) {
      ctx.toolbox.arrange('t-a', { index: 0 })
    },
  })
  await new Promise((r) => setTimeout(r))
  const before = ipe.toolbox.container!.querySelector('li[data-id="t-a"]')
  const other = ipe.plugin({
    inject: ['toolbox'],
    apply(ctx: InPageEdit) {
      ctx.toolbox.arrange('t-c', { index: 5 })
    },
  })
  await new Promise((r) => setTimeout(r))
  expect(ipe.toolbox.container!.querySelector('li[data-id="t-a"]')).toBe(before)
  other.dispose()
  fork.dispose()
})

it('keeps the button element when the same place is arranged again', async () => {
  await addButtons()
  let ctx!: InPageEdit
  ipe.plugin({
    inject: ['toolbox'],
    apply(c: InPageEdit) {
      ctx = c
    },
  })
  await new Promise((r) => setTimeout(r))
  const undo = ctx.toolbox.arrange('t-a', { group: 'group1', index: -1e6 })
  await new Promise((r) => setTimeout(r))
  const before = ipe.toolbox.container!.querySelector(
    '.ipe-toolbox__group--group1 li[data-id="t-a"]'
  )
  expect(before).not.toBeNull()
  undo()
  ctx.toolbox.arrange('t-a', { group: 'group1', index: -1e6 })
  await new Promise((r) => setTimeout(r))
  expect(ipe.toolbox.container!.querySelector('li[data-id="t-a"]')).toBe(before)
})

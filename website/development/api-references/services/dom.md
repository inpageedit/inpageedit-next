# ctx.dom

把 DOM 挂到页面上，插件卸载时自动移除。core 层，仅在浏览器中可用。

## `mount(parent, content, position = 'append'): () => void`

也挂在上下文上，通常写作 `ctx.mount()`。

| 参数 | 说明 |
| --- | --- |
| `parent: Element` | 参照元素 |
| `content: Node \| (() => JSX.Element)` | DOM 节点（包括 `DocumentFragment`），或返回 Solid JSX 的函数。函数会被渲染进一个 `display: contents` 的容器 |
| `position: MountPosition` | `'append'`、`'prepend'`：放进 `parent` 的末尾、开头；`'before'`、`'after'`：放在 `parent` 之前、之后 |

返回的函数立即移除挂载的内容（对 Solid 组件同时销毁它）；不调用时，内容在调用方插件卸载时移除。`DocumentFragment` 的子节点会被分别记录并移除。

```ts twoslash
const node = document.createElement('div')
node.textContent = 'hello'
const unmount = ctx.mount(document.body, node)
```

---
title: 工具盒 Toolbox
---

# 工具盒 Toolbox

用法与设置见[用户文档](/plugins/official/toolbox)。

服务名 `toolbox`（core）。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

- `addButton(button)`：添加按钮；`id` 相同时替换原按钮。按钮随调用方插件卸载自动移除，返回值是撤销函数。
- `toggle(force?)`：固定展开或取消固定，并记入偏好。
- `isOpened`：工具盒当前是否展开（固定或悬停）。
- `container`：工具盒的根元素。
- `buttons()`：按显示顺序列出当前所有按钮（先 `group1` 后 `group2`），每项是 `{ id, group, index?, tooltip }`，已应用 `arrange()` 的调整。
- `arrange(id, { group?, index? })`：覆盖某个按钮的分组和排序，不管它是谁添加的，之后才添加的按钮也生效。给让用户自定义工具盒布局的插件用；随调用方插件卸载自动撤销，同一个 `id` 以最后一次调用为准。

```ts
interface ToolboxButton {
  id: string
  /** group1：竖排；group2：横排；auto（默认）：放进按钮较少的一组 */
  group?: 'auto' | 'group1' | 'group2'
  /** DOM 节点、字符串，或返回 Solid JSX 的函数 */
  icon: Node | string | (() => JSX.Element)
  /** 语言切换时重新求值 */
  tooltip?: string | (() => string)
  disabled?: boolean | (() => boolean)
  onClick?: (event: MouseEvent) => void
  /** 排序：小的在前，可以为负数或 Infinity；不写时视为 0，排在显式写 0 的按钮之前 */
  index?: number
}
```

```js twoslash
;(window.__IPE_MODULES__ ||= []).push({
  name: 'my-button',
  inject: ['toolbox'],
  apply(ctx) {
    ctx.toolbox.addButton({
      id: 'my-button',
      group: 'group2',
      icon: '⭐',
      tooltip: '我的按钮',
      onClick: () => alert('hi'),
    })
  },
})
```

按钮的颜色用 CSS 变量 `--ipe-toolbox-btn-color` 设置（不要直接设 `background`），按钮下方立体边缘的深色由它算出。按钮元素的 id 是 `ipe-toolbox__<id>-btn`：

```css
#ipe-edit-toolbox #ipe-toolbox__my-button-btn {
  --ipe-toolbox-btn-color: #8e24aa;
}
```

## 事件

| 事件                     | 参数            | 说明                   |
| ------------------------ | --------------- | ---------------------- |
| `toolbox/toggle`         | `{ opened }`    | 工具盒被固定或取消固定 |
| `toolbox/button-clicked` | `{ id, event }` | 某个按钮被点击         |

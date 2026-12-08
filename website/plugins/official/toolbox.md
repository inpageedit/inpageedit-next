---
title: 工具盒 Toolbox
---

# 工具盒 Toolbox

**工具盒**是悬浮在页面右下角的按钮组，是大多数功能的入口。

## 使用方式

- **悬停展开**：鼠标移到工具盒上时展开，移开后收起。
- **固定展开**：点击 `+` 按钮把工具盒固定为展开状态，再点一次取消。这个状态会记到设置 `toolbox.alwaysShow` 中。
- **按钮**：分为竖排和横排两组。竖排：[快速编辑](./quick-edit.md)、[快速移动](./quick-move.md)、[快速重定向](./quick-redirect.md)；横排：[快速上传](./quick-upload.md)、[设置面板](./preferences.md)。第三方插件也可以往工具盒中加按钮。按钮的提示文字会随界面语言切换。

快速编辑按钮在不能编辑的页面（如特殊页面）上是禁用的。

## 设置

在设置面板「通用」分页的「工具盒」中（命名空间 `toolbox`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `alwaysShow` | `false` | 默认展开工具盒 |

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('toolbox', { alwaysShow: true })
})
```

这一项被代码锁定时，点击 `+` 仍可在当前页面临时切换，但不会保存。

## 开发者参考

服务名 `toolbox`（core）。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

- `addButton(button)`：添加按钮；`id` 相同时替换原按钮。按钮随调用方插件卸载自动移除，返回值是撤销函数。
- `toggle(force?)`：固定展开或取消固定，并记入偏好。
- `isOpened`：工具盒当前是否展开（固定或悬停）。
- `container`：工具盒的根元素。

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

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `toolbox/toggle` | `{ opened }` | 工具盒被固定或取消固定 |
| `toolbox/button-clicked` | `{ id, event }` | 某个按钮被点击 |

---
title: 快速移动 Quick Move
---

# 快速移动 Quick Move

**快速移动**在弹窗中移动（重命名）页面，不用打开 `Special:MovePage`。

## 打开方式

点击[工具盒](./toolbox.md)中的移动按钮。在可以编辑的页面上，「移动自」会自动填入当前页面。

## 移动表单

- **移动自 / 移动至**：两栏之间的按钮可以交换来源和目标。
- **移动讨论页**、**移动子页面**（MediaWiki 一次最多移动 100 个子页面）：默认不勾选。
- **移动而不留重定向**：只有拥有 `suppressredirect` 权限的用户能看到。
- **理由**：自动填入默认理由。

移动的是当前正在查看的页面时，移动成功后会跳转到新标题；否则显示成功提示。

## 设置

在设置面板「编辑器」分页的「快速移动选项」中（命名空间 `quickMove`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `reason` | `[IPE-NEXT] Quick move` | 默认移动理由 |

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickMove', { reason: '整理页面标题' })
})
```

## 开发者参考

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickMove`（engine，逻辑）

- `move({ from, to, reason?, movetalk?, movesubpages?, noredirect? })`：移动页面，返回 `action=move` 的结果。没有传入的开关都视为关闭，`reason` 默认取偏好。被事件监听器中止时抛出 `QuickMoveAbortError`。
- `normalize(options)`：去掉标题首尾空白、补全默认值，并检查来源与目标是否为空或相同；不合法时抛出带翻译文字的错误。
- `prefs`：`quickMove` 命名空间的偏好句柄。

### `quickMoveUI`（core，界面）

- `open({ from?, to?, reason?, movetalk?, movesubpages?, noredirect? })`：打开移动表单并返回窗口；不传 `from` 时移动当前页面。

### Slots

`quick-move-ui/opened` 的参数中带有 `slots`：

| Slot | 位置 |
| --- | --- |
| `notices` | 表单顶部 |
| `options` | 各选项之后 |
| `footer` | 表单末尾 |

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-move/before-submit` | `options` | 可拦截。移动之前，可原地修改 `options`；返回值表示中止原因 |
| `quick-move/moved` | `options, result, { from, to }`（WikiTitle） | 移动完成 |
| `quick-move-ui/opened` | `{ options, modal, root, slots }` | 移动表单已显示 |

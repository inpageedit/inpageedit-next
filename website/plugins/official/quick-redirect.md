---
title: 快速重定向 Quick Redirect
---

# 快速重定向 Quick Redirect

**快速重定向**在弹窗中创建重定向页面。

## 打开方式

点击[工具盒](./toolbox.md)中的重定向按钮。在可以编辑的页面上，「重定向至」会自动填入当前页面，你只需要填写「重定向自」，也就是要新建的重定向页面。

## 重定向表单

- **重定向自 / 重定向至**：两栏之间的按钮可以交换来源和目标。页面不能重定向到自身。
- **理由**：自动填入默认理由，作为编辑摘要。
- **即使来源页面已存在也强制创建重定向**：默认不勾选，此时来源页面已存在会保存失败；勾选后会用重定向覆盖已有页面。

重定向页面的内容是 `#REDIRECT [[:目标]]`。目标前的冒号保证指向分类或文件的重定向仍然是链接，而不会把重定向页面加入分类或嵌入文件。

## 设置

在设置面板「编辑器」分页的「快速重定向选项」中（命名空间 `quickRedirect`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `reason` | `[IPE-NEXT] Quick redirect` | 默认理由 |

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickRedirect', { reason: '创建重定向' })
})
```

## 开发者参考

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickRedirect`（engine，逻辑）

- `create({ from, to, reason?, overwrite? })`：把 `from` 创建为指向 `to` 的重定向，返回编辑结果。`reason` 默认取偏好；不传 `overwrite` 时 `from` 已存在会失败（`articleexists`）。被事件监听器中止时抛出 `QuickRedirectAbortError`。
- `normalize(options)`：去掉标题首尾空白、补全默认值，并检查来源与目标；不合法时抛出带翻译文字的错误。
- `prefs`：`quickRedirect` 命名空间的偏好句柄。

engine 还导出了 `redirectText(target)`，返回重定向页面的 wikitext。

### `quickRedirectUI`（core，界面）

- `open({ from?, to?, reason?, overwrite? })`：打开重定向表单并返回窗口；`from` 和 `to` 都不传时，目标默认为当前页面。

### Slots

`quick-redirect-ui/opened` 的参数中带有 `slots`：

| Slot | 位置 |
| --- | --- |
| `notices` | 表单顶部 |
| `options` | 各选项之后 |
| `footer` | 表单末尾 |

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-redirect/before-submit` | `options` | 可拦截。保存之前，可原地修改 `options`；返回值表示中止原因 |
| `quick-redirect/created` | `options, result, { from, to }`（WikiTitle） | 重定向已创建 |
| `quick-redirect-ui/opened` | `{ options, modal, root, slots }` | 重定向表单已显示 |

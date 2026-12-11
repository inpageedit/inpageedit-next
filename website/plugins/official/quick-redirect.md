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
- **即使来源页面已存在也强制创建重定向**：默认不勾选。不勾选时如果来源页面已存在，会弹出对话框让你选择：用重定向**覆盖**它、改为**快速编辑**它，或者**取消**。来源是带有已上传文件的文件页时，对话框会额外提醒：在文件页上建立重定向可能达不到预期效果。勾选后直接用重定向覆盖已有页面。

重定向页面的内容是 `#REDIRECT [[:目标]]`。目标前的冒号保证指向分类或文件的重定向仍然是链接，而不会把重定向页面加入分类或嵌入文件。

## 设置

在设置面板「编辑器」分页的「快速重定向选项」中（命名空间 `quickRedirect`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `reason` | `[IPE-NEXT] Quick redirect` | 默认理由 |

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickRedirect', { reason: '创建重定向' })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：快速重定向 Quick Redirect](/development/api-references/features/quick-redirect)。

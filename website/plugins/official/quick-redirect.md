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

来源页面已存在时，快速重定向不会覆盖它。你可以选择编辑来源页面；有删除权限时，也可以选择快速删除，填写删除理由并另行确认。删除不会自动创建重定向，完成后需重新提交表单。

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

本功能的服务接口、slots 与事件见 [API 参考：快速重定向 Quick Redirect](/development/api-references/features/quick-redirect)。

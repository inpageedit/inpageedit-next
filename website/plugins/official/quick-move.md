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

| 键             | 默认值                  | 说明                   |
| -------------- | ----------------------- | ---------------------- |
| `reason`       | `[IPE-NEXT] Quick move` | 默认移动理由           |
| `movetalk`     | `true`                  | 默认勾选「移动讨论页」 |
| `movesubpages` | `true`                  | 默认勾选「移动子页面」 |

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickMove', { reason: '整理页面标题' })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：快速移动 Quick Move](/development/api-references/features/quick-move)。

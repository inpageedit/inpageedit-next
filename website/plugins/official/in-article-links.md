---
title: 页内链 In-Article Links
---

# 页内链 In-Article Links

**页内链**在页面正文（`#mw-content-text`）的链接旁加上小按钮，点击后直接用 IPE 打开，而不是跳转：

- **编辑链接**旁加上[快速编辑](./quick-edit.md)按钮：包括段落编辑链接、`action=edit` 链接、`Special:Edit/…`、`Special:NewSection/…` 以及红链。段落编辑只编辑该段落；带 `oldid` 的链接基于该版本编辑；嵌入模板的段落会编辑那个模板。带 `preload`、`redo` 参数的链接需要真正的编辑页面，不加按钮。
- **差异链接**旁加上[快速差异](./quick-diff.md)按钮：包括 `?diff=…&oldid=…`、`?diff=123` 和 `Special:Diff/…`。

正文被 MediaWiki 或小工具替换（例如实时预览、无刷新加载）之后，按钮会重新加上。快速编辑或快速差异没有加载时（例如 `minimal` [功能组合](./presets.md)下没有页内链），对应的按钮不会出现。

## 设置

在设置面板的「页内链」分页中（命名空间 `inArticleLinks`）。改动后立即生效，不需要刷新页面。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `enable` | `true` | 启用页内链 |
| `quickEdit` | `true` | 在编辑链接旁显示快速编辑按钮 |
| `redlinks` | `true` | 在红链旁也显示快速编辑按钮 |
| `quickDiff` | `true` | 在差异链接旁显示快速差异按钮 |

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('inArticleLinks', { redlinks: false })
})
```

## 开发者参考

服务名 `inArticleLinks`（core）。按钮的 class 是 `ipe-in-article-link`。

- `parseAnchor(anchor)`：解析一个 `<a>` 元素指向的 wiki 页面，返回 `InArticleLink`（标题、页面 ID、参数、`action`，以及 `kind`、`external`、`redlink`），不是 wiki 链接时返回 `null`。结果按元素缓存。
- `scanAnchors(parent?, filter?)`：解析 `parent`（默认是正文）中所有 wiki 链接，可按条件过滤。
- `prefs`：`inArticleLinks` 命名空间的偏好句柄。

要在链接旁加上自己的按钮，可以用 `quickEditUI.createLink()` / `quickDiffUI.createLink()` 生成链接，再用 `ctx.mount(anchor, link, 'after')` 插入。

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `in-article-links/anchor-parsed` | `{ anchor, info }` | 正文中的 wiki 链接第一次被解析 |
| `in-article-links/anchor-clicked` | `{ anchor, info, event, action }` | 链接旁的按钮被点击，`action` 为 `'quickEdit'` 或 `'quickDiff'` |

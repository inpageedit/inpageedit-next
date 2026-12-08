---
title: 页内链 In-Article Links
---

# 页内链 In-Article Links

用法与设置见[用户文档](/plugins/official/in-article-links)。

服务名 `inArticleLinks`（core）。按钮的 class 是 `ipe-in-article-link`。

- `parseAnchor(anchor)`：解析一个 `<a>` 元素指向的 wiki 页面，返回 `InArticleLink`（标题、页面 ID、参数、`action`，以及 `kind`、`external`、`redlink`），不是 wiki 链接时返回 `null`。结果按元素缓存。
- `scanAnchors(parent?, filter?)`：解析 `parent`（默认是正文）中所有 wiki 链接，可按条件过滤。
- `prefs`：`inArticleLinks` 命名空间的偏好句柄。

要在链接旁加上自己的按钮，可以用 `quickEditUI.createLink()` / `quickDiffUI.createLink()` 生成链接，再用 `ctx.mount(anchor, link, 'after')` 插入。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `in-article-links/anchor-parsed` | `{ anchor, info }` | 正文中的 wiki 链接第一次被解析 |
| `in-article-links/anchor-clicked` | `{ anchor, info, event, action }` | 链接旁的按钮被点击，`action` 为 `'quickEdit'` 或 `'quickDiff'` |

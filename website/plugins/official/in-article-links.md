---
title: 页内链 In-Article Links
---

# 页内链 In-Article Links

**页内链**在页面正文（`#mw-content-text`）的链接旁加上小按钮，点击后直接用 IPE 打开，而不是跳转。查看旧版本时，页面顶部「上一版本 / 下一版本」一行中的差异链接也会加上按钮：

- **编辑链接**旁加上[快速编辑](./quick-edit.md)按钮：包括段落编辑链接、`action=edit` 链接、`Special:Edit/…`、`Special:NewSection/…` 以及红链。段落编辑只编辑该段落；带 `oldid` 的链接基于该版本编辑；嵌入模板的段落会编辑那个模板。带 `preload`、`undo` 参数的链接需要真正的编辑页面，不加按钮；TemplateData 的「编辑模板数据」（带 `templatedata=edit`）和特殊页面自己的 `action=edit` 链接（如 `Special:Interwiki` 表格里的「编辑」）也不加。
- **差异链接**旁加上[快速差异](./quick-diff.md)按钮：包括 `?diff=…&oldid=…`、`?diff=123` 和 `Special:Diff/…`。

正文被 MediaWiki 或小工具替换（例如实时预览、无刷新加载）之后，按钮会重新加上。快速编辑或快速差异被[关闭](./features.md)时，对应的按钮不会出现。

## 设置

在设置面板的「页内链」分页中（命名空间 `inArticleLinks`）。改动后立即生效，不需要刷新页面。分页底部有一段示例，随开关即时显示正文链接后会出现哪些按钮。

| 键          | 默认值 | 说明                         |
| ----------- | ------ | ---------------------------- |
| `enable`    | `true` | 启用页内链                   |
| `quickEdit` | `true` | 在编辑链接旁显示快速编辑按钮 |
| `redlinks`  | `true` | 在红链旁也显示快速编辑按钮   |
| `quickDiff` | `true` | 在差异链接旁显示快速差异按钮 |

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('inArticleLinks', { redlinks: false })
})
```

## 样式 {#style}

站点可以在 CSS 中设置下面这些变量来调整按钮的样式，任意选择器都能生效：

| 变量                                    | 默认值        |
| --------------------------------------- | ------------- |
| `--ipe-page-link-margin`                | `0 0 0 0.2em` |
| `--ipe-page-link-padding`               | `0`           |
| `--ipe-page-link-font-weight`           | `inherit`     |
| `--ipe-page-link-text-decoration`       | `none`        |
| `--ipe-page-link-hover-text-decoration` | `underline`   |

```css [MediaWiki:Common.css]
/* 段落编辑链接旁的快速编辑按钮：去掉左边距 */
.mw-editsection .ipe-in-article-link {
  --ipe-page-link-margin: 0;
}
```

按钮的颜色跟随皮肤的链接颜色。其余属性（边框、背景等）被 IPE 重置过，以免皮肤的链接样式影响按钮；确实要改它们或颜色时，选择器要带上 `:not(#ipe-_)`，例如 `.mw-editsection .ipe-in-article-link:not(#ipe-_)`，才能达到 IPE 自身规则的优先级。

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：页内链 In-Article Links](/development/api-references/features/in-article-links)。

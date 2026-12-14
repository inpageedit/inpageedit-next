---
title: 快速差异 Quick Diff
---

# 快速差异 Quick Diff

**快速差异**在窗口中显示两个修订版本之间、或编辑框中的文本与已保存内容之间的差异，不用跳转到差异页面。

## 打开方式

- **快速编辑窗口**：切到「差异」选项卡，点击底栏的「差异」按钮，或按 `Ctrl+D`（Mac 上为 `⌘D`），查看「已保存的内容 → 编辑框中的文本」。没有改动时显示「无更改」。新建页面和新建段落时没有这个选项卡。
- **页面历史**：在页面的历史记录（`action=history`）中，「比较选定版本」按钮旁会出现「快速差异」按钮，对比勾选的两个版本。
- **页内链**：启用[页内链](./in-article-links.md)后，正文中的差异链接（`?diff=…`、`Special:Diff/…`）旁会出现快速差异按钮。
- **编辑冲突**：[快速编辑](./quick-edit.md#编辑冲突)保存遇到冲突时，自动打开「最新版本 → 你的文本」的差异。

## 差异窗口

- 标题显示对比的两个页面和版本号；两侧分别列出版本的作者（附讨论、贡献、封禁链接）、时间和编辑摘要。
- 对比的是修订版本时，可以用「← 上一版本」「下一版本 →」在历史中前后翻看，每个版本旁有快速编辑入口；底栏的「原始比较页面」跳转到 MediaWiki 的差异页面。
- 快速差异窗口和快速编辑的「差异」选项卡都能切换「双栏／单栏」，选择会记住。不支持单栏的对比会显示双栏。
- 差异表格使用 wiki 自己的 `mediawiki.diff.styles` 样式，字体与快速编辑的编辑框一致。

## 设置

在设置面板「编辑器」分页的「快速差异选项」中（命名空间 `quickDiffUI`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `layout` | `table` | 差异布局：`table` 为双栏，`inline` 为单栏 |
| `keyshortcut` | `mod-d` | 在快速编辑窗口中切到差异的快捷键，在差异中再按一次回到编辑；留空则禁用 |

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickDiffUI', { keyshortcut: '' })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：快速差异 Quick Diff](/development/api-references/features/quick-diff)。

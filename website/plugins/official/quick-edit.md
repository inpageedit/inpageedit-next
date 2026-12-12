---
title: 快速编辑 Quick Edit
---

# 快速编辑 Quick Edit

**快速编辑**是 InPageEdit 最核心的功能：在当前页面上弹出编辑窗口，不用跳转到编辑页就能编辑整页、某个段落、新建段落、创建页面，或基于历史版本编辑。

## 打开方式

- **工具盒**：点击[工具盒](./toolbox.md)中的铅笔按钮，编辑当前页面。如果地址中带有 `oldid`（正在查看历史版本），则基于该版本编辑。特殊页面等不能编辑的页面上，按钮是禁用的。
- **页内链**：启用[页内链](./in-article-links.md)后，正文中指向编辑页的链接（「编辑源代码」、段落编辑链接、红链等）旁会出现快速编辑按钮，点击后只编辑对应的页面或段落。
- **其他窗口**：[使用情况](./quick-usage.md)列出的每个模板、[快速差异](./quick-diff.md)窗口中的每个版本都带有快速编辑入口。

## 编辑窗口

在电脑上，编辑窗口默认是浮动窗口：没有遮罩、可以拖动标题栏移动，可以同时打开多个页面的编辑窗口，点击哪个窗口它就到最前。更喜欢专注编辑的话，可以在设置中关闭「以浮动窗口打开快速编辑」，窗口会改为带遮罩的样式，并可以设置点击遮罩关闭。再次打开已经在编辑的同一页面、同一段落时，不会新开窗口，而是把原来的窗口提到最前并闪一下。在手机上，编辑窗口占满整个屏幕。

- **选项卡**：编辑框上方有「编辑」「预览」「差异」三个选项卡，分别来自快速编辑、[快速预览](./quick-preview.md)和[快速差异](./quick-diff.md)。切到预览或差异时按编辑框当前的内容显示，切回「编辑」时光标和滚动位置不变。
- **提示**：页面不存在时提示将新建页面；基于历史版本编辑时提示内容不是最新的。
- **编辑框**：编辑框的 id 是 `wpTextbox1`（页面上已有同 id 元素时除外），依赖这个 id 的编辑器小工具可以直接使用。
- **摘要**：自动填入默认摘要，见下文[编辑摘要](#summary)。新建段落时，摘要框换成「章节标题」，它会成为新段落的二级标题。
- **保存选项**：「小编辑」「保存后刷新网页」（正在阅读的就是所编辑的页面时默认勾选；在差异、历史等页面上，或编辑的是别的页面时默认不勾选；还有其他快速编辑窗口开着时不刷新，以免丢掉它们），以及监视列表的四个选项：遵循 MW 首选项 / 保持当前状态 / 添加到监视列表 / 从监视列表移除。
- **底栏按钮**：「提交」，以及切换到对应选项卡的「预览」「差异」。
- **快捷键**：在编辑窗口中按 `Ctrl+S` 提交，`Ctrl+I` 切到预览，`Ctrl+D` 切到差异；Mac 上用 `⌘` 代替 `Ctrl`。这些快捷键都可以在设置中修改或清空；录入和其他快捷键重复的组合时，会询问是否把它从原来的设置项中移除。也可以单独设置「作为小编辑保存」的快捷键，默认不绑定。按下后会先勾选「小编辑」再提交；保存失败时仍保持勾选，便于重试。
- **未保存提醒**：改动过内容后关闭窗口，会询问是否放弃更改；关闭或刷新浏览器标签页时，浏览器也会提醒。

### 编辑冲突

提交时如果页面在你打开编辑窗口之后被别人编辑、创建或删除，快速编辑会：

1. 自动载入页面的最新版本，编辑框中你的文本保持不变；
2. 弹出「编辑冲突」提示，并打开一个差异窗口，显示「最新版本 → 你的文本」，其中包括你的保存会覆盖掉的他人改动；
3. 你检查之后再次提交，会以最新版本为基准保存你的文本。

段落编辑冲突时只对比该段落。

## 设置

在设置面板的「编辑器」分页中。

**快速编辑选项**（命名空间 `quickEdit`）

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `summary` | `{section.autocomment} [IPE-NEXT] Quick edit` | 默认编辑摘要 |
| `summaryOldRevision` | `{section.autocomment} [IPE-NEXT] Quick edit (From {revision.permalink})` | 基于历史版本编辑时的默认摘要 |
| `minor` | `false` | 默认勾选「小编辑」 |
| `watchlist` | `preferences` | 监视列表的默认选项：`preferences`（遵循 MW 首选项）、`nochange`、`watch`、`unwatch` |

**快速编辑窗口**（命名空间 `quickEditUI`）

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `floatingWindow` | `true` | 在电脑上以浮动窗口打开：无遮罩、可拖动、可多开；关闭后带遮罩。不适用于窄屏，窄屏上始终是带遮罩的全屏窗口 |
| `outSideClose` | `true` | 点击遮罩关闭编辑器窗口；浮动窗口没有遮罩，开启 `floatingWindow` 时不可用 |
| `editFont` | `preferences` | 编辑框字体：`preferences`（遵循 MediaWiki 首选项中的编辑区字体）、`monospace`、`sans-serif`、`serif`，或任意 CSS `font-family` |
| `keyshortcutSave` | `mod-s` | 提交的快捷键，留空则禁用 |
| `keyshortcutSaveMinor` | 空 | 作为小编辑提交的快捷键，留空则禁用 |

预览和差异的快捷键分别是 [`quickPreviewUI.keyshortcut`](./quick-preview.md#设置) 和 [`quickDiffUI.keyshortcut`](./quick-diff.md#设置)。

### 编辑摘要 {#summary}

摘要是模板：`{变量}` 会被替换成对应的值，模板永远不会执行代码。可用的变量：

| 变量 | 内容 |
| --- | --- |
| `{page.title}` | 页面标题 |
| `{page.isNew}` | 页面是否不存在（将被创建） |
| `{section.number}` | 段落编号，`0` 是首段 |
| `{section.heading}` | 段落标题 |
| `{section.autocomment}` | 段落自动摘要，形如 `/* 段落标题 */`；编辑首段时为 `/* */`，编辑整页或新建段落时为空 |
| `{revision.id}` | 被编辑的修订版本号 |
| `{revision.isOld}` | 是否在编辑历史版本 |
| `{revision.permalink}` | 该版本的固定链接，形如 `[[Special:Permalink/123|#123]]` |

只在编辑段落时存在 `section`，只在页面已存在时存在 `revision`；不存在的变量替换为空。用 `{#section}…{/section}` 包住的部分只在 `section` 存在时输出，`{^section}…{/section}` 则相反。需要输出字面的 `{` 时写成 `\{`。完整语法见[国际化：模板语法](/development/plugins-101/6.i18n#模板语法)。

站点可以为所有人设置默认摘要：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickEdit', {
    summary: '{section.autocomment} 快速编辑',
    minor: true,
  })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：快速编辑 Quick Edit](/development/api-references/features/quick-edit)。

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

- **提示**：页面不存在时提示将新建页面；基于历史版本编辑时提示内容不是最新的。
- **编辑框**：编辑框的 id 是 `wpTextbox1`（页面上已有同 id 元素时除外），依赖这个 id 的编辑器小工具可以直接使用。
- **摘要**：自动填入默认摘要，见下文[编辑摘要](#summary)。新建段落时，摘要框换成「章节标题」，它会成为新段落的二级标题。
- **保存选项**：「小编辑」「保存后刷新页面」（默认勾选），以及监视列表的四个选项：遵循 MW 首选项 / 保持当前状态 / 添加到监视列表 / 从监视列表移除。
- **底栏按钮**：「提交」，以及[快速预览](./quick-preview.md)提供的「预览」和[快速差异](./quick-diff.md)提供的「差异」。
- **快捷键**：在编辑窗口中按 `Ctrl+S` 提交，`Ctrl+I` 预览，`Ctrl+D` 查看差异。三个快捷键都可以在设置中修改或清空。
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
| `outSideClose` | `true` | 点击窗口外部时关闭窗口 |
| `editFont` | `preferences` | 编辑框字体：`preferences`（遵循 MediaWiki 首选项中的编辑区字体）、`monospace`、`sans-serif`、`serif`，或任意 CSS `font-family` |
| `keyshortcutSave` | `ctrl-s` | 提交的快捷键，留空则禁用 |

预览和差异的快捷键分别是 [`quickPreviewUI.keyshortcut`](./quick-preview.md#设置) 和 [`quickDiffUI.keyshortcut`](./quick-diff.md#设置)。

### 编辑摘要 {#summary}

摘要是模板：`{变量}` 会被替换成对应的值，模板永远不会执行代码。可用的变量：

| 变量 | 内容 |
| --- | --- |
| `{page.title}` | 页面标题 |
| `{page.isNew}` | 页面是否不存在（将被创建） |
| `{section.number}` | 段落编号，`0` 是首段 |
| `{section.heading}` | 段落标题 |
| `{section.autocomment}` | 段落自动摘要，形如 `/* 段落标题 */`；编辑首段时为空 |
| `{revision.id}` | 被编辑的修订版本号 |
| `{revision.isOld}` | 是否在编辑历史版本 |
| `{revision.permalink}` | 该版本的固定链接，形如 `[[Special:Permalink/123|#123]]` |

只在编辑段落时存在 `section`，只在页面已存在时存在 `revision`；不存在的变量替换为空。用 `{#section}…{/section}` 包住的部分只在 `section` 存在时输出，`{^section}…{/section}` 则相反。需要输出字面的 `{` 时写成 `\{`。完整语法见[国际化：模板语法](/development/plugins-101/6.i18n#模板语法)。

站点可以为所有人设置默认摘要：

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickEdit', {
    summary: '{section.autocomment} 快速编辑',
    minor: true,
  })
})
```

## 开发者参考

快速编辑分为两个服务。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickEdit`（engine，逻辑）

不显示界面，负责加载和保存。

- `load(options)`：加载页面，返回 `QuickEditSession`。`options` 可含 `title`、`pageId`、`revision`、`section`（数字为段落，`'new'` 为新段落，省略为整页），以及覆盖偏好的 `summary`、`minor`。
- `submit(session, { text, summary, minor, watchlist })`：保存。遇到冲突时会把 `session` 原地刷新为最新版本，并抛出 `QuickEditConflictError`；再次 `submit` 即以最新版本为基准保存。同一个 session 保存成功后不能再次提交，需要 `refresh(session)` 或重新 `load()`。
- `refresh(session)`：把 session 原地刷新为页面最新版本。
- `renderSummary(session)`：按偏好中的模板生成默认摘要。
- `prefs`：`quickEdit` 命名空间的偏好句柄。

被事件监听器中止时，`load` 和 `submit` 抛出 `QuickEditAbortError`。

### `quickEditUI`（core，界面）

- `open(options?)`：打开编辑窗口，返回 `QuickEditView`；加载失败或用户在加载完成前关闭窗口时返回 `undefined`。不传目标时编辑当前页面。`options` 与 `quickEdit.load()` 相同，另加 `reloadAfterSave`（默认 `true`）。
- `createLink(target, { label?, icon? })`：生成一个点击后打开快速编辑的链接，用于放进页面内容。
- `editFont()`：按偏好计算编辑框字体的 class 和 `font-family`。
- `prefs`：`quickEditUI` 命名空间的偏好句柄。

`QuickEditView` 包含 `session`、`modal`、`textarea`、`getText()` / `setText()`、`getSummary()` / `setSummary()` 和 `slots`。`root` 是表单元素，其内部结构不是稳定接口。

### Slots

监听 `quick-edit-ui/opened`，用 `ctx.mount(view.slots.<名称>, el)` 往窗口里加内容（见[扩展界面：slots](/development/plugins-101/2.event#扩展界面-slots)）：

| Slot | 位置 |
| --- | --- |
| `notices` | 编辑框上方的提示区 |
| `toolbar` | 编辑框正上方，放编辑工具栏 |
| `afterEditor` | 编辑框下方 |
| `options` | 保存选项旁 |
| `footer` | 表单末尾 |

底栏按钮用 `view.modal.addButton({ side: 'left', ... })` 添加。

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-edit/before-load` | `{ target }` | 可拦截。获取页面之前，可原地修改 `target`；返回值表示中止原因 |
| `quick-edit/loaded` | `session` | 页面已加载 |
| `quick-edit/before-submit` | `session, submission` | 可拦截。保存之前，可原地修改 `submission` |
| `quick-edit/submitted` | `session, submission, result` | 保存成功 |
| `quick-edit/conflict` | `session, submission, error` | 编辑冲突，`session` 已是最新版本 |
| `quick-edit-ui/loading` | `{ options, modal }` | 窗口已显示，页面加载中 |
| `quick-edit-ui/opened` | `view` | 编辑表单就绪 |
| `quick-edit-ui/conflict` | `view, { text }` | 窗口中的保存遇到冲突 |
| `quick-edit-ui/closed` | `view` | 编辑窗口关闭 |

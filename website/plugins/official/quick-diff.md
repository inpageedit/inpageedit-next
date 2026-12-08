---
title: 快速差异 Quick Diff
---

# 快速差异 Quick Diff

**快速差异**在窗口中显示两个修订版本之间、或编辑框中的文本与已保存内容之间的差异，不用跳转到差异页面。

## 打开方式

- **快速编辑窗口**：点击底栏的「差异」按钮，或按 `Ctrl+D`，查看「已保存的内容 → 编辑框中的文本」。没有改动时只提示「无更改」。新建页面和新建段落时没有这个按钮。
- **页面历史**：在页面的历史记录（`action=history`）中，「比较选定版本」按钮旁会出现「快速差异」按钮，对比勾选的两个版本。
- **页内链**：启用[页内链](./in-article-links.md)后，正文中的差异链接（`?diff=…`、`Special:Diff/…`）旁会出现快速差异按钮。
- **编辑冲突**：[快速编辑](./quick-edit.md#编辑冲突)保存遇到冲突时，自动打开「最新版本 → 你的文本」的差异。

## 差异窗口

- 标题显示对比的两个页面和版本号；两侧分别列出版本的作者（附讨论、贡献、封禁链接）、时间和编辑摘要。
- 对比的是修订版本时，可以用「← 上一版本」「下一版本 →」在历史中前后翻看，每个版本旁有快速编辑入口；底栏的「原始比较页面」跳转到 MediaWiki 的差异页面。
- 差异表格使用 wiki 自己的 `mediawiki.diff.styles` 样式，字体与快速编辑的编辑框一致。

## 设置

在设置面板「编辑器」分页的「快速差异选项」中（命名空间 `quickDiffUI`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `keyshortcut` | `ctrl-d` | 在快速编辑窗口中打开差异的快捷键，留空则禁用 |

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickDiffUI', { keyshortcut: '' })
})
```

## 开发者参考

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickDiff`（engine，逻辑）

- `compare(options)`：调用 `action=compare`（[参数](https://www.mediawiki.org/wiki/API:Compare)），默认请求表格形式的差异和两侧的版本号、作者、摘要、大小、时间，返回 `CompareResult`（`body` 是差异表格的行）。
- `compareRevisions(fromrev, to)`：对比两个版本；`to` 可以是版本号，或 `'prev'`、`'next'`、`'cur'`。
- `compareText(fromtext, totext, title)`：把两段文本当作 `title` 的内容对比。
- `compareWithCurrent(title, text)`：对比 `title` 的最新版本与 `text`。

### `quickDiffUI`（core，界面）

- `open(compare, { modal?, modalOptions? })`：对比并在窗口中显示，立即返回窗口，结果加载后填入。`compare` 是任意 `action=compare` 参数，例如 `{ fromrev: 123, torelative: 'prev' }`。传入 `modal` 时复用该窗口。
- `createLink(compare, { label?, icon? })`：生成一个点击后打开差异的链接，用于放进页面内容。
- `prefs`：`quickDiffUI` 命名空间的偏好句柄。

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-diff/before-compare` | `{ options }` | 可拦截。调用 API 之前，可原地修改 `options`；返回值表示中止原因 |
| `quick-diff/compared` | `{ options, compare }` | 对比完成 |
| `quick-diff-ui/loaded` | `{ modal, options, compare }` | 差异窗口显示了对比结果 |

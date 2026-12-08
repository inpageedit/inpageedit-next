---
title: 快速预览 Quick Preview
---

# 快速预览 Quick Preview

**快速预览**把 wikitext 解析成页面效果显示在窗口中，不保存任何内容；也可以预览图片、音视频和 PDF 文件。

## 打开方式

- **快速编辑窗口**：点击底栏的「预览」按钮，或按 `Ctrl+I`。预览按被编辑页面的标题解析（`{{PAGENAME}}` 等魔术字会正确展开），新建段落时会带上章节标题。再次预览会复用同一个预览窗口。
- **使用情况**：[使用情况](./quick-usage.md)的「使用的图片」列表中，每个文件旁的「预览」链接会在窗口中显示该文件。

从快速编辑打开的预览窗口没有遮罩、可以拖动，编辑窗口关闭时一起关闭。预览结果底部列出页面所属的分类（隐藏分类除外）。

## 设置

在设置面板「编辑器」分页的「快速预览选项」中（命名空间 `quickPreviewUI`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `keyshortcut` | `ctrl-i` | 在快速编辑窗口中打开预览的快捷键，留空则禁用 |

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickPreviewUI', { keyshortcut: 'ctrl-shift-p' })
})
```

## 开发者参考

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickPreview`（engine，逻辑）

- `parseWikitext(text, { title?, params? })`：通过 `action=parse` 解析 wikitext，返回解析结果（HTML、分类、链接、模板、段落等）。`title` 默认为 `API`；`params` 是额外的 `action=parse` 参数。

### `quickPreviewUI`（core，界面）

- `previewWikitext(text, { title?, params?, modal?, modalOptions? })`：解析并在窗口中显示，立即返回窗口，解析完成后填入内容。传入 `modal` 时复用该窗口。
- `previewFile(fileOrUrl, alt?)`：在窗口中显示文件（`File` 或 URL）；无法预览时返回 `undefined`。
- `getPreviewElement(fileOrUrl, alt?)`：生成显示文件的 `<img>`、`<video>`、`<audio>` 或 `<embed>`，无法预览时返回 `null`。
- `getPreviewType(fileOrUrl)`：判断文件的预览类型。
- `prefs`：`quickPreviewUI` 命名空间的偏好句柄。

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-preview/parsed` | `{ title, wikiTitle, text, parse }` | 解析完成 |
| `quick-preview-ui/show` | `{ modal, text, title }` | 预览窗口已显示，正在解析 |
| `quick-preview-ui/loaded` | `{ modal, text, title, parse, output }` | 预览内容已插入，`output` 是其中的 `.mw-parser-output` 元素 |

预览内容插入后会触发 MediaWiki 的 `wikipage.content` 钩子，依赖它的站点脚本会对预览内容生效。

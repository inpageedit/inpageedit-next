---
title: 快速预览 Quick Preview
---

# 快速预览 Quick Preview

用法与设置见[用户文档](/plugins/official/quick-preview)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickPreview`（engine，逻辑）

- `parseWikitext(text, { title?, params? })`：通过 `action=parse` 解析 wikitext，返回解析结果（HTML、分类、链接、模板、段落等）。`title` 默认为 `API`；`params` 是额外的 `action=parse` 参数。

## `quickPreviewUI`（core，界面）

- `previewWikitext(text, { title?, params?, modal?, modalOptions? })`：解析并在窗口中显示，立即返回窗口，解析完成后填入内容。传入 `modal` 时复用该窗口。
- `previewFile(fileOrUrl, alt?)`：在窗口中显示文件（`File` 或 URL）；无法预览时返回 `undefined`。
- `getPreviewElement(fileOrUrl, alt?)`：生成显示文件的 `<img>`、`<video>`、`<audio>` 或 `<embed>`，无法预览时返回 `null`。
- `getPreviewType(fileOrUrl)`：判断文件的预览类型。
- `prefs`：`quickPreviewUI` 命名空间的偏好句柄。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-preview/parsed` | `{ title, wikiTitle, text, parse }` | 解析完成 |
| `quick-preview-ui/show` | `{ modal, text, title }` | 开始解析；来自快速编辑的「预览」选项卡时，`modal` 是快速编辑窗口 |
| `quick-preview-ui/loaded` | `{ modal, text, title, parse, output }` | 预览内容已插入，`output` 是其中的 `.mw-parser-output` 元素 |

预览内容插入后会触发 MediaWiki 的 `wikipage.content` 钩子，依赖它的站点脚本会对预览内容生效。

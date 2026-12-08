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

本功能的服务接口、slots 与事件见 [API 参考：快速预览 Quick Preview](/development/api-references/features/quick-preview)。

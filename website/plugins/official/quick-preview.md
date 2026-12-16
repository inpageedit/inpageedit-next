---
title: 快速预览 Quick Preview
---

# 快速预览 Quick Preview

**快速预览**把 wikitext 解析成页面效果显示在窗口中，不保存任何内容；也可以预览图片、音视频和 PDF 文件。

## 打开方式

- **快速编辑窗口**：切到「预览」选项卡，点击底栏的「预览」按钮，或按 `Ctrl+I`（Mac 上为 `⌘I`）。预览按被编辑页面的标题解析（`{{PAGENAME}}` 等魔术字会正确展开），新建段落时会带上章节标题。默认在源码未改动时复用上次的预览；已在「预览」选项卡时，再点一次底栏的「预览」按钮可手动重新解析。
- **使用情况**：[使用情况](./quick-usage.md)的「文件」选项卡中，每个文件旁的「预览」链接会在窗口中显示该文件。

预览结果底部列出页面所属的分类（隐藏分类除外）。

## 设置

在设置面板「编辑器」分页的「快速预览选项」中（命名空间 `quickPreviewUI`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `keyshortcut` | `mod-i` | 在快速编辑窗口中切到预览的快捷键，在预览中再按一次回到编辑；留空则禁用 |
| `reparseOnOpen` | `false` | 开启后，每次打开快速编辑的预览都重新解析，即使没有改动源码；适合在编辑期间上传文件后刷新预览 |
| `linkBehavior` | `block` | 普通点击不打开；选 `new-tab` 可改为在新标签页打开 |

两种模式都保留浏览器的右键菜单、中键和修饰键操作；能在当前预览内定位的脚注和锚点仍在预览内跳转。

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickPreviewUI', { keyshortcut: 'ctrl-shift-p' })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：快速预览 Quick Preview](/development/api-references/features/quick-preview)。

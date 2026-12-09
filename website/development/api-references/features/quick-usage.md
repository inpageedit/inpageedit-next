---
title: 使用情况 Quick Usage
---

# 使用情况 Quick Usage

用法与设置见[用户文档](/plugins/official/quick-usage)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickUsage`（engine，逻辑）

目标 `target` 可以是 `{ title }`、`{ pageId }` 或 `{ revision }`（使用情况按页面统计，修订版本只用来确定页面）。页面不存在时返回空数组。

- `templates(target)`：页面嵌入的模板，返回 `{ ns, title }[]`。
- `images(target)`：页面使用的文件，返回 `{ ns, title }[]`。
- `files(target)`：页面使用的文件及其信息，按标题排序，返回 `{ title, filename, missing, fileUrl?, thumbUrl?, mime? }[]`。`missing` 表示本站和共享文件仓库都没有这个文件。

## `quickUsageUI`（core，界面）

- `show(kind, target)`：打开独立的列表窗口（无遮罩、可拖动，标题带页面名），`kind` 为 `'templates'` 或 `'images'`，返回窗口。快速编辑窗口里的「模板」选项卡和侧栏的「使用的图片」面板由本插件通过 [`view.addTab`](/development/api-references/features/quick-edit#选项卡) 和 [`view.addSidebarPanel`](/development/api-references/features/quick-edit#侧栏) 注册，不经过此方法。
- `showTemplates(target)`、`showImages(target)`：分别等价于 `show('templates', target)` 和 `show('images', target)`。

没有专属事件。

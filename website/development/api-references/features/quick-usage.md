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
- `revisionUsage(revision)`：按修订 ID 解析已保存版本，返回 `{ templates, images }`；`images` 是没有命名空间前缀的文件名。
- `filesByName(names)`：将文件名批量查询为当前文件信息，返回与 `files(target)` 同样的结果格式。空名单不发请求。
- `backlinks(target, limit = 50)`：链接到或嵌入该页面的页面，与 Special:WhatLinksHere 一致，返回 `{ links, more }`。`links` 的每一项为 `{ ns, title, link, transclusion, redirect, redirectLinks }`：`link` 表示链接到该页面，`transclusion` 表示嵌入了它，`redirect` 表示这是一个重定向，`redirectLinks` 是经由该重定向链入的页面。链入和嵌入各取前 `limit` 个，按页面合并；任一还有更多时 `more` 为 `true`。

## `quickUsageUI`（core，界面）

- `show(kind, target)`：打开独立的列表窗口（无遮罩、可拖动，标题带页面名），`kind` 为 `'templates'`、`'images'` 或 `'backlinks'`，返回窗口。快速编辑窗口里的「模板」「图片」「链入」选项卡由本插件通过 [`view.addTab`](/development/api-references/features/quick-edit#选项卡) 注册，不经过此方法。
- `showTemplates(target)`、`showImages(target)`、`showBacklinks(target)`：分别等价于以对应的 `kind` 调用 `show`。

没有专属事件。

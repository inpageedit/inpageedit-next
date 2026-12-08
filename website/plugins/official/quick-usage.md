---
title: 使用情况 Quick Usage
---

# 使用情况 Quick Usage

**使用情况**列出一个页面使用的模板（所有被嵌入的页面）和文件。

## 打开方式

在[快速编辑](./quick-edit.md)窗口中，编辑框下方有三个链接：

- **使用的模板**：列出页面嵌入的模板，每个模板旁有快速编辑入口。
- **使用的图片**：列出页面使用的文件，每个文件旁有「预览」链接（需要[快速预览](./quick-preview.md)）。共享文件仓库（如 Commons）中的文件也能预览。
- **快速上传**：打开[快速上传](./quick-upload.md)窗口（需要快速上传）。

新建页面时没有这些链接。列表窗口没有遮罩、可以拖动，编辑窗口关闭时一起关闭。

## 设置

没有设置项。

## 开发者参考

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickUsage`（engine，逻辑）

目标 `target` 可以是 `{ title }`、`{ pageId }` 或 `{ revision }`（使用情况按页面统计，修订版本只用来确定页面）。页面不存在时返回空数组。

- `templates(target)`：页面嵌入的模板，返回 `{ ns, title }[]`。
- `images(target)`：页面使用的文件，返回 `{ ns, title }[]`。

### `quickUsageUI`（core，界面）

- `show(kind, target)`：打开列表窗口，`kind` 为 `'templates'` 或 `'images'`，返回窗口。
- `showTemplates(target)`、`showImages(target)`：分别等价于 `show('templates', target)` 和 `show('images', target)`。

没有专属事件。

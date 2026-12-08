---
title: 快速上传 Quick Upload
---

# 快速上传 Quick Upload

用法与设置见[用户文档](/plugins/official/quick-upload)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickUpload`（engine，逻辑）

- `getTarget()`：文件上传到的仓库及其限制（`extensions`、`maxUploadSize`、`language`、是否本站仓库），结果会缓存。
- `getLicenses()`：目标仓库 wiki 的许可协议选项和章节标题（`MediaWiki:Licenses`、`MediaWiki:License-header`），结果会缓存。
- `upload(request)`：上传一个文件。`request` 含 `filename`，以及 `file`、`url`、`filekey` 三者之一，可选 `description`、`license`、`summary`（默认取偏好）、`ignoreWarnings`。返回 `{ result: 'Success', filename, fileUrl, pageUrl }`，或需要确认时返回 `{ result: 'Warning', warnings, filekey }`；API 和网络错误会抛出，被事件监听器中止时抛出 `QuickUploadAbortError`。
- `buildParams(request)`：生成上传 API 的参数，不实际上传。
- `prefs`：`quickUpload` 命名空间的偏好句柄。

## `quickUploadUI`（core，界面）

- `open({ files? })`：打开上传窗口，可预先放入文件；确定目标仓库后返回 `QuickUploadView`，失败或用户提前关闭时返回 `undefined`。

`QuickUploadView` 包含 `modal`、`target`、`items()`（上传队列）、`addFiles(files)` 和 `slots`。`root` 的内部结构不是稳定接口。

## Slots

| Slot | 位置 |
| --- | --- |
| `notices` | 窗口顶部 |
| `fileFields` | 当前选中文件的字段下方 |
| `footer` | 共用选项末尾 |

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-upload/before-upload` | `{ request, target }` | 可拦截。上传之前，可原地修改 `request`；返回值表示中止原因 |
| `quick-upload/uploaded` | `request, result` | 上传成功（警告和失败不触发） |
| `quick-upload-ui/opened` | `view` | 上传窗口已显示 |
| `quick-upload-ui/closed` | `view` | 上传窗口已关闭 |

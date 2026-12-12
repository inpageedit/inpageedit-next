---
title: 快速上传 Quick Upload
---

# 快速上传 Quick Upload

用法与设置见[用户文档](/plugins/official/quick-upload)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickUpload`（engine，逻辑）

- `getTarget()`：文件上传到的仓库及其限制（`extensions`、`maxUploadSize`、`language`、是否本站仓库），结果会缓存。
- `getRecentUploads({ continue?, limit? })`：当前用户上传到目标仓库的文件，按时间倒序，返回 `{ files, continue? }`；把 `continue` 传回去取下一页。只列出最新版本由该用户上传的文件。
- `getLicenses()`：目标仓库 wiki 的许可协议选项和章节标题（`MediaWiki:Licenses`、`MediaWiki:License-header`），结果会缓存。
- `upload(request)`：上传一个文件。`request` 含 `filename`，以及 `file`、`url`、`filekey` 三者之一，可选 `description`、`license`、`summary`（默认取偏好）、`ignoreWarnings`。返回 `{ result: 'Success', filename, fileUrl, pageUrl }`，需要确认时返回 `{ result: 'Warning', warnings, filekey }`，或由 `quick-upload/upload-result` 监听器给出 `{ result: 'Pending', filename, message? }`（文件已提交但尚未公开，例如在审核中）；API 和网络错误会抛出，被事件监听器中止时抛出 `QuickUploadAbortError`。
- `buildParams(request)`：生成上传 API 的参数，不实际上传。
- `prefs`：`quickUpload` 命名空间的偏好句柄。

## `quickUploadUI`（core，界面）

- `open({ files?, editor?, filename?, overwrite? })`：打开上传窗口，可预先放入文件；`filename` 指定下一个加入的文件使用的文件名，并自动弹出文件选择框；`overwrite: true` 表示要覆盖最初指定的文件；仅当目标文件名未变且只出现「已存在」警告时自动忽略；传入快速编辑的 `QuickEditView` 作为 `editor` 时，已上传的文件可以「插入到光标处」，插入时调用它的 `insertText()`。确定目标仓库后返回 `QuickUploadView`，失败或用户提前关闭时返回 `undefined`。

`QuickUploadView` 包含 `modal`、`target`、`items()`（本地文件队列）、`queueItems()`（包括直链在内的完整队列）、`editableSelection()`（按队列顺序返回当前选中且可编辑的本地文件和直链）、`addFiles(files)` 和 `slots`。`root` 的内部结构不是稳定接口。完整队列的条目要么是包含 `file` 的本地文件，要么是包含 `url` 和 `sourceName` 的直链；两者均可通过 `state()` 访问编辑状态。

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
| `quick-upload/upload-result` | `{ request, target, result?, error? }` | 可拦截。上传请求返回后，`result` 与 `error` 二者有其一；返回一个结果即取代它 |
| `quick-upload/uploaded` | `request, result` | 上传成功（警告、待处理和失败不触发） |
| `quick-upload-ui/opened` | `view` | 上传窗口已显示 |
| `quick-upload-ui/closed` | `view` | 上传窗口已关闭 |

### 改写上传结果

有的 wiki 对上传另有流程，API 会返回一个错误，但文件其实已被接受。例如萌娘百科的上传要经过审核，API 返回错误 `ModerationPending`。站点可以在全站脚本里把它改写为「待处理」，窗口就会显示为待处理而不是失败：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.on('quick-upload/upload-result', function (details) {
    var request = details.request
    var error = details.error
    var code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
    if (code === 'ModerationPending') {
      return { result: 'Pending', filename: request.filename, message: '已提交，等待审核' }
    }
  })
})
```

返回 `{ result: 'Success', … }` 也可以，此时 `quick-upload/uploaded` 照常触发。不返回任何值则保留原结果。API 错误是 wiki-saikou 的 `MediaWikiApiError`，错误代码在 `error.code`。

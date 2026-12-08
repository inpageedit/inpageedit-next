---
title: 快速上传 Quick Upload
---

# 快速上传 Quick Upload

**快速上传**在弹窗中一次上传多个文件，每个文件可以单独设置文件名、描述和许可协议。

## 打开方式

- **工具盒**：点击[工具盒](./toolbox.md)中的上传按钮。
- **快速编辑窗口**：编辑框下方的「快速上传」链接（见[使用情况](./quick-usage.md)）。

## 上传窗口

- **选择文件**：用文件选择框，或把文件拖放到窗口中。不在 wiki 允许的扩展名之内的文件会被跳过并提示。
- **文件列表**：每个文件显示预览（图片、音视频、PDF）、大小和状态（排队中、上传中、已上传、警告、失败、已暂停）。上传成功后可以打开文件地址或文件页面。
- **单个文件的字段**：目标文件名、文件描述（默认内容来自设置 `quickUpload.defaultDescription`）、许可协议。许可协议的选项读取自目标 wiki 的 `MediaWiki:Licenses`，选中的许可协议会以单独的章节附加到描述后；读取失败时不显示该选项。
- **共用选项**：摘要（应用于所有文件）、「忽略警告并上传」。
- **上传控制**：一次上传超过 20 个文件时会先确认；上传中可以「当前文件完成后暂停」，之后「继续」；「重试失败/警告项」只重试还有可能成功的项（例如文件过大的不会重试）；「重置」清空列表。

遇到警告（同名文件已存在、与已有文件重复等）时，文件标为「警告」，MediaWiki 暂存的文件会被保留：勾选「忽略警告并上传」后重试，不必重新发送文件。

如果 wiki 把文件上传到共享文件仓库（例如上传到 Commons 的 wiki），文件会上传到那个仓库，允许的扩展名、大小上限和许可协议列表也按那个仓库读取。

## 设置

在设置面板「编辑器」分页的「快速上传选项」中（命名空间 `quickUpload`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `summary` | `[IPE-NEXT] Quick upload` | 默认上传摘要 |
| `defaultDescription` | 空 | 新文件描述框的默认内容，例如站点的文件信息模板 |

站点可以为所有人预填文件描述：

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.preferences.setDefaults('quickUpload', {
    defaultDescription: '{{文件信息\n|来源=\n|作者=\n}}',
  })
})
```

## 开发者参考

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

### `quickUpload`（engine，逻辑）

- `getTarget()`：文件上传到的仓库及其限制（`extensions`、`maxUploadSize`、`language`、是否本站仓库），结果会缓存。
- `getLicenses()`：目标仓库 wiki 的许可协议选项和章节标题（`MediaWiki:Licenses`、`MediaWiki:License-header`），结果会缓存。
- `upload(request)`：上传一个文件。`request` 含 `filename`，以及 `file`、`url`、`filekey` 三者之一，可选 `description`、`license`、`summary`（默认取偏好）、`ignoreWarnings`。返回 `{ result: 'Success', filename, fileUrl, pageUrl }`，或需要确认时返回 `{ result: 'Warning', warnings, filekey }`；API 和网络错误会抛出，被事件监听器中止时抛出 `QuickUploadAbortError`。
- `buildParams(request)`：生成上传 API 的参数，不实际上传。
- `prefs`：`quickUpload` 命名空间的偏好句柄。

### `quickUploadUI`（core，界面）

- `open({ files? })`：打开上传窗口，可预先放入文件；确定目标仓库后返回 `QuickUploadView`，失败或用户提前关闭时返回 `undefined`。

`QuickUploadView` 包含 `modal`、`target`、`items()`（上传队列）、`addFiles(files)` 和 `slots`。`root` 的内部结构不是稳定接口。

### Slots

| Slot | 位置 |
| --- | --- |
| `notices` | 窗口顶部 |
| `fileFields` | 当前选中文件的字段下方 |
| `footer` | 共用选项末尾 |

### 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-upload/before-upload` | `{ request, target }` | 可拦截。上传之前，可原地修改 `request`；返回值表示中止原因 |
| `quick-upload/uploaded` | `request, result` | 上传成功（警告和失败不触发） |
| `quick-upload-ui/opened` | `view` | 上传窗口已显示 |
| `quick-upload-ui/closed` | `view` | 上传窗口已关闭 |

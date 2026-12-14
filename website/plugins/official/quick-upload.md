---
title: 快速上传 Quick Upload
---

# 快速上传 Quick Upload

**快速上传**在弹窗中一次上传多个文件，每个文件可以单独设置文件名、描述和许可协议。

## 打开方式

- **工具盒**：点击[工具盒](./toolbox.md)中的上传按钮。
- **快速编辑窗口**：选项卡栏右端的上传图标；或者把文件拖进编辑框，或在编辑框里粘贴图片（例如截图）。粘贴的截图默认名为 `image.png`，上传前记得改名。

## 上传窗口

左边是文件卡片，右边是编辑区；窄屏上两者上下排列。

- **添加文件**：点击「添加文件」卡片，或把文件拖放到窗口中。不在 wiki 允许的扩展名之内的文件会被跳过并提示；超过大小上限的文件直接标为失败，并写明上限。
- **从网址添加**：站点启用后，拥有目标仓库上传权限的用户可把 HTTP(S) 文件直链加入同一队列。目标 Wiki 在提交时抓取文件，IPE 不预先下载或预览远程文件。可使用从网址推断的文件名，也可自行指定名称。
- **选择文件**：单击卡片选中一个；Ctrl/⌘ 单击或勾选卡片左上角的复选框加选；Shift 单击选中一段；「全选」选中全部。
- **编辑区**：
  - 选中一个文件时，显示预览、大小和类型，可以修改目标文件名；上传成功后可以打开文件或文件页面。
  - 选中多个文件时，可以**按模式重命名**：`{name}` 是原文件名（不含扩展名），`{n}` 是序号，`{ext}` 是扩展名，例如 `活动 {n}.{ext}`。下方预览新文件名，点「应用」生效。
  - 许可协议和文件描述同时作用于所有选中的文件，各文件的值不同时显示「多个值」。描述的默认内容来自设置 `quickUpload.defaultDescription`；许可协议的选项读取自目标 wiki 的 `MediaWiki:Licenses`，选中的许可协议会以单独的章节附加到描述后，读取失败时不显示该选项。
  - 已上传和待处理的文件不能再修改。
- **重名**：同一批里有两个文件的目标文件名相同时，它们会被标出且不会上传，改名后才能上传。
- **摘要**：应用于所有文件。
- **上传**：主按钮显示能上传的文件数，点击后依次上传；超过 20 个文件时会先确认。上传中主按钮变为「当前文件完成后暂停」，暂停后再点一次即继续。上传中不能关闭窗口。「清空」移除所有文件。

上传成功或待处理的文件，在编辑区可以复制文件名、`[[File:名称]]` 或 `[[File:名称|thumb]]`。从快速编辑打开的上传窗口另有「插入到光标处」，把 `[[File:名称]]` 插到编辑框原来的光标位置。

遇到警告（同名文件已存在、与已有文件重复等）时，文件标为「警告」，在编辑区处理：「仍然上传」忽略警告上传 MediaWiki 暂存的文件，不必重新发送；也可以改个文件名，点「用新文件名上传」。

如果 wiki 把文件上传到共享文件仓库（例如上传到 Commons 的 wiki），文件会上传到那个仓库，允许的扩展名、大小上限和许可协议列表也按那个仓库读取。

## 我的最近上传

窗口顶部切换到「我的最近上传」，按时间倒序列出你上传过的文件，底部「加载更多」继续往前翻。列表只在第一次打开时向 wiki 读取，之后在本页面内保留；你刚上传的文件会直接出现在最前面。在别处上传的文件，点「刷新」后才会显示。选中一个文件即可预览、打开文件页，并像上面一样复制或插入它的链接。

只列出最新版本由你上传的文件：被别人覆盖过的文件、还在审核中的文件不会出现。

## 设置

在设置面板「编辑器」分页的「快速上传选项」中（命名空间 `quickUpload`）。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `summary` | `[IPE-NEXT] Quick upload` | 默认上传摘要 |
| `defaultDescription` | 空 | 新文件描述框的默认内容，例如站点的文件信息模板 |

站点可以为所有人预填文件描述：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickUpload', {
    defaultDescription: '{{文件信息\n|来源=\n|作者=\n}}',
  })
})
```

### 授权协议标题

选择授权协议后，快速上传在描述末尾写入 `== 授权协议 ==` 和协议模板。标题默认读取目标仓库内容语言的 `MediaWiki:License-header`。站点的 `$wgForceUIMsgAsContentMsg` 包含 `license-header` 时，`Special:Upload` 写入的是 <code v-pre>{{int:license-header}}</code>，按读者语言显示；快速上传可以这样对齐：

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickUpload', { licenseHeader: '{{int:license-header}}' })
})
```

### 默认授权协议

站点可以让新加入的文件默认选中某个授权协议，值是 `MediaWiki:Licenses` 中的模板名；目标仓库的协议列表里没有这一项时不预选。这一项不在设置面板中显示。

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickUpload', { defaultLicense: 'CC-BY-SA-4.0' })
})
```

### 启用从网址添加

站点管理员确认**目标仓库**已启用 [MediaWiki 的 URL 上传](https://www.mediawiki.org/wiki/Manual:$wgAllowCopyUploads)后，可以在站点脚本启用入口。只有在目标仓库同时拥有 `upload` 和 `upload_by_url` 权限的用户才会看到；实际提交仍受目标站点的来源域名限制、文件大小和其他上传规则约束。

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.preferences.setDefaults('quickUpload', { allowUrlUploads: true })
})
```

## 开发者参考

本功能的服务接口、slots 与事件见 [API 参考：快速上传 Quick Upload](/development/api-references/features/quick-upload)。

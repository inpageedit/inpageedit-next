---
title: 自定义显示文本
---

# 自定义显示文本

InPageEdit 界面上的任何文字都可以换成你想要的说法：按钮名、提示语、窗口标题都行。把下面的代码加到你的 `Special:MyPage/common.js`：

```js [Special:MyPage/common.js]
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function MyTexts(ctx) {
  ctx.i18n.define('$zh-hans', {
    'quickEditUI.quickEdit': '快速编辑本页',
    'quickEditUI.saved.content': '保存好啦！',
  })
})
```

- `$zh-hans` 表示这些文本用于简体中文界面。繁体中文用 `$zh-hant`，日语用 `$ja`，英语用 `$en`；一段代码里可以写多次 `define`，分别覆盖不同语言。
- 冒号左边是文本的名称，右边是你想显示的内容。

## 找到文本的名称

每个功能的界面文本都放在它的 `locales` 文件夹里，例如快速编辑的简体中文文本在 [quick-edit/locales/zh-hans.json](https://github.com/inpageedit/inpageedit-next/blob/master/packages/core/src/plugins/quick-edit/locales/zh-hans.json)。在文件里找到想改的那句话，把它的层级用 `.` 连起来，再在前面加上功能的名称：

| 功能                     | 名称前缀         | 文本文件                                                                                                                           |
| ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 快速编辑窗口             | `quickEditUI`    | [quick-edit/locales](https://github.com/inpageedit/inpageedit-next/tree/master/packages/core/src/plugins/quick-edit/locales)       |
| 快速预览                 | `quickPreviewUI` | [quick-preview/locales](https://github.com/inpageedit/inpageedit-next/tree/master/packages/core/src/plugins/quick-preview/locales) |
| 快速差异                 | `quickDiffUI`    | [quick-diff/locales](https://github.com/inpageedit/inpageedit-next/tree/master/packages/core/src/plugins/quick-diff/locales)       |
| 工具盒                   | `toolbox`        | [toolbox/locales](https://github.com/inpageedit/inpageedit-next/tree/master/packages/core/src/plugins/toolbox/locales)             |
| 通用按钮（确定、取消……） | `std`            | [i18n/locales](https://github.com/inpageedit/inpageedit-next/tree/master/packages/engine/src/services/i18n/locales)                |

例如 `zh-hans.json` 里有：

```json
{
  "saved": {
    "content": "您的更改已保存。"
  }
}
```

它的名称就是 `quickEditUI.saved.content`。

## 文本里的变量

有些文本带着 `{id}` 这样的花括号，它们会被替换成实际的内容，例如版本号、数量。改写时保留这些花括号，就能继续显示对应的内容：

```js
ctx.i18n.define('$zh-hans', {
  // 原文：修订版本 {id}
  'quickEditUI.revision': '历史版本 #{id}',
})
```

想显示花括号本身，在 JS 字符串里写成 `'\\{'`。

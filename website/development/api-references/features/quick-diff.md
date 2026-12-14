---
title: 快速差异 Quick Diff
---

# 快速差异 Quick Diff

用法与设置见[用户文档](/plugins/official/quick-diff)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickDiff`（engine，逻辑）

- `compare(options)`：调用 `action=compare`（[参数](https://www.mediawiki.org/wiki/API:Compare)），默认请求表格形式的差异和两侧的版本号、作者、摘要、大小、时间，返回 `CompareResult`（`body` 是差异表格的行）。
- `compareRevisions(fromrev, to)`：对比两个版本；`to` 可以是版本号，或 `'prev'`、`'next'`、`'cur'`。
- `compareText(fromtext, totext, title)`：把两段文本当作 `title` 的内容对比。
- `compareWithCurrent(title, text)`：对比 `title` 的最新版本与 `text`。

## `quickDiffUI`（core，界面）

- `open(compare, { modal?, modalOptions? })`：对比并在窗口中显示，立即返回窗口，结果加载后填入。`compare` 是任意 `action=compare` 参数，例如 `{ fromrev: 123, torelative: 'prev' }`。传入 `modal` 时复用该窗口。
- `createLink(compare, { label?, icon? })`：生成一个点击后打开差异的链接，用于放进页面内容。
- `prefs`：`quickDiffUI` 命名空间的偏好句柄。布局偏好 `layout` 默认为 `preferences`（跟随 MediaWiki 的 `diff-type`），也可以设为 `table` 或 `inline`；`open()` 显式传入 `difftype` 时优先使用该参数。

## 事件

| 事件                          | 参数                          | 说明                                                                                    |
| ----------------------------- | ----------------------------- | --------------------------------------------------------------------------------------- |
| `quick-diff/before-compare`   | `{ options }`                 | 可拦截。调用 API 之前，可原地修改 `options`；返回值表示中止原因                         |
| `quick-diff/compared`         | `{ options, compare }`        | 对比完成                                                                                |
| `quick-diff-ui/before-render` | `{ requestedLayout, result }` | 渲染前调用，历史窗口和编辑差异选项卡共用；插件可修改或替换 `result`，不需要再次请求 API |
| `quick-diff-ui/loaded`        | `{ modal, options, compare }` | 显示了对比结果；来自快速编辑的「差异」选项卡时，`modal` 是快速编辑窗口                  |

`requestedLayout` 是用户本次选择的 `table` 或 `inline`。
`result` 含 `data`（比较结果）、`options`（请求参数）、`layout`（实际显示布局）与 `inlineUnavailable`（原生单栏不可用）。插件补齐单栏结果后应同时把 `layout` 设为 `inline`、`inlineUnavailable` 设为 `false`。

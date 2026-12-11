---
title: 快速重定向 Quick Redirect
---

# 快速重定向 Quick Redirect

用法与设置见[用户文档](/plugins/official/quick-redirect)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickRedirect`（engine，逻辑）

- `create({ from, to, reason?, overwrite? })`：把 `from` 创建为指向 `to` 的重定向，返回编辑结果。`reason` 默认取偏好；不传 `overwrite` 时 `from` 已存在会失败（`articleexists`）。被事件监听器中止时抛出 `QuickRedirectAbortError`。
- `normalize(options)`：去掉标题首尾空白、补全默认值，并检查来源与目标；不合法时抛出带翻译文字的错误。
- `prefs`：`quickRedirect` 命名空间的偏好句柄。

engine 还导出了 `redirectText(target)`，返回重定向页面的 wikitext。

## `quickRedirectUI`（core，界面）

- `open({ from?, to?, reason?, overwrite? })`：打开重定向表单并返回窗口；`from` 和 `to` 都不传时，目标默认为当前页面。不勾选覆盖时来源页面已存在，会弹出冲突对话框（覆盖 / 快速编辑 / 取消），并触发 `quick-redirect-ui/conflict`。

## Slots

`quick-redirect-ui/opened` 的参数中带有 `slots`：

| Slot | 位置 |
| --- | --- |
| `notices` | 表单顶部 |
| `options` | 各选项之后 |
| `footer` | 表单末尾 |

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-redirect/before-submit` | `options` | 可拦截。保存之前，可原地修改 `options`；返回值表示中止原因 |
| `quick-redirect/created` | `options, result, { from, to }`（WikiTitle） | 重定向已创建 |
| `quick-redirect-ui/opened` | `{ options, modal, root, slots }` | 重定向表单已显示 |
| `quick-redirect-ui/conflict` | `{ options, modal, isFile }` | 来源页面已存在时的冲突对话框已显示；`isFile` 表示来源是带有已上传文件的文件页。可用 `modal.addButton()` 加入自己的操作 |

例如，给冲突对话框加一个按钮：

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.on('quick-redirect-ui/conflict', ({ options, modal }) => {
    modal.addButton({
      label: '查看来源页面',
      method: () => window.open(ctx.wiki.getUrl(options.from)),
    })
  })
})
```

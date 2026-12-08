# ctx.modal

弹窗与通知，基于 `@inpageedit/modal`。core 层，仅在浏览器中可用。

通过 `show`、`dialog`、`confirm`、`createObject` 创建的弹窗属于调用方插件：插件卸载时弹窗立即销毁。`notify` 创建的通知不受此约束。

## 方法

| 方法 | 说明 |
| --- | --- |
| `show(options): CustomIPEModal` | 创建并显示弹窗 |
| `createObject(options): CustomIPEModal` | 只创建，不显示；之后调用 `.init().show()` |
| `dialog(options, callback?)` | 带“OK”按钮的对话框。`callback(event, modal)` 在点击时调用，调用 `event.preventDefault()` 可阻止关闭 |
| `confirm(options, callback)` | 确认框。`callback(result, modal, event?)` **恰好调用一次**：点击 OK 时为 `true`，取消、Esc、关闭按钮、点击背景或销毁时为 `false`。`options.okBtn`、`options.cancelBtn` 可以修改按钮的 `label` 和 `className` |
| `notify(type, options, callback?)` | 显示通知。`type` 为 `'info'`、`'success'`、`'warning'`、`'error'`、`'confirm'` 等；`options` 额外接受 `icon`、`position`、`overrideOther`（关闭其他通知）。`confirm` 类型默认不自动关闭，`callback` 接收用户的选择 |
| `close(modalId?)` | 关闭指定 ID 的弹窗或通知；不传时关闭最上层的弹窗 |
| `closeAll(group?, except?)` | 关闭所有弹窗和通知，可以按分组筛选、按 ID 排除 |
| `IPEModal` | 弹窗类 `CustomIPEModal` |
| `IPEModalEvent` | 弹窗事件名的枚举 |

```ts twoslash
ctx.modal.confirm({ title: '删除', content: '确定要删除吗？' }, (ok) => {
  if (ok) ctx.modal.notify('success', { content: '已删除' })
})
```

## 选项

常用的 `options`（`Partial<IPEModalOptions>`）：

| 选项 | 说明 |
| --- | --- |
| `title`、`content` | 字符串或 DOM 节点 |
| `buttons` | 按钮列表，见下表 |
| `sizeClass` | 尺寸，例如 `'dialog'`、`'small'`、`'large'` |
| `backdrop` | 是否有背景遮罩，默认 `true`；`false` 时为浮动窗口，可配合 `draggable` |
| `outSideClose` | 点击背景时关闭 |
| `closeIcon` | 是否显示关闭按钮 |
| `closeAfter` | 毫秒数，或 `{ time, resetOnHover? }`，到时自动关闭 |
| `beforeShow`、`beforeClose` | 返回 `false` 取消显示或关闭 |
| `onShow`、`onClose` | 显示、关闭时调用 |

按钮（`Partial<IPEModalButtonOptions>`）：`label`、`className`、`method(event, modal)`、`side`（`'left'` / `'right'`）、`keyPress`（快捷键）、`type`（`'button'` / `'link'`）、`href`、`closeAfter`、`enableAfter`。

完整的选项见 `@inpageedit/modal` 的类型定义。

## 弹窗实例

| 方法 | 说明 |
| --- | --- |
| `setTitle(title)`、`setContent(content, method?)` | 修改标题、内容；`method` 为 `'replace'`（默认）、`'append'`、`'prepend'` |
| `addButton(options, index?)`、`removeButton(target)` | 增删按钮；`target` 为下标、按钮 `id`、元素或 `'*'` |
| `setButtons(buttons)` | 替换所有按钮 |
| `setLoadingState(state: boolean)` | 用进度条覆盖内容并禁用其中的控件 |
| `close()` | 关闭（播放动画后销毁） |
| `destroy()` | 立即销毁 |
| `on(event, listener)`、`once(event, listener)` | 监听 `IPEModalEvent`：`Init`、`BeforeShow`、`Show`、`BeforeClose`、`Close`、`Destroy` 等。返回取消监听的函数 |
| `off(event, listener?)` | 取消监听；不传 `listener` 时取消该事件的所有监听 |
| `modalId` | 弹窗的 ID |

除 `on`、`once` 外，这些方法都返回实例本身，可以链式调用。

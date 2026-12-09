---
title: 快速编辑 Quick Edit
---

# 快速编辑 Quick Edit

用法与设置见[用户文档](/plugins/official/quick-edit)。

快速编辑分为两个服务。与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickEdit`（engine，逻辑）

不显示界面，负责加载和保存。

- `load(options)`：加载页面，返回 `QuickEditSession`。`options` 可含 `title`、`pageId`、`revision`、`section`（数字为段落，`'new'` 为新段落，省略为整页），以及覆盖偏好的 `summary`、`minor`。
- `submit(session, { text, summary, minor, watchlist })`：保存。遇到冲突时会把 `session` 原地刷新为最新版本，并抛出 `QuickEditConflictError`；再次 `submit` 即以最新版本为基准保存。同一个 session 保存成功后不能再次提交，需要 `refresh(session)` 或重新 `load()`。
- `refresh(session)`：把 session 原地刷新为页面最新版本。
- `renderSummary(session)`：按偏好中的模板生成默认摘要。
- `prefs`：`quickEdit` 命名空间的偏好句柄。

被事件监听器中止时，`load` 和 `submit` 抛出 `QuickEditAbortError`。

## `quickEditUI`（core，界面）

- `open(options?)`：打开编辑窗口，返回 `QuickEditView`；加载失败或用户在加载完成前关闭窗口时返回 `undefined`。不传目标时编辑当前页面。`options` 与 `quickEdit.load()` 相同，另加 `reloadAfterSave`：不传时，若当前正在阅读（`action=view` 且不是差异）的就是所编辑的页面则为 `true`，否则为 `false`；保存时还有其他快速编辑窗口开着则不刷新。
  桌面端的窗口默认没有遮罩、可以拖动，可以同时打开多个（偏好项 `quickEditUI.floatingWindow` 关闭后带遮罩）；窄屏上是带遮罩的全屏窗口。同一页面、同一段落、同一修订已经打开时不新开窗口，而是把已有窗口提到最前并闪一下，返回它的 `QuickEditView`；按页面 ID 或修订打开时，加载完成后才能判断。
- `createLink(target, { label?, icon? })`：生成一个点击后打开快速编辑的链接，用于放进页面内容。
- `editFont()`：按偏好计算编辑框字体的 class 和 `font-family`。
- `prefs`：`quickEditUI` 命名空间的偏好句柄。

`QuickEditView` 包含 `session`、`modal`、`textarea`、`getText()` / `setText()`、`insertText(text)`、`getSummary()` / `setSummary()`、`slots`，选项卡的 `addTab()`、`activateTab(name)`、`activeTab()`，以及侧栏的 `addSidebarPanel()`、`openSidebar(name?)`、`closeSidebar()`、`sidebarPanel()`。`root` 是表单元素，其内部结构不是稳定接口。

`insertText(text)` 替换选区，并把光标放到插入内容之后。从窗口内部（例如侧栏）调用时，它还会让编辑框获得焦点；窄屏上侧栏盖住编辑框，会先收起侧栏。从别的窗口（例如上传窗口）调用时，焦点留在那个窗口。替换掉 textarea 的编辑器可以覆盖这个方法。

## Slots

监听 `quick-edit-ui/opened`，用 `ctx.mount(view.slots.<名称>, el)` 往窗口里加内容（见[扩展界面：slots](/development/plugins-101/2.event#扩展界面-slots)）：

| Slot | 位置 |
| --- | --- |
| `notices` | 编辑框上方的提示区 |
| `tabActions` | 选项卡栏右端，放针对这个窗口的图标按钮（加 class `ipe-quick-edit__tab-action` 即得统一样式）；有内容时即使只有「编辑」一个选项卡也显示选项卡栏 |
| `toolbar` | 编辑框正上方，放编辑工具栏 |
| `afterEditor` | 编辑框下方 |
| `options` | 保存选项旁 |
| `footer` | 表单末尾 |

底栏按钮用 `view.modal.addButton({ side: 'left', ... })` 添加。

## 选项卡

编辑框上方是一排选项卡：内置的「编辑」，以及快速预览、快速差异加的「预览」「差异」。只有「编辑」时不显示选项卡。插件在 `quick-edit-ui/opened` 里用 `view.addTab()` 添加选项卡，它返回移除函数；放在 `ctx.effect` 里调用，选项卡就随插件卸载而消失：

```ts
ctx.on('quick-edit-ui/opened', (view) => {
  ctx.effect(() =>
    view.addTab({
      name: 'lint',
      label: () => ctx.$('myLint.tab'),
      index: 30,
      render(container) {
        // 第一次切到这个选项卡时调用；可返回清理函数
      },
      onActivate() {
        // 每次切到这个选项卡时调用，按 view.getText() 刷新内容
      },
    })
  )
})
```

- `name`：窗口内唯一，`edit` 是内置的编辑框；
- `label`：文字，或语言切换时重新读取的函数；
- `index`：排序，`edit` 是 0，预览 10，差异 20，默认 50；
- `render(container)`：第一次显示时填充内容，之后 DOM 保留，切走再切回不会重建；
- `onActivate()`：每次显示时调用，包括第一次。

## 侧栏

编辑区右侧可以打开侧栏，和编辑框并排显示，适合放需要一边看编辑框一边操作的内容，例如往光标处插入文件。选项卡栏右端的开关图标在至少有一个面板时出现；有多个面板时，侧栏顶部可以切换。侧栏的开关状态、当前面板和宽度（拖动侧栏左边缘调整）在本页面内保留，下一个快速编辑窗口沿用。窄屏上侧栏盖住编辑区。

面板的添加方式和选项卡相同：

```ts
ctx.on('quick-edit-ui/opened', (view) => {
  ctx.effect(() =>
    view.addSidebarPanel({
      name: 'snippets',
      label: () => ctx.$('mySnippets.panel'),
      render(container) {
        // 第一次显示时调用；可返回清理函数。插入时调用 view.insertText()
      },
    })
  )
})
```

- `name`：窗口内唯一；
- `label`：文字，或语言切换时重新读取的函数；
- `index`：排序，「使用的图片」是 10，「我的上传」是 20，默认 50；
- `render(container)`：第一次显示时填充内容，之后 DOM 保留；
- `onActivate()`：每次显示时调用，包括第一次。

`view.openSidebar(name?)` 显示指定面板；不传时显示本页面上次显示的面板，没有则显示第一个。`view.closeSidebar()` 收起侧栏，`view.sidebarPanel()` 返回正在显示的面板名，收起时为 `undefined`。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `quick-edit/before-load` | `{ target }` | 可拦截。获取页面之前，可原地修改 `target`；返回值表示中止原因 |
| `quick-edit/loaded` | `session` | 页面已加载 |
| `quick-edit/before-submit` | `session, submission` | 可拦截。保存之前，可原地修改 `submission` |
| `quick-edit/submitted` | `session, submission, result` | 保存成功 |
| `quick-edit/conflict` | `session, submission, error` | 编辑冲突，`session` 已是最新版本 |
| `quick-edit-ui/loading` | `{ options, modal }` | 窗口已显示，页面加载中 |
| `quick-edit-ui/opened` | `view` | 编辑表单就绪 |
| `quick-edit-ui/conflict` | `view, { text }` | 窗口中的保存遇到冲突 |
| `quick-edit-ui/closed` | `view` | 编辑窗口关闭 |

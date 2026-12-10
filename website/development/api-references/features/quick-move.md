---
title: 快速移动 Quick Move
---

# 快速移动 Quick Move

用法与设置见[用户文档](/plugins/official/quick-move)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickMove`（engine，逻辑）

- `move({ from, to, reason?, movetalk?, movesubpages?, noredirect? })`：移动页面，返回 `action=move` 的结果。`reason`、`movetalk`、`movesubpages` 默认取同名偏好（后两者在引擎中默认关闭，与 `action=move` 一致；安装 quick-move 功能后默认开启，与 `Special:MovePage` 一致），`noredirect` 默认关闭。被事件监听器中止时抛出 `QuickMoveAbortError`。
- `normalize(options)`：去掉标题首尾空白、补全默认值，并检查来源与目标是否为空或相同；不合法时抛出带翻译文字的错误。
- `prefs`：`quickMove` 命名空间的偏好句柄。

## `quickMoveUI`（core，界面）

- `open({ from?, to?, reason?, movetalk?, movesubpages?, noredirect? })`：打开移动表单并返回窗口；不传 `from` 时移动当前页面。

## Slots

`quick-move-ui/opened` 的参数中带有 `slots`：

| Slot      | 位置       |
| --------- | ---------- |
| `notices` | 表单顶部   |
| `options` | 各选项之后 |
| `footer`  | 表单末尾   |

## 事件

| 事件                       | 参数                                         | 说明                                                       |
| -------------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| `quick-move/before-submit` | `options`                                    | 可拦截。移动之前，可原地修改 `options`；返回值表示中止原因 |
| `quick-move/moved`         | `options, result, { from, to }`（WikiTitle） | 移动完成                                                   |
| `quick-move-ui/opened`     | `{ options, modal, root, slots }`            | 移动表单已显示                                             |

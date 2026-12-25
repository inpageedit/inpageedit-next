---
title: 使用情况 Quick Usage
---

# 使用情况 Quick Usage

用法与设置见[用户文档](/plugins/official/quick-usage)。

与 0.19 的对照见[新旧 API 对照表](/development/migration-1.0#api-mapping)。

## `quickUsage`（engine，逻辑）

目标 `target` 可以是 `{ pageId }`、`{ title }` 或 `{ revision }`，按此优先级取用（使用情况按页面统计；只有前两者都没给时才用修订版本确定页面）。页面不存在时返回空数组。

- `templates(target)`：页面嵌入的页面（不只是模板），返回 `{ ns, title }[]`。
- `images(target)`：页面使用的文件，返回 `{ ns, title }[]`。
- `files(target)`：页面使用的文件及其信息，按标题排序，返回 `{ title, filename, missing, fileUrl?, thumbUrl?, mime? }[]`。`missing` 表示本站和共享文件仓库都没有这个文件。
- `filesPage(target, cursor?, limit = 50)`：分页取文件，返回 `{ files, cursor? }`。把 `cursor` 传回去取下一页，最后一页为 `undefined`。图集选项卡用它每次显示 50 个。
- `backlinks(target, limit = 50)`：链接到或嵌入该页面的页面，与 Special:WhatLinksHere 一致，返回 `{ links, more }`。`links` 的每一项为 `{ ns, title, link, transclusion, redirect, redirectLinks }`：`link` 表示链接到该页面，`transclusion` 表示嵌入了它，`redirect` 表示这是一个重定向，`redirectLinks` 是经由该重定向链入的页面。链入和嵌入各取前 `limit` 个，按页面合并；任一还有更多时 `more` 为 `true`。

## `quickUsageUI`（core，界面）

- `show(kind, target)`：打开独立的列表窗口（无遮罩、可拖动，标题带页面名），`kind` 为 `'templates'`、`'images'` 或 `'backlinks'`，返回窗口。快速编辑窗口里的「嵌入」「文件」「链入」选项卡由本插件通过 [`view.addTab`](/development/api-references/features/quick-edit#选项卡) 注册，不经过此方法。
- `showTemplates(target)`、`showImages(target)`、`showBacklinks(target)`：分别等价于以对应的 `kind` 调用 `show`。

快速编辑在编辑旧版本时，传给使用情况的 `target` 带上 `revision`（官方实现仍显示页面当前的使用情况，与 MediaWiki 一致）。

## 事件

| 事件               | 参数      | 说明                                                                     |
| ------------------ | --------- | ------------------------------------------------------------------------ |
| `quick-usage/load` | `payload` | **拦截**。`templates`、`images`、`filesPage`、`backlinks` 取数据之前触发 |

`payload` 为 `{ kind, target, load }`，`kind` 是 `'templates'`、`'images'`、`'files'` 或 `'backlinks'`；`files` 另有 `cursor`、`limit`，`backlinks` 另有 `limit`。`load()` 负责取数据，返回值与对应方法相同。官方界面里，「嵌入」选项卡对应 `templates`，「文件」选项卡（图集）对应 `files`，「链入」选项卡对应 `backlinks`；`images`（只有文件标题的列表）不在官方界面中使用。监听器可以：

- 替换 `payload.load`，用自己的方式取数据（不再请求官方接口）；
- 包装原来的 `load`，在官方结果上加工；
- 不处理时什么都不做，交回官方；返回 `true` 或字符串则中止，字符串作为错误信息显示在选项卡里。

```ts
// 编辑旧版本时，「嵌入」显示那个版本嵌入的页面。
// 注意：action=parse 会把那个版本整页解析一遍，是较重的请求，每次打开选项卡都会发出
ctx.on('quick-usage/load', (payload) => {
  if (payload.kind !== 'templates' || !payload.target.revision) return
  const { revision } = payload.target
  payload.load = async () => {
    const { data } = await ctx.api.get({
      action: 'parse',
      oldid: revision,
      prop: 'templates',
      formatversion: 2,
    })
    return data.parse.templates
  }
})

// 隐藏某些模板：包装官方的 load
ctx.on('quick-usage/load', (payload) => {
  if (payload.kind !== 'templates') return
  const load = payload.load
  payload.load = async () => (await load()).filter((t) => !t.title.startsWith('Template:Doc'))
})
```

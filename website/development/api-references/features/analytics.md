---
title: 使用统计 Analytics
---

# 使用统计 Analytics

用法与设置见[用户文档](/plugins/official/analytics)。

服务名 `analytics`（core）。

- `enabled`：用户是否同意。
- `addEvent(feature, subtype?, page?)`：报告一次功能使用；用户没有同意时什么也不做。
- `flush()`：立即发送队列中的数据。

插件不需要依赖 `analytics` 也能报告使用情况：触发 `analytics/event` 事件即可，统计没有加载或用户没有同意时事件被忽略。

```js twoslash
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push(function (ctx) {
  ctx.emit('analytics/event', { feature: 'my-plugin', subtype: 'opened' })
})
```

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `analytics/event` | `{ feature, subtype?, page? }` | 报告一次功能使用 |

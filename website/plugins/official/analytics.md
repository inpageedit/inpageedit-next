---
title: 使用统计 Analytics
---

# 使用统计 Analytics

**使用统计**向 [InPageEdit Analytics](https://analytics.ipe.wiki/) 报告你使用了哪些功能，帮助开发者了解 IPE 的使用情况、改进功能。它默认关闭，只有你同意之后才会收集和发送数据。

## 使用方式

第一次加载时，页面上会询问你是否启用。选择「启用」或「禁用」后，这个浏览器中不会再问；直接关掉提示不算回答，下次加载时还会询问。设置被站点或你的 common.js 锁定时不会询问。

之后可以随时在设置面板「通用」分页的「InPageEdit Analytics」中开关，那里也列出了会收集的数据，并链接到统计平台和你自己的数据。

**会收集的数据**

- **使用数据**：你何时使用了哪些功能、编辑了哪些页面等；
- **用户信息**：你的用户名和用户 ID；
- **站点信息**：wiki 的 API 地址和站点名称。

不会收集任何敏感数据。数据先在浏览器中排队，每分钟、队列满 50 条或离开页面时发送；关闭统计时清空队列。

## 设置

命名空间 `analytics`。

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `false` | 与社区分享使用数据 |

## 开发者参考

服务名 `analytics`（core）。

- `enabled`：用户是否同意。
- `addEvent(feature, subtype?, page?)`：报告一次功能使用；用户没有同意时什么也不做。
- `flush()`：立即发送队列中的数据。

插件不需要依赖 `analytics` 也能报告使用情况：触发 `analytics/event` 事件即可，统计没有加载或用户没有同意时事件被忽略。

```js twoslash
;(window.__IPE_MODULES__ ||= []).push((ctx) => {
  ctx.emit('analytics/event', { feature: 'my-plugin', subtype: 'opened' })
})
```

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `analytics/event` | `{ feature, subtype?, page? }` | 报告一次功能使用 |

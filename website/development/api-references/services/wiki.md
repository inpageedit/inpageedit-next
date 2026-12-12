# ctx.wiki

站点信息、当前用户与地址。engine 层，在 Node.js 中同样可用。

数据来自 `action=query&meta=siteinfo|filerepoinfo|userinfo`，并缓存在 `ctx.storage` 中：站点信息缓存 3 天；用户信息超过 30 分钟时先使用缓存，再在后台刷新。宿主告知的当前用户（浏览器中来自 `mw.config`）与缓存不一致时，不使用缓存。

## 站点

| 成员 | 说明 |
| --- | --- |
| `siteInfo: WikiSiteInfo` | 完整的 siteinfo 查询结果 |
| `general: WikiSiteGeneralInfo` | `siprop=general`，例如 `sitename`、`lang`、`server` |
| `namespaces` | 命名空间，键为命名空间 ID |
| `namespaceAliases` | 命名空间别名 |
| `namespaceMap` | `{ id, canonical, aliases }[]`，按 ID 排序 |
| `specialPageAliases` | 特殊页面别名 |
| `magicWords` | 魔术字 |
| `allowedFileExtensions: string[]` | 允许上传的文件扩展名 |
| `fileRepos: WikiFileRepo[]` | 文件仓库，见 [ctx.wikiFile](./wikiFile) |

## 用户

| 成员 | 说明 |
| --- | --- |
| `userInfo: WikiUserInfo` | `{ id, name, groups, rights, options, … }`；未登录时 `id` 为 0 |
| `userOptions` / `userGroups` / `userRights` | `userInfo` 中对应的字段 |
| `bootstrap: WikiBootstrap \| undefined` | 宿主提供的事实：`{ user?: { id, name }, userLanguage? }` |
| `hasRight(right): boolean` | 是否拥有某个权限 |
| `hasAnyRight(...rights): boolean` | 是否拥有其中任意一个权限 |
| `inGroup(name): boolean` | 是否属于某个用户组 |
| `inAnyGroup(...names): boolean` | 是否属于其中任意一个用户组 |
| `isUserBlocked: boolean` | 是否有仍生效的封禁（包括部分封禁；不表示所有页面禁止编辑） |
| `getBlockInfo(): WikiUserBlockInfo \| null` | 封禁信息，含 `blockpartial` 和数字 `blockedbyid`（0 表示无对应用户）；无本地封禁 ID 时 `blockid` 为 `null`，未被封禁时返回 `null` |

## 地址

| 成员 | 说明 |
| --- | --- |
| `baseUrl` | 站点根地址，例如 `https://example.org` |
| `articlePath` / `scriptPath` | 例如 `/wiki/$1`、`/w` |
| `articleBaseUrl` / `scriptBaseUrl` | 根地址加上述路径 |
| `getScriptUrl(name = 'index'): string` | 例如 `getScriptUrl('api')` → `https://example.org/w/api.php` |
| `mainPageName` / `mainPageUrl` | 首页标题、首页地址 |
| `landingPageUrl` | `siprop=general` 的 `base` |
| `getMainpageUrl(params?): string` | 首页地址，附带查询参数 |
| `getUrl(title, params?): string`<br>`getUrl(pageId, params?): string` | 页面地址。传标题时使用条目路径；传页面 ID 时为 `index.php?curid=…`；传空字符串时为 `index.php`。`params` 作为查询参数附加 |

`getUrl` 也挂在上下文上，可以直接写 `ctx.getUrl()`：

```ts twoslash
if (ctx.wiki.hasRight('delete')) {
  const url = ctx.getUrl('Sandbox', { action: 'delete' })
}
const sitename = ctx.wiki.general.sitename
```

## `invalidateCache(): Promise<void>`

清除站点信息和用户信息的缓存，下次启动时重新获取。已加载的数据不变。

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `wiki/user-changed` | `{ previous, current }` | 后台刷新发现 API 已经以另一个用户的身份应答（例如在其他标签页中切换了账号）。`userInfo` 已更新为 `current` |
| `clear-cache` | — | 要求丢弃缓存，监听者各自清理。`ctx.wiki` 和快速上传会响应它。设置面板「关于」页的「清除缓存并重新加载」按钮会触发它；插件也可以自己触发：`await ctx.parallel('clear-cache')` |

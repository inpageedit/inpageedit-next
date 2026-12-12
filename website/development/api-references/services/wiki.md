# ctx.wiki

站点信息、当前用户与地址。engine 层，在 Node.js 中同样可用。

数据来自 `action=query&meta=siteinfo|filerepoinfo|userinfo`，并缓存在 `ctx.storage` 中。站点信息缓存 3 天；用户信息仅在 30 分钟内且与宿主提供的已登录账号相符时复用（浏览器中来自 `mw.config`），否则先向 API 确认身份，再初始化偏好和插件。切换账号后，应重新加载页面或创建新的引擎实例。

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
| `isUserBlocked: boolean` | 是否正处于封禁中 |
| `getBlockInfo(): WikiUserBlockInfo \| null` | 封禁信息；未被封禁时为 `null` |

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
| `wiki/user-changed` | `{ previous, current }` | 启动时重新验证过期用户缓存，发现 API 以不同账号应答。`ctx.wiki.userInfo` 已是 `current`，其他服务按该账号初始化；运行中的实例不会后台切换账号 |
| `clear-cache` | — | 要求丢弃缓存，监听者各自清理。`ctx.wiki` 和快速上传会响应它。设置面板「关于」页的「清除缓存并重新加载」按钮会触发它；插件也可以自己触发：`await ctx.parallel('clear-cache')` |

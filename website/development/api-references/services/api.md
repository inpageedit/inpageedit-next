# ctx.api

当前 wiki 的 MediaWiki API 客户端。engine 层，在 Node.js 中同样可用。

## `ctx.api`

[wiki-saikou](https://github.com/moegirlwiki/wiki-saikou) 的客户端（类型 `ApiClient`），已指向当前 wiki 的 `api.php`。常用方法：

| 方法 | 说明 |
| --- | --- |
| `get<T>(params, options?)` | 发送 GET 请求 |
| `post<T>(body, options?)` | 发送 POST 请求；`body` 可以是参数对象、`URLSearchParams` 或 `FormData` |
| `postWithToken<T>(type, body, options?)` | 附带指定类型的 token（如 `'csrf'`、`'watch'`）发送 POST 请求 |
| `postWithEditToken<T>(body)` | 等同于 `postWithToken('csrf', body)` |
| `getToken(type?, noCache?)` | 获取 token，默认 `'csrf'` |

请求都返回 `Promise<{ data: MwApiResponse<T>, … }>`，`data` 是 API 返回的 JSON。浏览器中的客户端开启了 `throwOnApiError`：API 返回错误时，Promise 以 wiki-saikou 的 `MediaWikiApiError` reject，`error.code` 是 MediaWiki 的错误代码。Node.js 中由宿主创建客户端，行为取决于它的配置。

```ts twoslash
const { data } = await ctx.api.get({
  action: 'query',
  meta: 'siteinfo',
})

await ctx.api.postWithEditToken({
  action: 'edit',
  title: 'Sandbox',
  appendtext: '\n测试',
  summary: '测试',
})
```

完整的选项和返回类型见 wiki-saikou 的类型定义。

## `ctx.apiService`

管理主客户端和其他站点（例如共享文件仓库）的客户端。

| 成员 | 说明 |
| --- | --- |
| `client: ApiClient` | 主客户端，即 `ctx.api` |
| `endpoint: string` | 主 wiki 的 API 地址，例如 `https://example.org/w/api.php` |
| `wikiKey: string` | 主 wiki 的稳定标识（`host` + 路径，去掉 `/api.php`），`ctx.storage` 用它在 wiki 之间隔离数据 |
| `getClient(endpoint: string): ApiClient` | 返回其他 API 地址的客户端。相对地址按主地址解析；与主地址相同时返回 `ctx.api`；同一地址只创建一次。宿主没有提供 `createClient` 时抛错 |
| `getClientByFileRepo(repo: WikiFileRepo): ApiClient` | 返回文件仓库所在站点的客户端，见 [ctx.wikiFile](./wikiFile) |

## 宿主配置

在 Node.js 等环境中自行创建实例时，通过 `InPageEditConfig.api` 提供客户端：

```ts
interface ApiServiceConfig {
  /** 必填，缺少时构造 InPageEdit 会抛错 */
  client: ApiClient
  /** 为其他 API 地址创建客户端，由宿主决定如何认证 */
  createClient?: (endpoint: string, primary: ApiClient) => ApiClient
}
```

浏览器中，同源地址共享登录状态，跨域地址通过 CORS 和中央登录 cookie 访问。

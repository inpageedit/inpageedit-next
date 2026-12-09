# ctx.wikiPage

创建页面模型，读取、编辑、移动和删除页面。engine 层，在 Node.js 中同样可用。

## 创建页面对象

| 方法 | 说明 |
| --- | --- |
| `newFromTitle(title: string \| IWikiTitle, converttitles = false, rvsection?): Promise<IWikiPage>` | 按标题获取 |
| `newFromPageId(pageid: number, rvsection?): Promise<IWikiPage>` | 按页面 ID 获取 |
| `newFromRevision(revid: number, rvsection?): Promise<IWikiPage>` | 按版本 ID 获取，`revisions[0]` 是该版本 |
| `newBlankPage(init?: Partial<PageInfo>): IWikiPage` | 不请求 API，用给定的信息创建页面对象 |
| `WikiPage` | 页面类，静态方法 `newFromApi(params)`、`newBatchFromApi({ titles?, pageids?, revids?, … })`、`newBlankPage(init?)` |

`newFrom*` 会一次性查询页面信息、权限、模板、文件和最新版本（含内容）。`rvsection` 只获取某个段落的内容。API 没有返回页面时抛错；不存在的页面会正常返回，`pageInfo.missing` 为 `true`。

```ts twoslash
const page = await ctx.wikiPage.newFromTitle('Sandbox')
const text = page.revisions[0]?.content ?? ''
if (page.userCanEdit()) {
  await page.edit({ text: text + '\n测试', summary: '测试' })
}
```

## `IWikiPage`

| 成员 | 说明 |
| --- | --- |
| `pageInfo: PageInfo` | `prop=info` 等查询的原始结果 |
| `fetchedAt?: string` | 获取页面时的服务器时间；`newBlankPage` 创建的页面没有 |
| `pageid`、`title`、`ns`、`contentmodel`、`lastrevid` | `pageInfo` 中的同名字段 |
| `fullurl`、`canonicalurl`、`editurl` | 页面地址 |
| `revisions` | 版本列表（`{ revid, user, timestamp, comment, content, … }[]`） |
| `templates`、`images` | 页面使用的模板与文件 `{ ns, title }[]` |
| `userCan(action: 'edit' \| 'move' \| 'delete'): boolean` | 当前用户能否执行该操作 |
| `userCanEdit(): boolean` | 等同于 `userCan('edit')` |

### `edit(payload)`

`payload` 接受 `action=edit` 的参数（`text`、`appendtext`、`prependtext`、`summary`、`section`、`watchlist`、`createonly` 等）。默认附带 `starttimestamp`（`fetchedAt`）和 `basetimestamp`（`revisions[0]` 的时间），使编辑冲突和页面在获取后被删除的情况能被 MediaWiki 识别。返回响应，`data.edit` 为 `{ result, pageid, title, newrevid?, nochange?, … }`。

失败时抛出 `MediaWikiApiError`：API 返回错误时 `code` 是 MediaWiki 的错误代码（例如 `editconflict`）；`result` 不是 `Success` 时 `code` 为 `editfailure`。

### 其他操作

| 方法 | 说明 |
| --- | --- |
| `parse(params?)` | `action=parse` 当前页面，返回 `data.parse`（`text`、`sections`、`displaytitle` 等） |
| `preview(text, params?)` | 以当前页面为标题解析 `text`，返回值同 `parse` |
| `moveTo(title, reason?, params?)` | 移动页面，默认同时移动讨论页和子页面（`movetalk`、`movesubpages` 可改为 `false`） |
| `delete(reason?, params?)` | 删除页面，`params.deletetalk` 同时删除讨论页 |

`moveTo` 和 `delete` 会附带 csrf token。API 返回错误时的行为见 [ctx.api](./api)。

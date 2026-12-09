# ctx.currentPage

浏览器正在显示的页面。core 层，仅在浏览器中可用。

初始信息来自 IPE 启动时读取的 `mw.config`。页面通过 `history.pushState` 等方式无刷新地切换到其他页面后，信息改为从地址栏解析。

| 成员 | 说明 |
| --- | --- |
| `wikiTitle: IWikiTitle \| null` | 当前页面的标题；无法确定时为 `null` |
| `url: URL` | 当前地址 |
| `params: URLSearchParams` | 当前地址的查询参数 |
| `action: string` | 地址中的 `action=`，默认 `view` |
| `oldRevisionId: number \| undefined` | 正在查看旧版本（`?oldid=`）时为该版本 ID，否则为 `undefined` |
| `isMainPage: boolean` | 是否为首页（来自 `mw.config`） |
| `isEditable: boolean` | 是否为可以编辑 wikitext 的页面（有标题，且不在特殊或媒体等虚拟命名空间） |
| `pageContext: PageContext` | 启动时 `mw.config` 的快照（`wgPageName`、`wgAction`、`wgRevisionId` 等）。无刷新导航后不会更新，不要用它判断当前页面 |

```ts twoslash
const { currentPage } = ctx
if (currentPage.isEditable && currentPage.action === 'view') {
  console.log(currentPage.wikiTitle?.getPrefixedText())
}
```

## 事件

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `current-page/changed` | — | 地址无刷新地切换到了另一个页面。只改变锚点或 `action` 等参数时不触发 |

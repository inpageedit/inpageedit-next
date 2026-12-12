# ctx.wikiTitle

标题模型与站内链接解析。按当前 wiki 的命名空间、别名和大小写规则处理标题。engine 层，在 Node.js 中同样可用。

## 创建标题

| 方法 | 说明 |
| --- | --- |
| `newTitle(title: string \| IWikiTitle, namespace?: number): IWikiTitle` | 从文本创建标题。传入 `namespace` 时，文本中的同名前缀会被去掉，其他前缀视为标题的一部分；传入 `IWikiTitle` 时原样返回。主标题为空时抛错 |
| `newMainPageTitle(): IWikiTitle` | 首页的标题 |
| `newTitleFromUrl(url: string \| URL): Promise<IWikiTitle \| null>` | 从站内链接获取标题；链接只带 `curid` 时请求 API |
| `newTitleFromPageId(pageId: number): Promise<IWikiTitle \| null>` | 按页面 ID 获取标题（请求 API，结果缓存） |
| `newTitleFromRevision(revId: number): Promise<IWikiTitle \| null>` | 按版本 ID 获取标题（请求 API，结果缓存） |
| `Title` | 标题类：`new ctx.wikiTitle.Title(title, namespace?)` 与 `newTitle` 相同 |

```ts twoslash
const title = ctx.wikiTitle.newTitle('template talk:hello world')
title.getPrefixedText() // "Template talk:Hello world"
title.getSubjectPage().getPrefixedDBKey() // "Template:Hello_world"
title.getURL({ action: 'edit' }).toString()
```

标题模型会合并用于页面名的空格和下划线，并规范化 Unicode。构造和修改都拒绝规范化后的空标题或非法命名空间 ID；修改失败时保留原值。完整的标题合法性仍以 MediaWiki 服务端为准。

## `IWikiTitle`

| 方法 | 说明 |
| --- | --- |
| `getMainText()` / `getMainDBKey()` | 不带命名空间的标题，`Hello world` / `Hello_world` |
| `getPrefixedText()` / `getPrefixedDBKey()` | 带命名空间的标题；`toString()`、`toText()` 同 `getPrefixedText()` |
| `getNamespaceId()` | 命名空间 ID |
| `getNamespaceText()` / `getNamespaceDBKey()` | 命名空间名称 |
| `getSubjectPage(): IWikiTitle` | 主页面；本身是主页面时返回自身 |
| `getTalkPage(): IWikiTitle \| null` | 讨论页；本身是讨论页时返回自身，不能有讨论页时返回 `null` |
| `getURL(params?): URL` | 页面地址 |
| `equals(other: IWikiTitle \| string): boolean` | 是否为同一标题 |
| `isSpecial(name: string): boolean` | 是否为指定的特殊页面，识别本地化别名（例如 `isSpecial('diff')` 匹配 `Special:差异`） |
| `setTitle(title)`、`setMainText(text)`、`setNamespaceText(text)`、`setNamespaceId(id)` | 修改标题，返回自身 |
| `newTitle(title, namespace?)` | 用同一站点的规则创建另一个标题 |

## 链接解析

| 方法 | 说明 |
| --- | --- |
| `parseWikiLink(link: string \| URL): WikiLinkMetadata \| null` | 解析站内链接；不是站内链接、或以 `#`、`javascript:` 等开头时返回 `null` |
| `isWikiLink(url: string): boolean` | 是否指向本站的条目路径、`index.php` 或首页 |
| `validateHrefAttr(href: string \| null): boolean` | `href` 是否值得解析（排除 `#`、`javascript:`、`vbscript:`、`file:`） |
| `resolveSpecialPageTarget(title: IWikiTitle \| string)` | 把 `Special:MyPage`、`Special:MyTalk`、`Special:Edit/…`、`Special:TalkPage/…`、`Special:NewSection/…` 解析为 `{ title, action?, section? }`；其他页面返回 `null` |

```ts
interface WikiLinkMetadata {
  title?: IWikiTitle
  pageId?: number // ?curid=
  revId?: number // ?oldid=
  url: URL
  params: URLSearchParams
  hash: string
  action: 'view' | 'edit' | 'create' | 'diff' | string
}
```

`title`、`pageId`、`revId` 中只有一个有值，优先级与 MediaWiki 相同：`oldid` > `curid` > 标题。

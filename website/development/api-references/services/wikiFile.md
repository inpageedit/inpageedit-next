# ctx.wikiFile

文件仓库、文件地址与上传。engine 层，在 Node.js 中同样可用。

## 文件仓库

| 成员 | 说明 |
| --- | --- |
| `fileRepos: WikiFileRepo[]` | 站点的文件仓库（`meta=filerepoinfo`） |
| `localFileRepo` | 本地仓库 |
| `defaultFileRepo` | 本地仓库，没有时为第一个仓库 |
| `writableFileRepo` | 当前用户可以上传的仓库；没有时为带有 `scriptDirUrl` 的外部仓库 |

```ts
interface WikiFileRepo {
  name: string
  displayname: string
  local: boolean
  canUpload: boolean
  rootUrl: string
  url: string
  thumbUrl: string
  scriptDirUrl: string
  initialCapital: boolean
}
```

## 文件地址

| 方法 | 说明 |
| --- | --- |
| `getFileName(title: string \| IWikiTitle): string` | 文件名（不含命名空间）。不带前缀的文本按 `File:` 处理；标题不在文件或媒体命名空间时抛错 |
| `getHashPath(title, hashLevel = 2): string` | 哈希目录路径，例如 `a/ab/Example.png` |
| `getFileUrl(title, repo?: WikiFileRepo, hashLevel = 2): string` | 按已知哈希层级生成 URL，默认使用 `defaultFileRepo`；没有仓库时抛错。仓库路径不明确时使用 `lookupFileUrl` |
| `lookupFileUrl(title, repo?: WikiFileRepo): Promise<string \| undefined>` | 用 `imageinfo` 查实际原图地址；默认查询主站可见的文件，传入仓库则直接查询仓库所在 Wiki |

## `upload(params, repo?)`

上传文件（`action=upload`），默认上传到 `writableFileRepo`，请求发往该仓库所在站点的 API（见 [ctx.apiService](./api#ctx-apiservice)），不设超时。

`params` 接受 `Partial<UploadFileParams>`，即 `action=upload` 的参数：`file`、`url`、`filekey`、`chunk`、`filename`、`comment`、`text`、`tags`、`watchlist`、`ignorewarnings`、`stash` 等。以下情况抛错：

- 没有可写的仓库；
- `file`、`url`、`chunk`、`filekey` 一个都没有。

返回响应，`data.upload` 为 `UploadFileResult`：

```ts
type UploadFileResult =
  | { result: 'Success'; filename: string; imageinfo: WikiImageInfo }
  | {
      result: 'Failure' | 'Warning' | 'Continue' | 'Poll'
      filekey: string
      warnings?: { exists?: string; nochange?: { timestamp: string }; duplicate?: string[] }
    }
```

```ts twoslash
declare const file: File
// ---cut---
const { data } = await ctx.wikiFile.upload({
  file,
  filename: 'Example.png',
  comment: '上传示例',
})
if (data.upload.result === 'Warning') {
  console.log(data.upload.warnings)
}
```

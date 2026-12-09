# 内置服务

内置服务与 IPE 实例同生共死，插件**无需在 `inject` 中声明**即可直接使用。engine 层的服务不依赖浏览器，在 Node.js 中同样可用；core 层的服务只在浏览器中存在。其余由插件提供的服务（`quickEdit`、`toolbox` 等）必须写进 `inject` 才能使用，见[服务与依赖](/development/plugins-101/4.services)和[内置功能](/development/api-references/features/)。

| 服务 | 层 | 用途 | 参考 |
| --- | --- | --- | --- |
| `ctx.api` / `ctx.apiService` | engine | MediaWiki API 客户端 | [api](./api) |
| `ctx.storage` | engine | 异步键值存储 | [storage](./storage) |
| `ctx.wiki` / `ctx.getUrl` | engine | 站点信息、当前用户、权限、地址 | [wiki](./wiki) |
| `ctx.wikiPage` | engine | 页面模型：读取、编辑、移动、删除 | [wikiPage](./wikiPage) |
| `ctx.wikiTitle` | engine | 标题模型与链接解析 | [wikiTitle](./wikiTitle) |
| `ctx.wikiFile` | engine | 文件仓库、文件地址与上传 | [wikiFile](./wikiFile) |
| `ctx.preferences` | engine | 偏好设置 | [preferences](./preferences) |
| `ctx.i18n` / `ctx.$` | engine | 国际化 | [i18n](./i18n) |
| `ctx.loader` | engine | 插件加载器：内置功能与市场插件的开关 | [loader](./loader) |
| `ctx.currentPage` | core | 浏览器正在显示的页面 | [currentPage](./currentPage) |
| `ctx.modal` | core | 弹窗与通知 | [modal](./modal) |
| `ctx.dom` / `ctx.mount` | core | 挂载 DOM，插件卸载时自动移除 | [dom](./dom) |
| `ctx.resourceLoader` | core | 加载样式表和脚本 | [resourceLoader](./resourceLoader) |
| `ctx.theme` | core | 明暗主题 | [theme](./theme) |

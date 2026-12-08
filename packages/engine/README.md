# @inpageedit/engine

InPageEdit NEXT 的编排引擎，与运行环境无关：`InPageEdit` 上下文（基于 [Cordis](https://cordis.io)）、wiki 模型、API、存储、偏好、i18n、功能组合（preset），以及各功能的逻辑服务（快速编辑、快速差异、快速上传……）。它不接触 `window`、`document` 或 `mw`。

**一般不需要直接安装它。** 在 wiki 上使用 IPE、或者开发 IPE 插件，请看 [`@inpageedit/core`](https://www.npmjs.com/package/@inpageedit/core)：core 是浏览器层兼发行版，打包了 engine，并重新导出它的全部 API 和类型。

直接依赖 engine 的场景：在浏览器之外（Node.js、测试、命令行工具）复用 IPE 的逻辑层。

```bash
npm i @inpageedit/engine@canary
```

- 文档：<https://www.ipe.wiki/development/>
- 源码：<https://github.com/inpageedit/inpageedit-next/tree/master/packages/engine>

## License

MIT

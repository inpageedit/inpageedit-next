# @inpageedit/vite-plugin

用 Vite 开发和构建 InPageEdit NEXT 插件：

- **在线上 wiki 里热更新**：dev server 把插件加载进任意一个装有 IPE 1.0 的 wiki 页面；改代码后只有这个插件被替换，页面不刷新，正在编辑的内容和其他功能都不受影响。
- **构建即可上架**：产物对照 `package.json#$ipe` 检查，可以直接发布到 npm、列进插件市场。

```bash
npm i -D vite @inpageedit/vite-plugin@canary @inpageedit/core@canary
```

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { ipePlugin } from '@inpageedit/vite-plugin'

export default defineConfig({
  plugins: [ipePlugin()],
})
```

插件入口默认是 `src/index.ts`（`export default` 一个插件）。运行 `npx vite`，把它打印出的那行代码粘贴到 wiki 页面的控制台即可开始开发；`npx vite build` 输出发布用的产物。

完整教程：[用 `@inpageedit/vite-plugin` 开发并发布到 npm](https://www.ipe.wiki/development/migration-1.0#vite-plugin)

## License

MIT

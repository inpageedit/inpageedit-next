# ctx.resourceLoader

为插件加载样式表和脚本。core 层，仅在浏览器中可用。

| 方法 | 说明 |
| --- | --- |
| `loadStyle(href: string, attrs?): Promise<HTMLLinkElement>` | 加载样式表。插入在 `<head>` 中站点样式之前，站点样式可以覆盖它。同一地址只插入一次；最后一个加载它的插件卸载时移除 |
| `loadScript(src: string, attrs?): Promise<HTMLScriptElement>` | 加载脚本。同一地址只加载一次；脚本运行后无法卸载 |

`attrs` 是要设置在元素上的属性 `Record<string, string | boolean | null | undefined>`：`true` 设置为空属性，`false`、`null`、`undefined` 不设置。加载失败时 Promise 以 `error` 事件 reject。

插件不需要也不能自己卸载资源：

```ts twoslash
await ctx.resourceLoader.loadStyle('https://example.org/my-plugin.css')
await ctx.resourceLoader.loadScript('https://example.org/lib.js', { crossorigin: 'anonymous' })
```

同一地址已有元素时，两个方法都立即 resolve，不等待该元素加载完成。

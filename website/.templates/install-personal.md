## 个人安装方式

### 使用模块脚本（推荐）

在个人 JS 页面添加以下 ES5 引导代码（适用于 MediaWiki 1.35 的 ResourceLoader）。InPageEdit 本体仍作为外部模块加载，需要现代浏览器：

```js [Special:MyPage/common.js]
// InPageEdit NEXT
;(function () {
  var script = document.createElement('script')
  script.src = 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js'
  script.type = 'module'
  document.body.appendChild(script)
}())
```

::: details 其他安装方式

### jQuery

你当然可以使用jQuery简化语法，大多数 MediaWiki 环境都自带 jQuery。

```js [Special:MyPage/common.js]
// InPageEdit NEXT
$(
  '<script src="https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js" type="module"></script>'
).appendTo('body')
```

### 浏览器插件

如果你更喜欢使用浏览器插件（例如油猴），可以使用以下代码（仅供参考，不保证有效）：

```js
// ==UserScript==
// @name         InPageEdit NEXT
// @namespace    https://www.ipe.wiki
// @version      0.1.0
// @description  🚀 模块化、可扩展的 MediaWiki 超级增强插件
// @author       dragon-fish
// @match        *
// @grant        none
// ==/UserScript==

window.RLQ = window.RLQ || []
window.RLQ.push(() => {
  gm.addElement('script', {
    src: 'https://cdn.jsdelivr.net/npm/@inpageedit/core/dist/index.js',
    type: 'module',
  })
})
```

### 下载捆绑包

我们同时提供了 bundled 版本，以便那些有特殊需求的用户使用：[下载地址](https://www.jsdelivr.com/package/npm/@inpageedit/core?tab=files&path=lib)

捆绑包采用传统 UMD 格式打包，没有动态导入，因此加载速度可能略慢。另外，此版本不会尝试自动导入 CSS，因此你需要手动加载 CSS 文件。

:::

::: details 注意事项

### 不要使用 `mw.loader.load` 加载

InPageEdit-NEXT 是 ES 模块脚本，直接使用 `mw.loader` 加载会报错。

如果你更喜欢 `mw.loader`，请加载捆绑包版本（同时你会失去动态导入带来的性能优化）。

### 不要在 MediaWiki 的 JS 页面使用 `import`

你也许有想过这个问题：为什么不直接使用 `import(/** ... */)` 加载 InPageEdit-NEXT？

MediaWiki 1.35 的 ResourceLoader 对站内脚本执行 ES5 语法检查，不接受 `import` 或 `import()`。用上面的 ES5 引导代码插入外部模块脚本，不要把模块源码直接贴进站内 JS。

:::

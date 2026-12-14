# i18n define 返回带类型的句柄

## Goal

`ctx.$` 的签名是 `(key: string, params?: Record<string, unknown>)`，写错 key 只会在运行时显示 key 原文。插件作者为了拿到 key 检查，各自手写 `const t = (key: keyof typeof en, …) => ctx.$(`${ns}.${key}`, …)`。让 `ctx.i18n.define()` 像 `ctx.preferences.define()` 一样返回一个带类型的句柄，插件不再需要这层包装。

## Scope

- In：engine 的 `I18nService.define()` 返回值与类型；core skills、plugins-101 i18n 章节与 API 参考 `ctx.i18n` 页。
- Out：`ctx.$` 本身的签名；plugin-registry 中现有插件的迁移；从模板占位符推断参数类型。

## Decisions

1. `define(namespace, sources)` 返回 `I18nHandle<K>`：原来那个加载完成即 resolve 的 `Promise<void>`，上面多两个成员：`$` 方法和只读的 `namespace`（定义时传入的命名空间）。
   Why：两个仓库的 40 处调用都只把返回值当 Promise 用（`await`、`.then`、`void`、存起来稍后等），挂成员不改变任何现有行为，属于非破坏性变更，可以在 1.0.x 发布。
   Rejected：返回 `{ $, ready }` 的普通对象——会让所有 `await define()` 失去等待效果。

2. `handle.$(key, params?)` 的 key 是命名空间内的相对 key，不带前导点：`define('quickThank', …).$('title')` 等价于 `ctx.$('quickThank.title')`。命名空间在句柄里绑定，不依赖调用方 scope。
   Why：与 `preferences.define(…).get('key')` 一致；在任何回调里调用都解析到同一个命名空间。

3. key 的类型从 `sources.en` 推断：嵌套对象展开成点路径，复数后缀 `_zero` `_one` `_two` `_few` `_many` `_other` 去掉后合并。`sources` 里没有 `en` 时 key 退化为 `string`。
   Why：`en.json` 是唯一的英文源；复数 key 的调用方传的是去掉后缀的 key。

4. 默认的 `params` 是 `Record<string, unknown>`（含 `count`），不从占位符推断。
   Why：词条来自 JSON import，TypeScript 把 JSON 里的字符串值推成 `string`，拿不到模板字面量，无法推出占位符。TypeScript 将来能保留 JSON 字面量类型时，再从占位符推断参数；`$` 的 `params` 保持宽松，日后收紧个别 key 的参数（例如句柄上新增一个只影响类型的方法）只是纯新增，不破坏现有调用。
   Rejected：词条改写成 `.ts` 加 `as const` 以拿到字面量——放弃 JSON 源文件，维护成本高于收益。

5. key 推断的精度取决于词条源的类型：JSON 给出 key，`.ts` 加 `as const` 给出字面量，YAML 等格式取决于构建插件的类型声明，缺省时退化为 `string`。引擎不限定词条文件格式。

6. 以 `$` 开头的覆盖层定义（`define('$zh-hans', …)`）返回值保持 `Promise<void>`，通过重载区分。
   Why：覆盖层不是命名空间，没有可绑定的 key 空间。

## Acceptance

- `define('ns', { en: { a: 'x', b: { c: 'y' }, n_one: '1', n_other: '{count}' } }).$` 接受 `'a'`、`'b.c'`、`'n'`，拒绝 `'n_one'`、`'zz'`（类型检查）。
- `handle.$('a')` 的结果与 `ctx.$('ns.a')` 相同，在插件的异步回调里调用也一样；`handle.namespace` 为 `'ns'`。
- `await define(…)` 与 `define(…).then(…)` 的行为不变；现有 engine 与 core 测试、typecheck 通过。
- core skills 与 plugins-101 的 i18n 章节用句柄写法作示例。

---
name: inpageedit
description: InPageEdit (IPE) 1.0 primer for coding agents. Use before writing, reviewing or migrating an IPE plugin, or a wiki script (common.js, gadget) that customizes IPE. IPE 1.0 differs from 0.19 and most examples online; read this first, then look up exact names in the inpageedit-cheatsheet skill.
---

# InPageEdit 1.0 for agents

InPageEdit (IPE) is a MediaWiki editing toolkit built on [Cordis](https://cordis.io), a plugin
framework with dependency injection. 1.0 rewrote the plugin API: almost every IPE snippet online,
and most of your priors, are 0.19. Code that calls `BasePlugin`, `@Inject`, `` ctx.$`…` ``,
`ctx.quickEdit(…)`, `get$content()` or `window.ipe.on(…)` is 0.19 and does not work.

Authority, in order: the `.d.ts` of `@inpageedit/core` (it re-exports `@inpageedit/engine`), the
docs at https://www.ipe.wiki/development/, then this file. Read the source when a mechanism
matters; this file lists what is easy to get wrong.

## Where the code lives

| You are writing                                                    | Shape                                                                 | Gets IPE from                         |
| ------------------------------------------------------------------ | --------------------------------------------------------------------- | ------------------------------------- |
| A wiki script: `Special:MyPage/common.js`, `MediaWiki:Gadget-*.js` | Plain JS, no imports, no build                                        | `window.__IPE_MODULES__`              |
| A plugin package for the plugin market                             | ESM built with `@inpageedit/vite-plugin`, `export default` the plugin | `import type` from `@inpageedit/core` |

Both are the same thing: a Cordis plugin that receives its own context `ctx`.

```js
// Wiki script: works whether IPE loads before or after this line
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  name: 'my-script', // shown as the source of locks and in errors
  inject: ['toolbox'], // feature services this plugin needs
  apply: function (ctx) {
    ctx.toolbox.addButton({
      id: 'my-script',
      icon: '⭐',
      tooltip: 'Hi',
      onClick: function () {
        alert('hi')
      },
    })
  },
})
```

```ts
// Plugin package: src/index.ts
import type { InPageEdit } from '@inpageedit/core'

export default {
  name: 'my-plugin',
  inject: ['toolbox'],
  apply(ctx: InPageEdit) {
    ctx.toolbox.addButton({ id: 'my-plugin', icon: '⭐', onClick: () => {} })
  },
}
```

## The rules

1. **Everything goes through your own `ctx`.** Each plugin gets a context; every side effect made
   through it (listeners, buttons, DOM, styles, modals, preferences, i18n) is undone when the
   plugin is disposed, reloaded or loses a dependency. Never reach for `window.ipe`, `ctx.root` or
   the root instance inside a plugin: effects registered there outlive the plugin.
2. **Leave cleanup to Cordis.** There is no `stop()`, no `removeButton`, no `on('dispose')` for IPE
   APIs. Your own browser side effects (timers, `addEventListener`, `document` changes) go in
   `ctx.effect(() => { …; return undo })`.
3. **Declare dependencies.** Feature services (`quickEditUI`, `toolbox`, `preferencesUI`, `market`,
   `quickDiffUI`…) must be listed in `inject`; built-in services (`api`, `wiki`, `wikiPage`,
   `wikiTitle`, `preferences`, `i18n`, `storage`, `modal`, `mount`, `resourceLoader`, `currentPage`,
   `theme`) need not be. A plugin whose `inject` is not satisfied does not run at all, silently:
   a user can switch any feature off. For "use it if present", wrap the code in
   `ctx.inject(['quickDiffUI'], (ctx) => { … })` instead.
4. **`apply` may run many times.** It runs again each time a dependency comes back (a feature
   toggled, a plugin hot-reloaded). Keep state inside `apply` or the class instance, not in module
   scope, and do not assume a single run.
5. **Extend IPE's windows through events and slots, never by DOM surgery.** Listen to
   `quick-edit-ui/opened` (and the other `*-ui/opened` events), then
   `ctx.mount(view.slots.toolbar, el)`. `slots` are the only stable UI contract; `view.root` and
   class names inside windows change between versions. No `MutationObserver`, no `querySelector`
   into IPE's windows.
6. **Intercept with `before-*` events.** `quick-edit/before-submit`, `quick-move/before-submit`,
   `quick-diff/before-compare`… : mutate the payload in place to change it; return a non-nullish,
   non-`false` value to abort (quick edit shows a returned string as the warning). Listeners get
   positional arguments, and the payload is not always the first: check the event's signature
   in the cheatsheet or the `Events` interface.

   ```js
   ctx.on('quick-edit/before-submit', (session, submission) => {
     // submission: { text, summary, minor, watchlist }; session.page is the page being saved
     if (!submission.summary.trim()) return 'Write a summary first'
     submission.text = submission.text.replace(/[ \t]+$/gm, '')
   })
   ```

## A complete example

A wiki script with a toolbox button, a preference with its form and translations, and a
quick-edit tab. The shapes here (form fields, label keys, tab hooks) are the ones to copy.

```js
;(window.__IPE_MODULES__ = window.__IPE_MODULES__ || []).push({
  name: 'word-stats',
  inject: ['toolbox', 'quickEditUI'],
  apply: function (ctx) {
    // Same name for i18n and preferences: form labels starting with "." resolve here
    ctx.i18n.define('wordStats', {
      en: {
        button: 'Word count',
        count: '{count} words',
        tab: 'Stats',
        chars: '{count} characters',
        prefs: { title: 'Word stats', showTab: 'Show a Stats tab in quick edit' },
      },
      'zh-hans': {
        button: '字数统计',
        count: '{count} 个词',
        tab: '统计',
        chars: '{count} 个字符',
        prefs: { title: '字数统计', showTab: '在快速编辑中显示「统计」分页' },
      },
    })

    var Schema = ctx.Schema
    var prefs = ctx.preferences.define('wordStats', {
      schema: Schema.object({ showTab: Schema.boolean().default(true) }),
      form: {
        category: 'editor', // a settings tab: 'general' or 'editor'
        title: '.prefs.title',
        fields: [{ key: 'showTab', type: 'boolean', label: '.prefs.showTab' }],
      },
    })

    ctx.toolbox.addButton({
      id: 'word-stats',
      icon: '🔢',
      tooltip: function () {
        return ctx.$('.button')
      }, // a function follows language switches
      onClick: function () {
        var title = ctx.currentPage.wikiTitle.getMainText()
        var count = title.split(/\s+/).filter(Boolean).length
        ctx.modal.notify('info', {
          title: ctx.$('.button'),
          content: ctx.$('.count', { count: count }),
          closeAfter: 3000,
        })
      },
    })

    ctx.on('quick-edit-ui/opened', function (view) {
      if (!prefs.get('showTab')) return
      var output
      var dispose = ctx.effect(function () {
        return view.addTab({
          name: 'word-stats',
          label: function () {
            return ctx.$('.tab')
          },
          render: function (container) {
            output = document.createElement('p')
            container.append(output) // the container is the tab's own: no ctx.mount needed
          },
          onActivate: function () {
            output.textContent = ctx.$('.chars', { count: view.getText().length })
          },
        })
      })
      view.modal.on(view.modal.Event.Destroy, function () {
        return void dispose()
      })
    })
  },
})
```

## Pitfalls

### Preferences

- Declare once per plugin: `const prefs = ctx.preferences.define('myPlugin', { schema, form })`.
  The namespace has no dots; fields drop the prefix (`enabled`, not `'myPlugin.enabled'`).
- Build the schema with `ctx.Schema` (Schemastery). Every field needs `.default(…)`: a field
  without one reads as `undefined`.
- `prefs.get(key)` is synchronous; `prefs.set(key, value)` is async, validated by the schema, and
  throws on a locked key. `prefs.watch(key, cb)` instead of filtering `preferences/changed`.
- Other namespaces take the namespace as first argument: `ctx.preferences.get('quickEdit', 'minor')`,
  `ctx.preferences.setMany('quickEdit', { minor: true })`. The 0.19 form
  `setMany({ 'quickEdit.editSummary': … })` with dotted keys does not exist.
- Configuring IPE from a script, pick by who decides:
  - `ctx.preferences.setDefaults(ns, values)`: site default, the user can still change it
    (gadgets);
  - `ctx.preferences.lock(ns, values)`: forced, shown disabled in the panel (a user's own
    common.js);
  - never `set` a user's stored value from a script.
- Built-in features are switches in the `loader` namespace:
  `ctx.preferences.setDefaults('loader', { quickMove: false })`.

### i18n

- Use the same name for the plugin's preferences and i18n namespaces: form labels starting with `.`
  resolve in the i18n namespace named like the preferences.
- `ctx.i18n.define('myPlugin', { en: {…}, 'zh-hans': {…} })`; `en` is the source and final fallback.
  Read with `ctx.$('.key', params)` (relative to the namespace this plugin defined) or
  `ctx.$('ns.key')`. A bare `ctx.$('key')` throws.
- `define` returns a handle whose `$` is bound to the namespace and typed from `en`:
  `const i18n = ctx.i18n.define('myPlugin', { en, 'zh-hans': zhHans })`, then `i18n.$('title')`.
  It is also the load promise (`await` it to wait for lazy locales). Narrow the params of some keys
  with `.typed<{ progress: { count: number; total: number }; title: void }>()`; only keys of `en`
  are accepted. Prefer this to hand-written `t` wrappers. The handle reads only its own
  namespace: use `ctx.$('std.cancel')` for `std` and other plugins' keys.
- Templates: `{name}`, `{a.b}`, `{#x}…{/x}` (if truthy), `{^x}…{/x}` (if falsy), `\{` for a literal
  brace. No expressions, no positional `{{ $1 }}`. Plurals via `key_one` / `key_other` and a
  numeric `count` param.
- Text shown in a toolbox tooltip or tab label that must follow a language switch: pass a function,
  `tooltip: () => ctx.$('.button')`.

### UI

- Build DOM with `document.createElement` (or any library) and hand nodes to `ctx.mount(parent,
node, position?)`; it removes them on dispose. If you render with a framework, render into your
  own element and dispose the framework inside `ctx.effect`. IPE's own UI is Solid 2, but plugins
  do not share its runtime: do not pass your own Solid components to IPE.
- A quick-edit tab: `view.addTab({ name, label, render, onActivate })` returns a remover; call it
  inside `ctx.effect` and dispose that effect when the window closes (see the example above).
  `render(container)` runs once, the first time the tab is shown, and the DOM is kept;
  `onActivate()` runs every time it is shown: refresh there.
- Footer buttons of a window: `view.modal.addButton({ side: 'left', … })`.
- Read and write the editor with `view.getText()`, `view.setText()`, `view.insertText()`,
  `view.getSummary()`, `view.setSummary()`; editors such as CodeMirror replace the textarea, so do
  not touch `view.textarea.value` directly.
- Messages: `ctx.modal.notify('success' | 'info' | 'warning' | 'error', { title, content, closeAfter })`
  (`closeAfter` in ms). `ctx.modal.confirm(options, (ok) => …)` calls back exactly once: `false` also for Esc, ×,
  backdrop or destroy.

### Page and wiki facts

- Current page: `ctx.currentPage.wikiTitle`, `ctx.currentPage.action`,
  `ctx.currentPage.pageContext.wgPageName` (a snapshot of `mw.config` at startup).
- User and site: `ctx.wiki.userInfo`, `ctx.wiki.siteInfo`, `ctx.getUrl(title, params)`.
- API calls: `ctx.api` (wiki-saikou): `await ctx.api.get({ action: 'query', … })` returns
  `{ data }`, `formatversion=2` shaped. Use `ctx.api.postWithToken('csrf', …)` for writes.
- Reading `mw` still works in browser code, but then the plugin only runs on MediaWiki pages.

### Plugin packages

- From `@inpageedit/core`, `import type` only: a value import bundles all of core into your plugin.
  Use `ctx.Schema` rather than importing `Schema`; prefer object or function plugins over
  `extends Service`.
- `package.json` needs `"$ipe": { "entry": "dist/index.js", "styles": [...] }` and
  `"peerDependencies": { "@inpageedit/core": "^1.0.0-rc.0" }`; `vite build` checks `$ipe` against
  the output and prints the right value when it is wrong. A range like `^1.0.0` does not match
  prereleases.
- Develop with `npx vite`: paste the printed `import(…)` line into the console of any wiki page
  running IPE 1.0; saving a file reloads only this plugin, no page refresh.
- Name packages `ipe-plugin-*` with the keyword `ipe-plugin`.
- Type extensions: `declare module '@inpageedit/core' { interface InPageEdit { … } interface Events { … } }`.

## 0.19 → 1.0

Nothing in the left column exists in 1.0.

| 0.19                                                                       | 1.0                                                                                                   |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `class X extends BasePlugin { start() {} stop() {} }`                      | `class X { static inject = [...]; constructor(ctx, config) {} }` or `{ name, inject, apply(ctx) {} }` |
| `@Inject([...])`, `@RegisterPreferences(...)`                              | `inject: [...]`; `ctx.preferences.define(ns, { schema, form })`                                       |
| `addDisposeHandler`, `ctx.on('dispose', …)`, `removeButton`, `removeStyle` | nothing (automatic); own effects in `ctx.effect`                                                      |
| `ctx.withInject([...])`                                                    | `ctx.inject([...], (ctx) => {})`                                                                      |
| `__IPE_MODULES__.push((ipe) => …)` receiving the root                      | receives the module's own `ctx`                                                                       |
| `mw.hook('InPageEdit.ready')`                                              | `__IPE_MODULES__` (the hook still fires, after modules; wrap code in `ipe.plugin(…)`)                 |
| `await ctx.preferences.get('ns.key')`                                      | `prefs.get('key')` or `ctx.preferences.get('ns', 'key')` (sync)                                       |
| `ipe.preferences.set(...)` in a gadget                                     | `ctx.preferences.setDefaults(ns, values)` or `lock(ns, values)`                                       |
| `` ctx.$`English text` ``, `` ctx.$$`key` ``, `{{ $1 }}`                   | `ctx.$('.key', { name })`, `ctx.$('ns.key')`, `{name}`                                                |
| `ctx.quickEdit(opts)`, `ctx.quickEdit.showModal(opts)`                     | `ctx.quickEditUI.open(opts)` (`summary`, `minor`)                                                     |
| `ctx.quickPreview(text)`                                                   | `ctx.quickPreviewUI.previewWikitext(text)`                                                            |
| `ctx.quickDiff.comparePages(…)`                                            | `ctx.quickDiffUI.open(compare)`                                                                       |
| `ctx.quickMove.showModal()`, `ctx.quickRedirect.showModal()`               | `ctx.quickMoveUI.open()`, `ctx.quickRedirectUI.open()`                                                |
| `ctx.store`                                                                | `ctx.market`                                                                                          |
| `quick-edit/wiki-page` + `modal.get$content()`                             | `quick-edit-ui/opened` + `ctx.mount(view.slots.…, el)`                                                |
| `quick-edit/submit`                                                        | `quick-edit/before-submit` (intercept) / `quick-edit/submitted`                                       |
| `ctx.wiki.mwConfig.get('wgPageName')`                                      | `ctx.currentPage.pageContext.wgPageName`                                                              |
| `ctx.storage.createDatabase(name, ttl, version)`                           | `ctx.storage.createDatabase(name, { ttl, version, scope })`; `get` returns `undefined`                |
| `.btn-tip`, `.ipe-quickEdit`, `.icon-tabler`, `.is-primary`                | `.ipe-toolbox__tip`, `.ipe-quick-edit`, `.ipe-icon`, `.ipe-is-primary`                                |

The full mapping, events included: https://www.ipe.wiki/development/migration-1.0

## Check your work

- Load the plugin, then dispose it (`const fork = ipe.plugin(plugin); fork.dispose()` in the
  console): every button, style, node and listener it added must be gone.
- The console shows no `is not registered` warning (a service used without `inject`).
- Switch a feature you inject off in the plugin market's features tab: the plugin stops cleanly and
  comes back when switched on.

---
name: inpageedit-cheatsheet
description: The InPageEdit 1.0 API cheatsheet (@inpageedit/core, @inpageedit/engine). Use to look up the exact name, signature or options of an IPE service, event, UI slot, preference or i18n call, the feature switches, and the plugin package fields, when writing an IPE plugin or a wiki script that customizes IPE.
---

# InPageEdit 1.0 cheatsheet

The public surface a plugin or wiki script touches, one `##` per service. The authority is the
shipped `.d.ts` (`node_modules/@inpageedit/core/dist/*.d.ts`; core re-exports everything from
`@inpageedit/engine`); when this file and the `.d.ts` disagree, the `.d.ts` wins. Read the
`inpageedit` skill first: it holds the rules and pitfalls this file does not repeat.

Conventions: `ctx` is the plugin's own context. "Removed with the caller" means the effect is undone
when the plugin that made the call is disposed. Events marked **intercept** are run with
`ctx.serial`: mutate the payload in place; return anything other than `undefined`, `null` or
`false` to abort (the value is the reason).

---

## Entry points

| Where                           | How                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------- | --- | ---------------------- |
| Wiki script (common.js, gadget) | `(window.**IPE_MODULES**                                                         |     | = []).push(plugin, …)` |
| Plugin package                  | `export default plugin` from the `$ipe.entry` module                             |
| Console / legacy gadget         | `window.ipe.plugin(plugin, config?)` → `ForkScope` (`fork.dispose()` unloads it) |
| Legacy hook                     | `mw.hook('InPageEdit.ready').add((ipe) => ipe.plugin(…))`                        |

- `__IPE_MODULES__` accepts any Cordis plugin: function `(ctx, config) => {}`, object
  `{ name?, inject?, apply(ctx, config) }`, or class `{ static inject; constructor(ctx, config) }`.
- Push (or assign) before or after IPE loads: IPE replaces the array with a live queue; each module
  is installed with `ipe.plugin()` once the built-in services are ready.
- Unnamed modules are named `__IPE_MODULES__#<n>`; give objects a `name` (or use a named function)
  so locks and errors show it.
- `InPageEdit.ready` fires after the startup modules are installed, with the root instance.
  Wrap code in `ipe.plugin(…)` there, or its effects are never undone.
- One IPE per page: when two versions load, the newer replaces the older.

---

## Plugin shapes and the Cordis context

```ts
// function
const a = (ctx: InPageEdit, config?: unknown) => {}
// object
const b = { name: 'b', inject: ['toolbox'], apply(ctx: InPageEdit, config?: unknown) {} }
// class
class C {
  static inject = ['toolbox']
  constructor(ctx: InPageEdit, config?: unknown) {}
}
```

`inject` is `string[]` (all required) or `{ [name]: { required: boolean } }` (optional deps do not
block `apply`; check `ctx.get(name)` or use `ctx.inject`).

| Member                                  | Signature / note                                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `ctx.plugin(plugin, config?)`           | `ForkScope`; child plugin, disposed with the caller. Same plugin object installed twice runs once (deduplicated by identity) |
| `ctx.inject(deps, (ctx) => {})`         | `ForkScope`; runs the callback while every dep exists, undoes it when one goes                                               |
| `ctx.effect(() => undo)`                | returns `undo`; runs now, `undo` runs on dispose. For your own browser side effects                                          |
| `ctx.on(name, listener, { prepend? }?)` | `() => boolean` (unsubscribe). Removed with the caller                                                                       |
| `ctx.once(name, listener)`              | same, fires once                                                                                                             |
| `ctx.emit(name, ...args)`               | sync notify                                                                                                                  |
| `ctx.parallel(name, ...args)`           | `Promise<void>`, listeners concurrently                                                                                      |
| `ctx.bail(name, ...args)`               | sync; first non-nullish, non-`false` return value                                                                            |
| `ctx.serial(name, ...args)`             | async `bail`; how IPE runs `before-*` events                                                                                 |
| `ctx.set(name, value)`                  | provide a service; returns remover; removed with the caller                                                                  |
| `ctx.get(name)`                         | read a service without injecting it (`undefined` if absent)                                                                  |
| `ctx.logger(name)`                      | logger with `.debug/.info/.warn/.error`                                                                                      |
| `ctx.Schema`                            | Schemastery, for `preferences.define`                                                                                        |
| `ctx.version` / `ctx.previousVersion`   | running IPE version / version that last ran for this user and wiki (`undefined` on first run)                                |
| `ctx.$(key, params?)`                   | mixin of `ctx.i18n.$`                                                                                                        |
| `ctx.getUrl(title \| pageId, params?)`  | mixin of `ctx.wiki.getUrl`                                                                                                   |
| `ctx.mount(parent, node, position?)`    | mixin of `ctx.dom.mount`                                                                                                     |

Service class (prefer `ctx.set` or a plain object in plugin packages, see the primer):

```ts
import { Service, type InPageEdit } from '@inpageedit/core'
export class WordCount extends Service {
  static inject = ['i18n']
  constructor(public ctx: InPageEdit) {
    super(ctx, 'wordCount', true)
  } // true: usable at once
}
```

Type augmentation (write the module name `@inpageedit/core` in plugin code):

```ts
declare module '@inpageedit/core' {
  interface InPageEdit {
    wordCount: WordCount
  }
  interface Events {
    /** intercept: return a reason to abort */
    'word-count/before-count'(payload: { text: string }): unknown
    'word-count/counted'(payload: { count: number }): void
  }
}
```

Event names: `<plugin-id>/<event>`. Return type `unknown` marks an interceptable event, `void` a
notification.

Exported helpers: `lazy(() => import('./x'))` (plugin that imports its default export when
installed; reuse the result), `renderTemplate(source, data)`, `Schema`, `Service`, `Context`.

---

## Services: built-in vs feature

Built-in: present for the instance's lifetime, no `inject` needed.

| Service                             | Layer  | Purpose                            |
| ----------------------------------- | ------ | ---------------------------------- |
| `api`, `apiService`                 | engine | MediaWiki API client (wiki-saikou) |
| `storage`                           | engine | async key-value store              |
| `wiki`, `getUrl`                    | engine | site info, current user, URLs      |
| `wikiPage`, `wikiTitle`, `wikiFile` | engine | page, title, file models           |
| `preferences`                       | engine | preferences                        |
| `i18n`, `$`                         | engine | messages                           |
| `loader`                            | engine | feature and market-plugin switches |
| `dom`, `mount`                      | core   | mount DOM, removed with the caller |
| `resourceLoader`                    | core   | stylesheets, scripts               |
| `modal`                             | core   | windows, toasts                    |
| `theme`                             | core   | light / dark                       |
| `currentPage`                       | core   | the page in the browser            |

Feature services: provided by a feature that can be switched off. Must be in `inject` (or
`ctx.inject([...], cb)` for optional use).

| Service                             | Layer         | Feature switch                                                                |
| ----------------------------------- | ------------- | ----------------------------------------------------------------------------- |
| `quickEdit` / `quickEditUI`         | engine / core | `quickEdit`                                                                   |
| `quickPreview` / `quickPreviewUI`   | engine / core | `quickPreview`                                                                |
| `quickDiff` / `quickDiffUI`         | engine / core | `quickDiff`                                                                   |
| `quickMove` / `quickMoveUI`         | engine / core | `quickMove`                                                                   |
| `quickRedirect` / `quickRedirectUI` | engine / core | `quickRedirect`                                                               |
| `quickUsage` / `quickUsageUI`       | engine / core | `quickUsage`                                                                  |
| `quickUpload` / `quickUploadUI`     | engine / core | `quickUpload`                                                                 |
| `toolbox`                           | core          | `toolbox` (always on)                                                         |
| `preferencesUI`                     | core          | `preferencesUI` (always on)                                                   |
| `inArticleLinks`                    | core          | `inArticleLinks`                                                              |
| `prefSync`                          | core          | `prefSync`                                                                    |
| `analytics`                         | core          | `analytics`                                                                   |
| `market`                            | core          | (market runtime; `inject: ['market']` downloads it, optional inject does not) |

`xxxUI` services inject their logic service `xxx`; inject only the one you call.

---

## ctx.api / ctx.apiService (built-in)

`ctx.api` is a wiki-saikou client bound to the wiki's `api.php`. In the browser it throws on API
errors (`MediaWikiApiError`, MediaWiki code in `error.code`).

| Method                                   | Note                                                      |
| ---------------------------------------- | --------------------------------------------------------- |
| `get<T>(params, options?)`               | `Promise<{ data }>`; `data` is the JSON (formatversion 2) |
| `post<T>(body, options?)`                | body: params object, `URLSearchParams` or `FormData`      |
| `postWithToken<T>(type, body, options?)` | `type`: `'csrf'`, `'watch'`, …                            |
| `postWithEditToken<T>(body)`             | `postWithToken('csrf', body)`                             |
| `getToken(type = 'csrf', noCache?)`      |                                                           |

`ctx.apiService`: `client` (= `ctx.api`), `endpoint`, `wikiKey` (stable host+path id),
`getClient(endpoint)` (client for another wiki, cached per endpoint), `getClientByFileRepo(repo)`.

---

## ctx.wiki (built-in)

Site:
`siteInfo`, `general` (`sitename`, `lang`, `server`, …), `namespaces`, `namespaceAliases`,
`namespaceMap` (`{ id, canonical, aliases }[]`), `specialPageAliases`, `magicWords`,
`allowedFileExtensions: string[]`, `fileRepos: WikiFileRepo[]`.

User:

| Member                                      | Note                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------- |
| `userInfo`                                  | `{ id, name, groups, rights, options, … }`; `id === 0` when anonymous |
| `userOptions`, `userGroups`, `userRights`   | fields of `userInfo`                                                  |
| `bootstrap`                                 | `{ user?: { id, name }, userLanguage?, pageOrigin? }`                 |
| `hasRight(right)`, `hasAnyRight(...rights)` | `boolean`                                                             |
| `inGroup(name)`, `inAnyGroup(...names)`     | `boolean`                                                             |
| `isUserBlocked`, `getBlockInfo()`           | `boolean`; block info or `null`                                       |

URLs: `baseUrl`, `articlePath`, `scriptPath`, `articleBaseUrl`, `scriptBaseUrl`,
`getScriptUrl(name = 'index')` (`getScriptUrl('api')`), `mainPageName`, `mainPageUrl`,
`landingPageUrl`, `getMainpageUrl(params?)`, `getUrl(title | pageId, params?)` (also `ctx.getUrl`;
a page id gives `index.php?curid=…`, `''` gives `index.php`).

`invalidateCache(): Promise<void>`: drop cached site and user info (refetched next start).

| Event               | Args                    |                                                                                |
| ------------------- | ----------------------- | ------------------------------------------------------------------------------ |
| `wiki/user-changed` | `{ previous, current }` | background refresh found another logged-in user                                |
| `clear-cache`       | —                       | ask listeners to drop caches; trigger with `await ctx.parallel('clear-cache')` |

---

## ctx.wikiPage (built-in)

| Method                                                                         | Returns                                                                                                  |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `newFromTitle(title: string \| IWikiTitle, converttitles = false, rvsection?)` | `Promise<IWikiPage>`                                                                                     |
| `newFromPageId(pageid, rvsection?)`                                            | `Promise<IWikiPage>`                                                                                     |
| `newFromRevision(revid, rvsection?)`                                           | `Promise<IWikiPage>`; `revisions[0]` is that revision                                                    |
| `newBlankPage(init?: Partial<PageInfo>)`                                       | `IWikiPage`, no request                                                                                  |
| `WikiPage`                                                                     | class: `newFromApi(params)`, `newBatchFromApi({ titles?, pageids?, revids?, … })`, `newBlankPage(init?)` |

`newFrom*` fetch info, rights and the latest revision with content; not templates or images
(`ctx.quickUsage.templates(target)` / `images(target)` list them). A missing page resolves with
`pageInfo.missing === true`.

`IWikiPage`:

| Member                                                   | Note                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pageInfo`, `fetchedAt?`                                 | raw query result; server time of the fetch                                                                                                                                                                                                                                       |
| `pageid`, `title`, `ns`, `contentmodel`, `lastrevid`     | from `pageInfo`                                                                                                                                                                                                                                                                  |
| `fullurl`, `canonicalurl`, `editurl`                     |                                                                                                                                                                                                                                                                                  |
| `revisions`                                              | `{ revid, user, timestamp, comment, content, … }[]`                                                                                                                                                                                                                              |
| `templates`, `images`                                    | `{ ns, title }[]`; empty unless fetched with `prop=templates` / `prop=images`                                                                                                                                                                                                    |
| `userCan('edit' \| 'move' \| 'delete')`, `userCanEdit()` | `boolean`                                                                                                                                                                                                                                                                        |
| `edit(payload)`                                          | `action=edit` params (`text`, `appendtext`, `prependtext`, `summary`, `section`, `minor`, `watchlist`, `createonly`…); sends `starttimestamp`/`basetimestamp`. Result in `data.edit`; throws `MediaWikiApiError` (`editconflict`…, or `editfailure` when `result !== 'Success'`) |
| `parse(params?)`                                         | `data.parse` (`text`, `sections`, `displaytitle`…)                                                                                                                                                                                                                               |
| `preview(text, params?)`                                 | parse `text` as this page                                                                                                                                                                                                                                                        |
| `moveTo(title, reason?, params?)`                        | moves talk and subpages unless `movetalk`/`movesubpages: false`                                                                                                                                                                                                                  |
| `delete(reason?, params?)`                               | `params.deletetalk`                                                                                                                                                                                                                                                              |

---

## ctx.wikiTitle (built-in)

| Method                                               | Returns                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `newTitle(title: string \| IWikiTitle, namespace?)`  | `IWikiTitle` (throws on empty main text)                                                                      |
| `newMainPageTitle()`                                 | `IWikiTitle`                                                                                                  |
| `newTitleFromUrl(url)`                               | `Promise<IWikiTitle \| null>`                                                                                 |
| `newTitleFromPageId(id)`, `newTitleFromRevision(id)` | `Promise<IWikiTitle \| null>` (API, cached)                                                                   |
| `Title`                                              | class; `new ctx.wikiTitle.Title(title, ns?)`                                                                  |
| `parseWikiLink(link: string \| URL)`                 | `WikiLinkMetadata \| null`                                                                                    |
| `isWikiLink(url)`                                    | `boolean`                                                                                                     |
| `validateHrefAttr(href)`                             | `false` for `#…`, `javascript:`, `vbscript:`, `file:`                                                         |
| `resolveSpecialPageTarget(title)`                    | `{ title, action?, section? } \| null` for `Special:MyPage`, `MyTalk`, `Edit/…`, `TalkPage/…`, `NewSection/…` |

`WikiLinkMetadata`: `{ title?, pageId?, revId?, url, params, hash, action }`; only one of
`title`/`pageId`/`revId` is set (`oldid` > `curid` > title).

`IWikiTitle`: `getMainText()`, `getMainDBKey()`, `getPrefixedText()` (= `toString()`,
`toText()`), `getPrefixedDBKey()`, `getNamespaceId()`, `getNamespaceText()`,
`getNamespaceDBKey()`, `getSubjectPage()`, `getTalkPage()` (`null` if none), `getURL(params?)`
→ `URL`, `equals(other)`, `isSpecial(name)` (localized aliases), `setTitle()`, `setMainText()`,
`setNamespaceText()`, `setNamespaceId()` (return this), `newTitle(title, ns?)`.

---

## ctx.wikiFile (built-in)

| Member                                                              | Note                                                                                                                                                                              |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fileRepos`, `localFileRepo`, `defaultFileRepo`, `writableFileRepo` | `WikiFileRepo` `{ name, displayname, local, canUpload, rootUrl, url, thumbUrl, scriptDirUrl, initialCapital }`                                                                    |
| `getFileName(title)`                                                | name without namespace; throws outside File/Media                                                                                                                                 |
| `getHashPath(title, hashLevel = 2)`                                 | `a/ab/Example.png`                                                                                                                                                                |
| `getFileUrl(title, repo?)`                                          | original file URL                                                                                                                                                                 |
| `upload(params: Partial<UploadFileParams>, repo?)`                  | `action=upload` to `writableFileRepo`'s wiki; needs one of `file`, `url`, `chunk`, `filekey`. `data.upload.result`: `'Success' \| 'Warning' \| 'Failure' \| 'Continue' \| 'Poll'` |

---

## ctx.storage (built-in)

`createDatabase<T>(name, { ttl?, version?, scope?: 'wiki' | 'global' }?) → Database<T>`.
Same name shares data. `scope: 'wiki'` (default) isolates per wiki.

`Database<T>` (all async, values must be structured-cloneable): `get(key, ttl?)` →
`T | undefined`, `getEntry(key)` → `{ value, time, version? }` (ignores ttl), `has(key)`,
`set(key, value)` (`null`/`undefined` deletes), `delete(key)`, `entries()` (async iterable of
`[key, value]`), `clear()`.

---

## ctx.preferences (built-in)

### define

```ts
const prefs = ctx.preferences.define('myPlugin', {
  schema: ctx.Schema.object({
    enabled: ctx.Schema.boolean().default(true),
    mode: ctx.Schema.union(['chars', 'words']).default('chars'),
  }),
  form: {
    // optional; without it the values are hidden (API only)
    category: 'editor', // tab; see preferencesUI categories
    title: '.prefs.title', // i18n key (relative to the same-named i18n namespace) or text
    description: '…',
    index: 10, // order inside the tab
    fields: [
      { key: 'enabled', type: 'boolean', label: '.prefs.enabled' },
      {
        key: 'mode',
        type: 'select',
        label: '.prefs.mode',
        optionLabels: { chars: '.prefs.chars', words: '.prefs.words' },
        when: { enabled: true },
      },
    ],
  },
})
```

Throws on an empty or dotted namespace, or a non-object schema. Removed with the caller.

`PreferencesHandle` (typed from the schema): `namespace`, `schema`, `get(key)` (sync),
`getAll()`, `set(key, value)` (async; `undefined` resets), `watch(key, cb)` → unsubscribe
(removed with the plugin that called `define`).

### Form field

| Property               | Note                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `key`                  | schema field                                                                                                  |
| `type`                 | `text`, `textarea`, `number`, `boolean`, `select`, `multiselect`, `list`, `keyshortcut`, `secret`, `template` |
| `label`                | required; i18n key or text                                                                                    |
| `help`                 | string, or `{ [String(value)]: text }` per value                                                              |
| `placeholder`          |                                                                                                               |
| `when`                 | `{ otherKey: value }`: shown only while those fields hold those values                                        |
| `disabledWhen`         | `{ otherKey: value }`: shown disabled while they do                                                           |
| `optionLabels`         | `select`/`multiselect`: `{ value: label }`                                                                    |
| `options`              | `select` without an enum schema: `() => ({ value: label })`                                                   |
| `suggestions`          | `text`: `{ value: label }` offered, any input accepted                                                        |
| `variables`, `preview` | `template`: allowed variable paths; sample data for the live preview                                          |

### Read, write, layers

| Method                                  | Note                                                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `get(ns, key)`                          | effective value: lock > user > site default > schema default                                                                     |
| `getAll(ns)`                            | `{}` for an undefined namespace                                                                                                  |
| `getEffectiveDefault(ns, key)`          | site default, else schema default                                                                                                |
| `set(ns, key, value)`                   | async; throws on a lock (`Error`) or schema mismatch (`TypeError`); equal to the default or `undefined` deletes the stored value |
| `setMany(ns, values)`                   | `set` each                                                                                                                       |
| `watch(ns, key, cb)`                    | → unsubscribe; removed with the caller                                                                                           |
| `setDefaults(ns, values)`               | site defaults, user can change; later call wins; → remover; removed with the caller                                              |
| `lock(ns, values)`                      | forced, shown disabled with the source; → remover; removed with the caller                                                       |
| `getLock(ns, key)`                      | `{ value, source } \| undefined`                                                                                                 |
| `getDefinition(ns)`, `getDefinitions()` | `{ namespace, schema, form?, owner }`                                                                                            |
| `exportStored()`                        | user values as `{ 'ns.key': value }`                                                                                             |
| `importStored(record)`                  | `Promise<{ skipped: string[] }>`                                                                                                 |

Values for a namespace not yet defined are stored unvalidated. Invalid defaults and locks are
ignored.

| Event                             | Args                        |                                    |
| --------------------------------- | --------------------------- | ---------------------------------- |
| `preferences/changed`             | `{ namespace, key, value }` | effective value may have changed   |
| `preferences/definitions-changed` | —                           | a namespace was defined or removed |

### Built-in namespaces (for `setDefaults` / `lock`)

| Namespace        | Keys (default)                                                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loader`         | feature switches, see "Feature switches"                                                                                                                                                                                                                |
| `quickEdit`      | `summary` (`'{section.autocomment} [IPE-NEXT] Quick edit'`), `summaryOldRevision`, `minor` (`false`), `watchlist` (`'preferences' \| 'watch' \| 'unwatch' \| 'nochange'`)                                                                               |
| `quickEditUI`    | `floatingWindow` (`true`), `outSideClose` (`true`), `editFont` (`'preferences'`, `'monospace'`, `'sans-serif'`, `'serif'` or a CSS font family), `keyshortcutSave` (`'mod-s'`), `keyshortcutSaveMinor` (`''`)                                           |
| `quickPreviewUI` | `keyshortcut` (`'mod-i'`), `linkBehavior` (`'block' \| 'new-tab'`)                                                                                                                                                                                      |
| `quickDiffUI`    | `keyshortcut` (`'mod-d'`), `layout` (`'preferences'`, `'table'`, or `'inline'`)                                                                                                                                                                         |
| `quickMove`      | `reason`, `movetalk`, `movesubpages`                                                                                                                                                                                                                    |
| `quickRedirect`  | `reason`                                                                                                                                                                                                                                                |
| `quickUpload`    | `summary`, `defaultDescription` (`''`, text new files' descriptions start with), `allowUrlUploads` (`false`), `licenseHeader` (`''`: MediaWiki:License-header; site setting), `defaultLicense` (`''`: a template from MediaWiki:Licenses; site setting) |
| `toolbox`        | `alwaysShow` (`false`)                                                                                                                                                                                                                                  |
| `theme`          | `theme` (`'auto' \| 'light' \| 'dark' \| 'site'`)                                                                                                                                                                                                       |
| `i18n`           | `language` (`'@user' \| '@site' \|` a code)                                                                                                                                                                                                             |
| `inArticleLinks` | `enable`, `quickEdit`, `quickDiff`, `redlinks` (all `true`)                                                                                                                                                                                             |
| `analytics`      | `enabled` (`false`; opt-in only)                                                                                                                                                                                                                        |
| `market`         | `registries`, `registryMirror`, `npmRegistry`, `npmCdn`                                                                                                                                                                                                 |
| `marketPlugins`  | `'<registryUrl>#<id>'` (`'npm:#<name>'` for npm): `{}` or `{ range }` installed, `false` uninstalled; `setDefaults` preinstalls, `lock` pins                                                                                                            |

Summary templates (`quickEdit.summary*`) use the template syntax below with variables `page`
(`title`, `isNew`), `section` (`number`, `heading`, `autocomment`), `revision` (`id`, `isOld`,
`permalink`), `user.name`, `site.name`. For an explicit lead edit (`section: 0`),
`section.autocomment` is `/* */`.

---

## ctx.i18n (built-in)

| Call                                                 | Note                                                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `define(ns, { en, 'zh-hans', … })`                   | handle (next rows). Each locale: messages object, or `() => Promise<messages \| { default }>`. Nested objects become dotted keys. Throws for empty/dotted `ns` or `std`. Removed with the caller |
| `handle.$(key, params?)`                             | `ctx.$('ns.key')` bound to `ns`; `key` typed from `en` (nested → dotted, plural suffixes merged). Usable at once                                                                                 |
| `handle`, `handle.namespace`                         | the handle is a `Promise<void>` resolving when the current locale chain is loaded; `ns`                                                                                                          |
| `define('$<lang>', { 'ns.key': '…' })`               | override layer for a locale, highest priority, any namespace                                                                                                                                     |
| `$(key, params?)` / `ctx.$`                          | `.key` relative to the namespace the caller defined; `ns.key` absolute; a bare `key` throws. Missing → returns the full key, warns once                                                          |
| `translate(key, params?, { namespace?, fallback? })` | `$` with options                                                                                                                                                                                 |
| `text(keyOrText, params?, ns?)`                      | message if it exists, else the input; never throws                                                                                                                                               |
| `has(key, ns?)`                                      | `boolean`                                                                                                                                                                                        |
| `resolveKey(key, ns?)`                               | `.x` → `ns.x`                                                                                                                                                                                    |
| `language`, `localeChain`                            | e.g. `'zh-tw'`, `['zh-tw', 'zh-hant', 'zh-hans', 'en']`                                                                                                                                          |
| `setLanguage(lang)`                                  | `Promise<void>`; does not change the user's preference                                                                                                                                           |

Template syntax (messages and user templates; never runs code; result trimmed):

| Syntax            | Meaning                        |
| ----------------- | ------------------------------ |
| `{name}`, `{a.b}` | value; undefined renders empty |
| `{#x}…{/x}`       | block if `x` truthy            |
| `{^x}…{/x}`       | block if `x` falsy             |
| `\{`              | literal `{`                    |

Always available: `{user.name}`, `{site.name}`. Plurals: a numeric `count` param selects
`key_one`, `key_other`, … (`Intl.PluralRules`) before `key`.

`std` is IPE's reserved namespace of common words: `ok`, `yes`, `no`, `submit`, `save`, `enable`,
`disable`, `cancel`, `close`, `confirm`, `retry`, `refresh`, `loading`, `add`, `remove`, `install`,
`summary`, `reason`, `success`, `warning`, `failed`, `error`, `info`, … (`ctx.$('std.cancel')`).
`en` is the source and final fallback; `zh-hant` falls back to `zh-hans`.

| Event          | Args           |                                                              |
| -------------- | -------------- | ------------------------------------------------------------ |
| `i18n/changed` | `{ language }` | language, overrides or lazy messages changed; re-render text |

---

## ctx.loader (built-in)

Switches stored as preferences: namespace `loader`, key = entry id, value boolean, missing = on.
Precedence: `required` > lock > user > site default > on.

| Member                         | Note                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `add(entry: LoaderEntry)`      | installs when on; removed with the caller (disposes what it installed); throws on a duplicate id |
| `list(group?)`, `get(id)`      | entries; `get(id)?.plugin` is the feature's plugin object                                        |
| `state(id)`                    | `{ status: 'disabled' \| 'loading' \| 'active' \| 'error', error? }`                             |
| `isEnabled(id)`, `getLock(id)` |                                                                                                  |
| `setEnabled(id, enabled)`      | saves the user's choice; throws for `required` or locked                                         |
| `reset(id)`                    | clears the user's choice                                                                         |
| `loadedBy(id)`                 | names of plugin packs that also installed it                                                     |

```ts
interface LoaderEntry {
  id: string
  plugin?: IPEPlugin // or
  load?: () => Promise<IPEPlugin>
  title?: string
  description?: string // i18n key or text
  required?: boolean
  group?: string // 'builtin' for official features
}
```

Market plugin ids: `market:<registryUrl>#<id>`. Event `loader/changed` (no args).

---

## ctx.dom / ctx.mount (built-in, core)

`ctx.mount(parent: Element, content: Node | (() => JSX.Element), position = 'append') → () => void`

- `position`: `'append' | 'prepend' | 'before' | 'after'` (relative to `parent`).
- A `DocumentFragment`'s children are tracked one by one.
- Removed with the caller; the returned function removes it earlier.
- The function form renders IPE's own Solid; plugin packages pass DOM nodes.

---

## ctx.resourceLoader (built-in, core)

| Method                    | Note                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `loadStyle(href, attrs?)` | `Promise<HTMLLinkElement>`; inserted before site CSS (site CSS wins); once per URL; removed when the last plugin that loaded it is disposed |
| `loadScript(src, attrs?)` | `Promise<HTMLScriptElement>`; once per URL; never unloaded                                                                                  |

`attrs`: `Record<string, string | boolean | null | undefined>` (`true` = empty attribute).

---

## ctx.modal (built-in, core)

Windows and toasts created through it are destroyed when the caller is disposed.

| Method                                        | Note                                                                                                                                                                                                                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `show(options)`                               | create and show → `CustomIPEModal`                                                                                                                                                                                                                                           |
| `createObject(options)`                       | create only; then `.init().show()`                                                                                                                                                                                                                                           |
| `dialog(options, (event, modal) => {})`       | one OK button (`Enter`); `event.preventDefault()` keeps it open                                                                                                                                                                                                              |
| `confirm(options, (ok, modal, event?) => {})` | callback exactly once: `true` for OK, `false` for Cancel/Esc/×/backdrop/destroy. Extra options `okBtn`, `cancelBtn`: `{ label?, className? }`. Keys `y` / `n`                                                                                                                |
| `notify(type, options, callback?)`            | toast. `type`: `'default' \| 'info' \| 'success' \| 'warning' \| 'error' \| 'confirm'`. Extra options `icon`, `position` (`'top right' \| 'top left' \| 'bottom right' \| 'bottom left'`), `overrideOther`, `okBtn`, `cancelBtn`. `confirm` toasts call back with the choice |
| `close(modalId?)`                             | by id (modal or toast), else the topmost                                                                                                                                                                                                                                     |
| `closeAll(group?, except?)`                   |                                                                                                                                                                                                                                                                              |
| `IPEModal`, `IPEModalEvent`                   | class `CustomIPEModal`, event enum                                                                                                                                                                                                                                           |

Options (`Partial<IPEModalOptions>`):

| Option                                                   | Note                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `title`, `content`                                       | string or Node                                                                                         |
| `buttons`                                                | button options below                                                                                   |
| `className`                                              | on the window                                                                                          |
| `sizeClass`                                              | `'dialog' \| 'small' \| 'smallToMedium' \| 'medium' \| 'mediumToLarge' \| 'large' \| 'full' \| 'auto'` |
| `center`, `fitScreen`, `fixedHeight`, `narrowFullscreen` | layout                                                                                                 |
| `iconButtons`, `closeIcon`, `closeLabel`                 | header; the close button defaults to localized `std.close`                                             |
| `backdrop`                                               | `true` (default) or `false` (floating window)                                                          |
| `draggable`                                              | only with `backdrop: false`                                                                            |
| `outSideClose`                                           | close on backdrop click                                                                                |
| `bodyScroll`                                             | allow page scroll (default locked)                                                                     |
| `closeAfter`                                             | ms, or `{ time, resetOnHover? }`                                                                       |
| `modalAnimation`, `backdropAnimation`, `animationSpeed`  |                                                                                                        |
| `beforeShow(modal)`, `beforeClose(modal)`                | return `false` to cancel                                                                               |
| `onShow(modal)`, `onClose(modal)`                        |                                                                                                        |
| `onClickClose`                                           | `false` or a function returning `false` keeps it open when × is clicked                                |

Button (`Partial<IPEModalButtonOptions>`): `label`, `id`, `className` (`ipe-is-primary`,
`ipe-is-danger`, `ipe-is-ghost`, `ipe-is-text`, `ipe-is-small`), `method(event, modal)`
(`this` = element), `side: 'left' | 'right'`, `keyPress`, `type: 'button' | 'link'`, `href`,
`closeAfter`, `enableAfter`.

Instance (`CustomIPEModal`; methods return `this` unless noted):

| Member                                                                                          | Note                                                                  |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `setTitle(title)`, `setContent(content, 'replace' \| 'append' \| 'prepend')`                    |                                                                       |
| `addButton(options, index?)`, `removeButton(index \| id \| element \| '*')`, `setButtons(list)` |                                                                       |
| `setLoadingState(bool)`                                                                         | progress cover, controls disabled; `close()` is refused while loading |
| `close()`, `destroy()`                                                                          | animated close then destroy / immediate                               |
| `flash()`, `bringToFront()`                                                                     |                                                                       |
| `on(event, listener)`, `once(event, listener)`                                                  | → unsubscribe function                                                |
| `off(event, listener?)`                                                                         |                                                                       |
| `modalId`, `isDestroyed`, `Event`                                                               | `Event` = `IPEModalEvent`                                             |
| `get$window()`, `get$content()`, …                                                              | raw elements; inside IPE's own windows use slots instead              |

`IPEModalEvent`: `Init`, `BeforeShow`, `Show`, `BeforeClose`, `Close`, `Destroy`, `ToastShow`,
`ToastClose`. Listen with `modal.on(modal.Event.Destroy, () => …)`.

---

## ctx.theme (built-in, core)

`theme.theme` preference: `auto` (system), `light`, `dark`, `site` (skin adapter). Result on
`<body data-ipe-theme="light|dark">`.

| Member                              | Note                                           |
| ----------------------------------- | ---------------------------------------------- |
| `currentTheme`                      | `'light' \| 'dark'`                            |
| `applyTheme()`                      | recompute                                      |
| `registerSiteThemeAdapter(adapter)` | → remover; later wins; removed with the caller |

```ts
interface SiteThemeAdapter {
  name: string
  match(): boolean
  getCurrentTheme(): 'light' | 'dark'
  startObserving(onChange: () => void): void
  stopObserving(): void
}
```

`createClassBasedAdapter({ name, skinClasses, darkClasses, systemClasses?, target? })` builds one
for skins that mark dark mode with a class. Built in: MoeSkin, Fandom, Vector 2022, Citizen.

Event `theme/changed` `{ theme }`.

---

## ctx.currentPage (built-in, core)

| Member                     | Note                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `wikiTitle`                | `IWikiTitle \| null`                                                                                                           |
| `url`, `params`            | `URL`, `URLSearchParams`                                                                                                       |
| `action`                   | `action=` of the URL, default `'view'`                                                                                         |
| `oldRevisionId`            | `number \| undefined` when viewing an old revision                                                                             |
| `isMainPage`, `isEditable` | `boolean` (`isEditable`: has a title, namespace ≥ 0)                                                                           |
| `pageContext`              | `mw.config` snapshot at startup (`wgPageName`, `wgAction`, `wgRevisionId`, `wgUserName`, …); not updated by in-page navigation |
| `resolveEditRevision()`    | `Promise<number \| undefined>`: the revision to edit (right side of a diff)                                                    |

Event `current-page/changed` (no args): the URL switched to another page without a reload.

---

## ctx.toolbox (feature: toolbox)

| Member                            | Note                                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `addButton(button)`               | → remover; same `id` replaces; removed with the caller                                       |
| `toggle(force?)`                  | pin open/closed (saved to `toolbox.alwaysShow`)                                              |
| `isOpened`                        | pinned or hovered                                                                            |
| `container`                       | root element `#ipe-edit-toolbox`                                                             |
| `buttons()`                       | `{ id, group, index?, tooltip }[]` in display order, arrangements applied                    |
| `arrange(id, { group?, index? })` | override any button's place, also one added later; removed with the caller, latest call wins |

`arrange()` returns an undo function. For one id the latest call wins and replaces the earlier
placement wholesale (fields are not merged); to change or undo a placement, keep the returned
function and call it. A very small negative `index` (e.g. `-1e6`) puts a button before all others
in its group.

```ts
interface ToolboxButton {
  id: string
  group?: 'auto' | 'group1' | 'group2' // group1 vertical, group2 horizontal; auto balances
  icon: Node | string | (() => JSX.Element)
  tooltip?: string | (() => string) // function: re-read on language change
  disabled?: boolean | (() => boolean)
  onClick?: (event: MouseEvent) => void
  index?: number // ascending; unset sorts before an explicit 0
}
```

Built-in button ids: `quick-edit`, `quick-move`, `quick-redirect`, `quick-upload`,
`preferences`.

| Event                    | Args            |
| ------------------------ | --------------- |
| `toolbox/toggle`         | `{ opened }`    |
| `toolbox/button-clicked` | `{ id, event }` |

---

## ctx.quickEdit (feature: quick-edit, logic)

| Method                                                 | Note                                                                                                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load(options)`                                        | `Promise<QuickEditSession>`. `options`: `{ title?, pageId?, revision?, section?: number \| 'new', summary?, minor? }`                                                                                                                                   |
| `submit(session, { text, summary, minor, watchlist })` | saves once per session. On conflict refreshes `session` in place and throws `QuickEditConflictError`; submitting again saves over the latest unless `requiresReopen` is set (numbered non-lead section conflict; keep the draft and reopen the section) |
| `refresh(session)`                                     | reload latest revision into the session                                                                                                                                                                                                                 |
| `renderSummary(session)`                               | default summary from preferences                                                                                                                                                                                                                        |
| `resolveTarget(target)`                                | resolves `Special:Edit/…` etc.                                                                                                                                                                                                                          |
| `prefs`                                                | handle of `quickEdit`                                                                                                                                                                                                                                   |

Throws `QuickEditAbortError` (`.reason`) when a listener aborts.

```ts
interface QuickEditSession {
  readonly id: number
  target: { title?; pageId?; revision?; section?: number | 'new' }
  wikiPage: IWikiPage
  originalText: string
  page: { title: string; isNew: boolean }
  section?: { number: number; heading?: string; autocomment: string }
  revision?: { id: number; isOld: boolean; permalink: string }
  defaults: { summary: string; minor: boolean; watchlist: WatchlistAction }
}
interface QuickEditSubmission {
  text: string
  summary: string
  minor: boolean
  watchlist: WatchlistAction
}
```

| Event                      | Args                          |                                                          |
| -------------------------- | ----------------------------- | -------------------------------------------------------- |
| `quick-edit/before-load`   | `{ target }`                  | **intercept**                                            |
| `quick-edit/loaded`        | `session`                     |                                                          |
| `quick-edit/before-submit` | `session, submission`         | **intercept**; a returned string is shown as the warning |
| `quick-edit/submitted`     | `session, submission, result` |                                                          |
| `quick-edit/conflict`      | `session, submission, error`  | `session` already latest                                 |

## ctx.quickEditUI (feature: quick-edit)

| Method                                  | Note                                                                                                                                                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open(options?)`                        | `Promise<QuickEditView \| undefined>` (`undefined` if loading failed or the user closed it first). Options of `load()` plus `reloadAfterSave?`. No target: current page. Same page/section/revision already open: focuses and returns that view |
| `createLink(target, { label?, icon? })` | `<a>` that opens quick edit                                                                                                                                                                                                                     |
| `editFont()`                            | `{ class, fontFamily? }`                                                                                                                                                                                                                        |
| `prefs`                                 | handle of `quickEditUI`                                                                                                                                                                                                                         |

`QuickEditView`:

| Member                                           | Note                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| `session`, `modal`                               |                                                                       |
| `slots`                                          | see below                                                             |
| `getText()`, `setText(text)`, `insertText(text)` | `insertText` replaces the selection, caret after; editors override it |
| `getSummary()`, `setSummary(text)`               | (new section: the heading)                                            |
| `addTab(tab)`                                    | → remover; call inside `ctx.effect`                                   |
| `activateTab(name)`, `activeTab()`               |                                                                       |
| `textarea`                                       | may be hidden by an editor; use `getText`/`setText`                   |
| `root`                                           | the form; not a stable structure                                      |

Slots (`ctx.mount(view.slots.x, el)`):

| Slot          | Position                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `notices`     | above the editor                                                                                  |
| `tabActions`  | right end of the tab bar; icon buttons with class `ipe-quick-edit__tab-action`; shows the tab bar |
| `toolbar`     | directly above the textarea                                                                       |
| `afterEditor` | below the textarea                                                                                |
| `options`     | next to the save options                                                                          |
| `footer`      | end of the form                                                                                   |

Footer buttons: `view.modal.addButton({ side: 'left', label, method })`.

```ts
interface QuickEditTab {
  name: string // unique in the window; 'edit' is built in
  label: string | (() => string)
  index?: number // edit 0, preview 10, diff 20, templates 30, images 40; default 50
  render(container: HTMLElement): void | (() => void) // first show only; DOM kept
  onActivate?(): void // every show, first included
}
```

| Event                    | Args                 |
| ------------------------ | -------------------- |
| `quick-edit-ui/loading`  | `{ options, modal }` |
| `quick-edit-ui/opened`   | `view`               |
| `quick-edit-ui/conflict` | `view, { text }`     |
| `quick-edit-ui/closed`   | `view`               |

---

## ctx.quickPreview / ctx.quickPreviewUI (feature: quick-preview)

Logic: `parseWikitext(text, { title?, params? }) → Promise<PageParseData>` (`title` default
`'API'`, `params` extra `action=parse` params).

UI:

| Method                                                              | Note                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `previewWikitext(text, { title?, params?, modal?, modalOptions? })` | → `CustomIPEModal` at once, filled when parsed; `modal` reuses a window                          |
| `previewFile(fileOrUrl, alt?)`                                      | `Promise<CustomIPEModal \| undefined>`                                                           |
| `getPreviewElement(fileOrUrl, alt?)`                                | `Promise<HTMLElement \| null>`                                                                   |
| `getPreviewType(fileOrUrl)`                                         | `Promise<'image' \| 'video' \| 'audio' \| 'pdf' \| 'html' \| 'markdown' \| 'text' \| 'unknown'>` |
| `prefs`                                                             | handle of `quickPreviewUI`                                                                       |

| Event                     | Args                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------- |
| `quick-preview/parsed`    | `{ title, wikiTitle, text, parse }`                                                   |
| `quick-preview-ui/show`   | `{ modal, text, title? }` (from the quick-edit tab, `modal` is the quick-edit window) |
| `quick-preview-ui/loaded` | `{ modal, text, title?, parse, output }` (`output` = `.mw-parser-output`)             |

The rendered preview fires MediaWiki's `wikipage.content` hook.

---

## ctx.quickDiff / ctx.quickDiffUI (feature: quick-diff)

Logic (all → `Promise<CompareResult>`):

| Method                                                               | Note                                                                                                               |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `compare(options: Partial<CompareOptions>)`                          | `action=compare`; `fromtitle/fromid/fromrev/fromtext`, `totitle/toid/torev/totext/torelative`, `difftype`, `prop`… |
| `compareRevisions(fromrev, to: number \| 'prev' \| 'next' \| 'cur')` |                                                                                                                    |
| `compareText(fromtext, totext, title)`                               |                                                                                                                    |
| `compareWithCurrent(title, text)`                                    |                                                                                                                    |

`CompareResult`: `from*`/`to*` ids, titles, users, sizes, timestamps, comments; `prev?`, `next?`;
`body` (diff table rows, empty when equal). `fromuserhidden` / `fromcommenthidden` (and `to*`):
hidden by revision deletion; the value is still given to users allowed to see it.

UI: `open(compare, { modal?, modalOptions? }) → CustomIPEModal` (at once, filled later);
`createLink(compare, { label?, icon? })`; `prefs` (`quickDiffUI`).
Layout defaults to `'preferences'` (MediaWiki's `diff-type`, or side by side if absent).
Example: `ctx.quickDiffUI.open({ fromrev: 123, torelative: 'prev' })`.

| Event                         | Args                          |                                                                            |
| ----------------------------- | ----------------------------- | -------------------------------------------------------------------------- |
| `quick-diff/before-compare`   | `{ options }`                 | **intercept**                                                              |
| `quick-diff/compared`         | `{ options, compare }`        |                                                                            |
| `quick-diff-ui/before-render` | `{ requestedLayout, result }` | Replace or update `result` before render in both history and editor views. |
| `quick-diff-ui/loaded`        | `{ modal, options, compare }` | from the quick-edit tab, `modal` is the quick-edit window                  |

The render result contains `data`, `options`, `layout`, and `inlineUnavailable`. The
requested layout can differ from the result when the wiki rejects native inline. A plugin
that provides an inline fallback sets the new body, `layout: 'inline'`, and
`inlineUnavailable: false` without making another request.

---

## ctx.quickMove / ctx.quickMoveUI (feature: quick-move)

Logic:

- `move({ from, to, reason?, movetalk?, movesubpages?, noredirect? }) → Promise<QuickMoveResult>`;
  `reason`, `movetalk`, `movesubpages` default to the `quickMove` preferences of the same name
  (the flags on), `noredirect` to off. Abort → `QuickMoveAbortError`.
- `normalize(options) → Required<QuickMoveOptions>`; throws a translated error if empty or equal.
- `prefs`.

UI: `open({ from?, to?, reason?, movetalk?, movesubpages?, noredirect? }) → CustomIPEModal`
(no `from`: the current page).

Slots (in the `opened` payload): `notices`, `options`, `footer`.

| Event                      | Args                                         |               |
| -------------------------- | -------------------------------------------- | ------------- |
| `quick-move/before-submit` | `options`                                    | **intercept** |
| `quick-move/moved`         | `options, result, { from, to }` (IWikiTitle) |               |
| `quick-move-ui/opened`     | `{ options, modal, root, slots }`            |               |

---

## ctx.quickRedirect / ctx.quickRedirectUI (feature: quick-redirect)

Logic:

- `create({ from, to, reason?, overwrite? }) → Promise<edit result>`: makes `from` redirect to
  `to`; without `overwrite`, an existing `from` fails (`articleexists`). Abort →
  `QuickRedirectAbortError`.
- `normalize(options)`, `prefs`. Engine export `redirectText(target)` → `#REDIRECT [[:target]]`.

UI: `open({ from?, to?, reason?, overwrite? }) → CustomIPEModal` (neither given: target is the
current page).

Slots: `notices`, `options`, `footer`.

| Event                          | Args                                         |               |
| ------------------------------ | -------------------------------------------- | ------------- |
| `quick-redirect/before-submit` | `options`                                    | **intercept** |
| `quick-redirect/created`       | `options, result, { from, to }` (IWikiTitle) |               |
| `quick-redirect-ui/opened`     | `{ options, modal, root, slots }`            |               |
| `quick-redirect-ui/conflict`   | `{ options, modal, isFile }`                 |               |

---

## ctx.quickUsage / ctx.quickUsageUI (feature: quick-usage)

Target: `{ pageId }`, `{ title }` or `{ revision }`, in that priority (usage is per page; a revision
selects its page only when neither other key is given). Missing page →
`[]`.

Logic: `templates(target)`, `images(target)` → `Promise<{ ns, title }[]>`;
`files(target)` → `Promise<{ title, filename, missing, fileUrl?, thumbUrl?, mime? }[]>` (all of
them, one request per 50 files); `filesPage(target, cursor?, limit = 50)` → `Promise<{ files, cursor? }>`:
one page, pass `cursor` back for the next, undefined after the last;
`backlinks(target, limit = 50)` → `Promise<{ links, more }>`: pages linking to or transcluding it,
as on Special:WhatLinksHere, each `{ ns, title, link, transclusion, redirect, redirectLinks }`
(`redirectLinks`: pages linking through that redirect); `more` when there are others.

UI: `show(kind: 'templates' | 'images' | 'backlinks', target) → CustomIPEModal` (floating window),
`showTemplates(target)`, `showImages(target)`, `showBacklinks(target)`. It also adds the
`templates`, `images` and `backlinks` tabs to quick-edit windows (index 30 / 40 / 50); when
editing an old revision their `target` carries `revision`.

| Event              | Args      | Note                                                                                                                                                                                                                                                                                                                                                         |
| ------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `quick-usage/load` | `payload` | **intercept**, before each `templates` / `images` / `filesPage` / `backlinks`. `payload`: `{ kind: 'templates' \| 'images' \| 'files' \| 'backlinks', target, load, cursor?, limit? }`; replace `load` to supply the data, or wrap it to change the result (same shape). Tabs: Templates → `templates`, Images (gallery) → `files`, Links here → `backlinks` |

---

## ctx.quickUpload / ctx.quickUploadUI (feature: quick-upload)

Logic:

| Method                                    | Note                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `getTarget()`                             | `Promise<{ repo, client, isPrimary, language, extensions, maxUploadSize? }>` (cached)                     |
| `getRecentUploads({ continue?, limit? })` | `Promise<{ files, continue? }>`; files `{ filename, fileUrl, thumbUrl?, pageUrl, timestamp, size, mime }` |
| `getLicenses()`                           | `Promise<{ options, header }>`                                                                            |
| `upload(request)`                         | `Promise<QuickUploadResult>`; throws API/network errors; abort → `QuickUploadAbortError`                  |
| `buildParams(request)`                    | upload API params, no request                                                                             |
| `prefs`                                   | handle of `quickUpload`                                                                                   |

```ts
interface QuickUploadRequest {
  filename: string // without namespace
  file?: Blob
  url?: string
  filekey?: string // one of
  description?: string
  license?: string
  summary?: string
  ignoreWarnings?: boolean
}
type QuickUploadResult =
  | { result: 'Success'; filename; fileUrl; pageUrl; imageinfo? }
  | { result: 'Warning'; filename; warnings: Record<string, unknown>; filekey? }
  | { result: 'Pending'; filename; message: string } // only from an upload-result listener
```

UI: `open({ files?, editor?: QuickEditView, filename?, overwrite? }) →
Promise<QuickUploadView | undefined>`. `editor` enables "insert at cursor" (calls its
`insertText`). `QuickUploadView`: `modal`, `target`, `items()` (local files),
`queueItems()` (all entries: local `file` or remote `url` and `sourceName`),
`editableSelection()` (selected editable local and remote entries, in queue order),
`addFiles(files)`, `slots`, `root` (unstable).

Slots: `notices` (top), `fileFields` (below the selected file's fields), `footer` (end of shared
options).

| Event                        | Args                                   |                                                                                                                                          |
| ---------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `quick-upload/before-upload` | `{ request, target }`                  | **intercept**                                                                                                                            |
| `quick-upload/upload-result` | `{ request, target, result?, error? }` | return a `QuickUploadResult` to replace the outcome (e.g. turn error code `ModerationPending` into `Pending`); return nothing to keep it |
| `quick-upload/uploaded`      | `request, result`                      | Success only                                                                                                                             |
| `quick-upload-ui/opened`     | `view`                                 |                                                                                                                                          |
| `quick-upload-ui/closed`     | `view`                                 |                                                                                                                                          |

---

## ctx.preferencesUI (feature: preferences)

| Method                                                  | Note                                                                                                                                            |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `open(category?)`                                       | → window; already open: brought to front                                                                                                        |
| `openPlugin(name, namespaces)`                          | settings of these namespaces in their own window                                                                                                |
| `defineCategory({ name, label, index?, render? })`      | add a tab; `render(container)` may return cleanup; without `render` the tab lists forms whose `form.category === name`. Removed with the caller |
| `customPanel(namespace, (container, form) => cleanup?)` | extra UI below a namespace's form; `form.get(key)` = value as shown, unsaved edits included. Removed with the caller                            |
| `saveOpenForm()`                                        | `Promise<boolean>`; save pending input of an open panel (`false` if invalid)                                                                    |

Built-in tabs (`name`/`index`): `general` 0, `editor` 10, `in-article-links` 20, `features` 80,
`market` 90, `analytics` 95, `pref-sync` 98, `about` 99. An unknown `form.category` creates a tab
at index 50.

| Event                   | Args                          |
| ----------------------- | ----------------------------- |
| `preferences-ui/opened` | `{ modal, root }`             |
| `preferences-ui/saved`  | `{ changes }` (keys `ns.key`) |

---

## ctx.market (feature: market)

Requires `inject: ['market']` (downloads the runtime); `ctx.inject(['market'], …)` or
`ctx.get('market')` uses it only if already loaded. npm packages use registry `'npm:'` and their
package name as id.

| Method                                                                                                             | Note                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `install(registry, id)`                                                                                            | `Promise<PluginState \| undefined>`; throws `PluginPeerError` (`.problems`)                                                           |
| `uninstall(registry, id)`                                                                                          |                                                                                                                                       |
| `setEnabled(registry, id, enabled)`                                                                                | flips the loader switch `market:<registry>#<id>`                                                                                      |
| `inspectNpm(spec)`                                                                                                 | `{ info, pkg, range, problems }`; runs no plugin code. `spec`: `name` or `name@range`                                                 |
| `installNpm(spec)`                                                                                                 | install from npm, saved, follows `^<version>`; `PluginPeerError` on problems                                                          |
| `upgrade(registry, id)`                                                                                            | npm plugin to the newer major the market reported                                                                                     |
| `loadPackage(packageJsonUrl)`                                                                                      | `Promise<ForkScope>`: load per `$ipe` for this page only, nothing saved; `fork.dispose()` unloads                                     |
| `getRegistry(url, { refresh? })`, `refreshRegistries()`, `addRegistry(url)`, `removeRegistry(url, { uninstall? })` | non-v2 registry → `RegistryVersionError`                                                                                              |
| `installed`                                                                                                        | `{ registry, id, enabled, range?, seasonal? }[]`                                                                                      |
| `isInstalled(registry, id)`, `getState(registry, id)`                                                              | state `{ status: 'loading' \| 'active' \| 'disabled' \| 'blocked' \| 'missing' \| 'error', pkg?, npm?, problems?, missing?, error? }` |
| `lockOf(registry, id)`                                                                                             | lock fixing whether it is installed                                                                                                   |
| `dismissSeasonal()`                                                                                                | hide today's seasonal plugin until next year                                                                                          |
| `officialRegistry`                                                                                                 | official index URL                                                                                                                    |

| Event                       | Args                                                                    |
| --------------------------- | ----------------------------------------------------------------------- |
| `market/registry-fetched`   | `{ url, registry }`                                                     |
| `market/plugin-installed`   | `{ url, registry?, pkg }` (no `registry` for npm; not fired at startup) |
| `market/plugin-uninstalled` | `{ url, id, registry? }`                                                |

---

## ctx.inArticleLinks (feature: in-article-links)

| Member                          | Note                                                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `parseAnchor(a)`                | `InArticleLink \| null` (cached per element): `WikiLinkMetadata` + `anchor`, `kind: 'normal' \| 'mw:File'`, `external`, `redlink` |
| `scanAnchors(parent?, filter?)` | `InArticleLink[]` (default parent: page content)                                                                                  |
| `prefs`                         | handle of `inArticleLinks`                                                                                                        |
| `register({ id, create })`      | add your own kind of button: `create(info)` returns an element to insert after the link, or `null`; returns `refresh()`           |

Its link buttons have class `ipe-in-article-link`. `register()` inserts after every wiki link
of the content, rescans after SPA navigation, replaced content and the `enable` switch, and
removes its buttons with the caller. Registering late (store plugins) is fine: anchors are
parsed once and cached. Gate on your own preference inside `create` and call `refresh()` when it
changes:

```ts
const refresh = ctx.inArticleLinks.register({
  id: 'quickHistory',
  create: (info) => (prefs.get('enable') && info.action === 'history' ? myButton(info) : null),
})
ctx.preferences.watch('myPlugin', 'enable', refresh)
```

| Event                             | Args                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------- |
| `in-article-links/anchor-parsed`  | `{ anchor, info }`                                                           |
| `in-article-links/anchor-clicked` | `{ anchor, info, event, action }`: `'quickEdit'`, `'quickDiff'` or your `id` |

---

## ctx.prefSync (feature: pref-sync)

`exportJSON()` → string; `exportToUserPage()` → `Promise<IWikiTitle>`; `importFromUserPage()`,
`importFromUrl(url)`, `importJSON(text)` → `Promise<{ imported: string[], skipped: string[] }>`;
`getUserPageTitle()` → `IWikiTitle | null`. No events.
`exportToUserPage()` and the lock code leave out `secret` fields (the user page is public); `exportJSON()` keeps them.

---

## ctx.analytics (feature: analytics)

Opt-in only. Report usage without injecting it:

```js
ctx.emit('analytics/event', { feature: 'my-plugin', subtype: 'opened', page })
```

Dropped when analytics is off or not loaded. Service members: `enabled`,
`addEvent(feature, subtype?, page?)`, `flush()`.

---

## Feature switches (`loader` namespace)

| Id               | Feature                                                         |                      |
| ---------------- | --------------------------------------------------------------- | -------------------- |
| `toolbox`        | toolbox                                                         | required (always on) |
| `preferencesUI`  | settings panel                                                  | required (always on) |
| `quickEdit`      | quick edit                                                      |                      |
| `quickPreview`   | quick preview                                                   |                      |
| `quickDiff`      | quick diff                                                      |                      |
| `quickMove`      | quick move                                                      |                      |
| `quickRedirect`  | quick redirect                                                  |                      |
| `quickUsage`     | templates, images, links here                                   |                      |
| `quickUpload`    | quick upload                                                    |                      |
| `inArticleLinks` | in-article links                                                |                      |
| `prefSync`       | settings sync                                                   |                      |
| `analytics`      | usage statistics                                                |                      |
| `seasonal`       | the April Fools' plugin (not a feature entry; off only by code) |                      |

All default on. `setDefaults('loader', { quickMove: false })` for a site default, `lock('loader',
{ … })` to force. A plugin pack installs a feature regardless of its switch:
`const p = ctx.loader.get('quickEdit')?.plugin; if (p) ctx.plugin(p)` (never import
`QuickEditFeature` in runtime-loaded code: a second copy is a different plugin).

---

## Plugin package

```json
{
  "name": "ipe-plugin-example",
  "version": "1.0.0",
  "type": "module",
  "keywords": ["ipe-plugin"],
  "files": ["dist"],
  "scripts": { "dev": "vite", "build": "vite build" },
  "$ipe": { "entry": "dist/index.js", "styles": ["dist/style.css"] },
  "peerDependencies": { "@inpageedit/core": "^1.0.0-rc.0" },
  "devDependencies": { "vite": "*", "@inpageedit/vite-plugin": "*", "@inpageedit/core": "*" }
}
```

| Field                                                                     | Note                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$ipe.entry`                                                              | ESM module whose default export is the plugin, relative to the package root                                                                                                                                                 |
| `$ipe.styles`                                                             | stylesheets loaded with it; omit when there is no CSS                                                                                                                                                                       |
| `name`, `description`, `author`, `contributors`, `repository`, `homepage` | shown in the market                                                                                                                                                                                                         |
| `peerDependencies`                                                        | `@inpageedit/core` / `@inpageedit/engine` are checked against the running IPE; other names against installed plugins' package names. Unsatisfied: install refused. Prerelease IPE only matches ranges with a prerelease tag |

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import { ipePlugin } from '@inpageedit/vite-plugin'
export default defineConfig({ plugins: [ipePlugin()] }) // ipePlugin({ entry: 'src/main.ts' })
```

- Default entry: first of `src/index.{ts,tsx,js,jsx}`.
- `npx vite`: dev server on 5173 (strict port, CORS open) prints
  `import("http://localhost:5173/src/index.ts").then((m) => (window.__IPE_MODULES__ ||= []).push(m.default))`;
  paste it into the console (or common.js) of any wiki running IPE 1.0. Saving reloads only this
  plugin.
- `npx vite build`: `dist/index.js` (ES) + `dist/style.css`; fails, printing the right value, when
  `$ipe` does not match the output.
- Users get updates within the installed major (`^<version>`); a new major needs confirmation.

Registry v2 (for your own market index): `{ manifest_version: 2, name, base_url?, homepage?,
maintainers?, repository?, packages: [{ id, name, version, description?, author?,
contributors?, license?,
homepage?, repository?, category?, categories?, i18n?, verified?, insecure?, deprecated?, package_name?,
peer_dependencies?, source }] }`; `source` is `{ type: 'npm', package, manifest: { entry, styles? } }`
or `{ type: 'files', loader: { kind: 'autoload' | 'module' | 'umd' | 'styles', entry?, styles?,
main_export? } }`. `categories` filter the market (`editor`, `toolbox`, `administration`, `theme`
(`skin` too), `language-pack`, `fun`); `i18n` is `{ [locale]: { name?, description? } }`. A package declares both in
`$ipe.categories` and `$ipe.i18n`.

---

## CSS hooks

Stable for site and plugin CSS. Elements inside IPE's windows are not: use slots.

| Hook                                                                                                                      | Note                                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `#ipe-edit-toolbox`                                                                                                       | toolbox root; `.ipe-is-persistent`, `.ipe-is-hovered`                |
| `#ipe-toolbox__<id>-btn`, `#ipe-toolbox__<id>`                                                                            | a button and its item (whitespace, `.`, `#` in `id` become `-`)      |
| `--ipe-toolbox-btn-color`                                                                                                 | button color; set it, not `background` (the 3D edge derives from it) |
| `.ipe-toolbox__group--group1` / `--group2`, `.ipe-toolbox__tip`, `.ipe-toolbox__toggler`                                  |                                                                      |
| `body[data-ipe-theme="light" \| "dark"]`                                                                                  | current theme                                                        |
| `.ipe-ui`                                                                                                                 | root class of IPE UI                                                 |
| `.ipe-quick-edit`, `.ipe-quick-preview`, `.ipe-quick-diff`, `.ipe-quick-move`, `.ipe-quick-redirect`, `.ipe-quick-upload` | window classes                                                       |
| `.ipe-in-article-link`                                                                                                    | in-article link buttons                                              |
| `.ipe-icon`, `.ipe-icon--<name>`                                                                                          | icons                                                                |
| `.ipe-modal-btn` + `.ipe-is-primary`, `.ipe-is-danger`, `.ipe-is-ghost`, `.ipe-is-text`, `.ipe-is-small`                  | buttons                                                              |

```css
#ipe-edit-toolbox #ipe-toolbox__my-button-btn {
  --ipe-toolbox-btn-color: #8e24aa;
}
```

Design tokens (override on `body` or `[data-ipe-theme="dark"]`):
`--ipe-color-primary`, `-primary-strong`, `-primary-soft`, `-on-primary`, `-link`, `-bg`,
`-surface`, `-border`, `-text`, `-muted`, `-success`, `-success-soft`, `-warning`,
`-warning-soft`, `-danger`, `-danger-soft`, `-backdrop`; `--ipe-radius`, `--ipe-radius-lg`,
`--ipe-radius-round` (all `0` for square corners); `--ipe-shadow`, `--ipe-shadow-stamp`;
`--ipe-font-body`, `--ipe-font-display`, `--ipe-font-code`.

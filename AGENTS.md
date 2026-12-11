# AGENTS.md

InPageEdit NEXT: a modular MediaWiki editing toolkit on the Cordis IoC/DI framework. pnpm workspace, ESM throughout, Node >= 22.14. Package scripts live in each `package.json`; the root has `dev` and `build` (core only), `website:dev`, `website:build`.

The architecture and the reason behind each decision are in `docs/specs/2026-12-08-engine-split.md`. Read it before changing how layers, plugins, preferences, i18n or startup work.

The design rules (fair API use, MediaWiki parity, dependency direction, scope of core, extension points, taste, tests) are **The Art of IPE**, `website/development/art-of-ipe.md`. Follow it when writing code; review pull requests with the `reviewing-prs` skill, which checks against it.

## Layers

<!-- prettier-ignore -->
| Package | Role |
| --- | --- |
| `@inpageedit/engine` (`packages/engine`) | Environment-agnostic orchestration: the `InPageEdit` Cordis context, wiki models, `api`, `storage`, `preferences` (Schemastery), `i18n`, `loader` (installs the plugins whose switch is on), the template engine, and each feature's logic service (`quickEdit`, `quickDiff`, `quickUpload`…). |
| `@inpageedit/core` (`packages/core`) | Browser layer and distribution: Solid 2 UI plugins (`xxxUI`), toolbox, modal, theme, plugin market, the official features, and the autoloader `src/index.ts` that one-click users load as `dist/index.js`. Bundles the engine. |
| `@inpageedit/vite-plugin` (`packages/vite-plugin`) | Third-party plugin dev and build: per-plugin HMR on any IPE page, store-ready output checked against `package.json#$ipe`. Core's dev server uses its `ipeHmr` from source. |
| `@inpageedit/modal`, `logger`, `idb-plus` | Support packages. Core consumes modal from its built `dist`: run `pnpm --filter @inpageedit/modal build` after changing it. |
| `@inpageedit/cli` (`packages/cli`) | Standalone MediaWiki CLI for AI agents; independent of engine and core. |
| `schemastery-form` | Deprecated; core no longer uses it. |
| `website` | VitePress docs; its try-it demo runs the workspace core against the dev mock wiki. |

The engine is pure: no `window`, `document`, `mw`, IndexedDB or JSX, and only relative imports. Anything touching the page belongs in core. Type augmentations are the one exception to relative paths: write `declare module '@inpageedit/engine'` in both packages, because the bundled `.d.ts` keeps the specifier verbatim and a relative one points nowhere for consumers.

## Plugin rules

- A feature is an engine logic service plus a core UI service that injects it; dependencies point UI → logic only.
- Plugins are plain Cordis plugins (class with `static inject`, object, or function). Declare in `inject` every service touched at construction.
- Side-effect APIs (`toolbox.addButton`, `ctx.mount`, `preferences.define`, `i18n.define`, `resourceLoader.loadStyle`, `ctx.on`) clean up with the calling context; leave disposal to Cordis.
- Cross-plugin UI goes through events and their `slots` (e.g. `quick-edit-ui/opened`), inside `ctx.inject([...])` for optional partners.
- Preferences: `ctx.preferences.define(ns, { schema: Schema.object(...), form })`; use the same name for the preferences and i18n namespace, since form labels resolve relative to it. Use `Schema` from `@inpageedit/engine` (runtime-loaded plugins use `ctx.Schema`) and give every field a `.default(…)`: Schemastery fields are optional, so a field without one reads as `undefined`.
- Strings: every plugin ships `locales/{en,zh-hans,zh-hant}.json`; `en.json` is the source. Those three are first-class: every new or changed string updates all three. Other languages and regional variants (`ja`, `zh-hk`, `zh-tw`…) are welcome from contributors but carry no guarantee of keeping up with new strings; a missing key falls back (`zh-hk` → `zh-hant`, others → `en`). Core loads the others with `import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' })`. Templates use `{x}` / `{#x}…{/x}`; a literal brace is `\{`.
- New official plugins join a feature in `packages/core/src/features/index.ts` (logic service plus `lazy()` UI, one `#__PURE__` export so SDK bundles can drop it), are listed in `features/official.ts`, and get type exports in `packages/core/src/browser.ts`. `createBrowserInPageEdit` must not reference any feature or the market. The autoloader imports only from `browser.ts`: it doubles as the SDK's complete example.

- The public plugin API is also taught to users' coding agents by `packages/core/skills/` (shipped in core's npm package and served as `/skills/*.md` and `/llms.txt` on the docs site). A change to a service, event, slot, preference or i18n API updates those skills in the same pull request. They are linked into `skills/` so agents here load them too; they are written for third-party code, so where they differ from the rules in this file (relative imports, `Schema` from the engine), this file wins inside the repo.

## Solid 2 gotchas

`<For>` children receive the raw item (index is an accessor); DOM reads after a setter need `flush()` or a microtask; refs are functions; attributes are lowercase (`for`, `readonly`); calling `render()` inside a ref callback throws, so mount framework-free renderers after creation.

## Dev and verification

- `pnpm dev` serves core on port 1005. `dev/mock.ts` fakes a same-origin wiki (`mw.config`, an RLQ that runs at once, plus an in-memory API with parse, compare, upload and a foreign file repo) and loads the real autoloader. Editing a plugin entry hot-reloads only that plugin.
- Tests: vitest per package (`pnpm --filter <pkg> test`), English test names, unit tests only for logic. CI (`.github/workflows/ci.yml`) runs the typecheck and tests of engine, core and vite-plugin on push and PR. Engine smoke tests use `src/__test__/utils/mockWiki.ts` and its extensions; other packages import the same helpers (`bootEngine`, `MockWiki`…) from `@inpageedit/engine/testing`, a workspace-only export.
- Formatting: Prettier (no semicolons, single quotes, 100 columns). ESLint is disabled. Code comments are in English.

## Release

Follow the `releasing-core` skill (`skills/releasing-core/SKILL.md`) for core, engine, modal, logger and vite-plugin; human steps in `website/development/release.md`.

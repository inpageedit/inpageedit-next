# Market categories and localized plugin names

## Goal

The in-IPE plugin market cannot be filtered by category, a plugin shows at most one category (as its raw key), and plugin names and descriptions are English-only. Pure theme plugins cannot be told apart.

## Scope

- In: registry v2 entry fields `categories` and `i18n`; the official registry's build and landing page; a category filter and localized names in core's market tab; the `$ipe.i18n` package field and its docs.
- Out: translating registry names (`MarketRegistry.name`); per-category ordering or featured lists.

## Decisions

1. A registry entry carries `categories: string[]`, all of `$ipe.categories` in order. `category` stays, equal to the first one.
   Why: a plugin can be several things at once (an April Fools skin is fun and a theme). Released 1.0.x cores read `category`.
2. Known categories, shared by core and the landing page: `editor`, `toolbox`, `administration`, `theme`, `fun`. `skin` counts as `theme`. Other values show as their raw key and filter as "other".
   Why: one table so both surfaces agree; `theme` makes pure theme plugins findable.
3. Names and descriptions are localized through `$ipe.i18n: { [locale]: { name?, description? } }` in `package.json`. The registry build copies it into the entry's `i18n`; core picks the first locale of the current i18n chain that has the field, else the entry's `name` / `description`.
   Why: readable without running plugin code, and the same for files and npm sources.
4. Core's market tab gets a category select beside the installed/available filter, combinable with it. Category tags on items show the translated label and filter by it when clicked.
   Why: the settings window is narrow; a select costs no extra row.

## Acceptance

- A plugin with `categories: ['fun', 'skin']` appears under both Fun and Theme on the landing page and in core.
- With the UI in `zh-hant`, a plugin with `$ipe.i18n['zh-hans'].name` shows that name; with no matching locale it shows `name`.
- Core 1.0.1 still shows the first category of new registry entries.

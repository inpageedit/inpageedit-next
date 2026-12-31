# AI plugin workshop

## Goal

A wiki user who wants IPE to behave a little differently has to write a plugin, find somewhere to
host it and add a registry. Let them describe the change in a sentence: an AI writes the plugin,
saves it to their own user pages, and IPE loads it from a personal registry.

## Scope

- In: an official optional plugin with a chat panel; a personal registry on the user's subpages;
  saving and hot-loading the generated plugin; keeping the model's API key in the browser only.
- Out: AI-assisted article editing; subscribing to other users' personal registries (they work
  today as ordinary third-party registries); cloud sync, an AI relay or other paid services on the
  analytics backend; any change to the store's review rules.

## Decisions

1. An official optional plugin, off by default; it is not part of the editing core.
   Why: The Art of IPE keeps core to editing. The plugin depends on outside models and API keys and
   needs to change faster than core releases.
2. Each plugin is a JS page at `User:<name>/ipe-plugins/<id>.js`. The personal registry is
   `User:<name>/ipe-registry.v2.json`, a v2 index pointing at those pages through `action=raw`.
   The market adds it as an ordinary registry.
   Why: MediaWiki lets only the user (and interface admins) edit their own `.js` and `.json`
   subpages (`editmyuserjs`, `editmyuserjson`), so nobody else can inject code. Reads are
   same-origin. Page history gives versioning and rollback without extra work.
3. Nothing is written without confirmation. The panel shows the generated code, and a diff against
   the saved version, before saving with an ordinary edit (summary names the plugin). After saving,
   the market reloads the plugin in place.
   Why: the code runs with the user's rights and can edit and delete in their name.
4. The model is the user's own: an OpenAI-compatible endpoint, model name and API key in this
   plugin's preferences. The prompt carries the shipped agent skills (`inpageedit`,
   `inpageedit-cheatsheet`) as context.
   Why: no server of ours sits in between; the skills already teach an agent to write 1.0 plugins.
5. A `secret` preference field stays in the browser. It is left out of everything that leaves it:
   pref-sync's export, its user-page backup and its lock code. Today `secret` only renders a
   password input and is exported like any other value. This is a separate, earlier change.
   Why: user pages are public; an API key in `User:<name>/ipe-prefs.json` is leaked to everyone.

## Acceptance

- With the plugin on and an API key set, "add a toolbox button that opens Special:RecentChanges"
  produces a plugin; after confirmation it is saved to `User:<name>/ipe-plugins/<id>.js`, listed
  in `User:<name>/ipe-registry.v2.json`, and its button appears without a page reload.
- Asking for a change to an existing plugin shows a diff against the saved page before saving.
- Exporting preferences, backing them up to the user page or generating lock code never contains
  the API key.
- Anonymous users cannot open the panel (no user pages).

## Open questions

- Where the plugin lives: core's official features (off by default) or the official store
  (`plugin-registry`).
- Whether the market should get a first-class "personal registry" entry, or the user page URL is
  added like any other registry.

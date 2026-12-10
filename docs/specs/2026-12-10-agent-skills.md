# Agent skills for InPageEdit users

## Goal

People who write InPageEdit plugins and wiki scripts with a coding agent get 0.19-era or invented
code: the agent's priors predate 1.0, and Cordis plus IPE's conventions are not guessable. Ship
skills that give the agent the rules, the pitfalls and a cheatsheet, and leave the mechanics to the
code it can read.

## Scope

- In: third-party plugin authors (`@inpageedit/vite-plugin`, npm, store-ready plugins) and people
  writing site or user scripts on wiki JS pages (`common.js`, gadgets) with no build step.
- Out: SDK embedders (`createBrowserInPageEdit` in their own pages); a diagnostics skill (written
  once real user reports show what goes wrong); contributors to this repo (CLAUDE.md covers them).

## Decisions

1. Two skills, modelled on Solid 2's: `inpageedit` (primer, a few hundred lines at most: the rules,
   the pitfalls, the 0.19 → 1.0 corrections) and `inpageedit-cheatsheet` (the public surface a
   plugin touches: services, events and slots, preferences, i18n, modal, toolbox, quick-edit
   extension points, and the ways a wiki script reaches IPE).
   Why: the primer stays short enough to be read whole before generating; the cheatsheet is looked
   up. A diagnostics skill needs real failures to be useful.
2. Written in English for agents: positive instructions, wrong/right pairs for the traps, and a
   pointer to the shipped `.d.ts` as the authority on signatures.
   Why: agents read English best; the `.d.ts` cannot go stale, the cheatsheet can.
3. One source: `packages/core/skills/<name>/SKILL.md`, published in `@inpageedit/core`'s npm
   package (`files`), with a section for AI tools in core's README.
   Why: plugin authors already install core for its types, so their agent finds the skills in
   `node_modules/@inpageedit/core/skills/`, as with `solid-js/skills/`.
4. The docs site serves the same files as plain Markdown at `/skills/<name>.md`, indexed by
   `/llms.txt`; they are copied into the site at build time, never kept as a second copy.
   Why: wiki-script writers have no `node_modules`; telling the agent "read ipe.wiki/llms.txt"
   is all they need.
5. Skills describe the 1.0 public API only and are updated with it: CLAUDE.md's plugin rules point
   at them.
   Why: 1.0 is frozen at RC, so the content is stable; a change to the public API must reach the
   skills in the same pull request.

## Acceptance

- `npm pack` of core contains `skills/inpageedit/SKILL.md` and `skills/inpageedit-cheatsheet/SKILL.md`.
- The built docs site has `/llms.txt`, `/skills/inpageedit.md` and `/skills/inpageedit-cheatsheet.md`.
- Every API name in the skills exists in the 1.0 `.d.ts` of core or engine.
- An agent given only the primer writes a working `__IPE_MODULES__` script that adds a toolbox
  button and a preference, and a quick-edit tab, without 0.19 APIs.

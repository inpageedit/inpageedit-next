---
name: releasing-core
description: Use when asked to release, publish, bump or cut a version of an InPageEdit package (@inpageedit/core, engine, modal, logger, vite-plugin), e.g. "发个版", "发 canary", "publish core to npm", or when a `<package>/x.y.z` tag or its CI run needs attention.
---

# Releasing InPageEdit packages

CI publishes. Pushing a tag `<prefix>/<version>` runs that package's workflow, which checks the tag
against `package.json`, picks the npm dist-tag from the version and creates the GitHub Release.
Your job is everything before the tag: versions, changelog, verification, approval.

| Package                   | Directory              | Tag prefix     | Workflow                                            |
| ------------------------- | ---------------------- | -------------- | --------------------------------------------------- |
| `@inpageedit/logger`      | `packages/logger`      | `logger/`      | `logger-npm-publish.yml`                            |
| `@inpageedit/modal`       | `packages/modal`       | `modal/`       | `modal-npm-publish.yml`                             |
| `@inpageedit/engine`      | `packages/engine`      | `engine/`      | `engine-npm-publish.yml`                            |
| `@inpageedit/core`        | `packages/core`        | `core/`        | `core-npm-publish.yml` (+ `core-release-notes.yml`) |
| `@inpageedit/vite-plugin` | `packages/vite-plugin` | `vite-plugin/` | `vite-plugin-npm-publish.yml`                       |

## Release lines

| Line          | Branch   | Versions                                       | npm dist-tag       |
| ------------- | -------- | ---------------------------------------------- | ------------------ |
| 1.x (current) | `master` | `1.x.y`, prereleases `1.x.y-{alpha,beta,rc}.n` | `latest`, `canary` |
| 0.19 (legacy) | `v0.x`   | `0.19.x`                                       | `legacy-v0`        |

On `master` the workflows derive the dist-tag from the version: any `-` prerelease goes to `canary`,
a stable version to `latest`. The CDN URL users load is not version-pinned, so whatever sits on
`latest` reaches every user at once: a prerelease stays on `canary` until the user decides to ship
it. On the 0.19 line only core is released, always to `legacy-v0`, never `latest`; `v0.x` only takes
backports and bug fixes, no new features.

## Order and lockstep

Publish in this order: **logger and modal → engine → core and vite-plugin**. On publish, `workspace:`
dependencies become the dependency's current version (`workspace:*` exactly, `workspace:^` as a
caret range), so each dependency must already be on npm at that version.

Core and engine always share one version, and a core release always releases engine with it: the
plugin store checks a plugin's `@inpageedit/engine` peer range against core's version. Logger and
modal and vite-plugin have their own versions; release them only when they changed. Core pins engine
and modal exactly (`workspace:*`, its type declarations re-export both), so a core release whose
modal changed releases modal first.

## Steps

### 1. Preflight

```bash
git fetch origin --tags
git switch <branch of the line>
git status -sb    # in sync with origin, no ahead/behind
```

Behind → `git pull`. Leave unrelated uncommitted changes alone; never stage them into the release
commit.

### 2. Collect changes

For each package of the release:

```bash
LAST=$(git describe --tags --match '<prefix>/*' --abbrev=0)
git log $LAST..HEAD --no-merges --format='%h %s (%an)' -- packages/<dir>
```

For core, drop the path filter: engine, modal and idb-plus ship inside core, so their changes count
too. No previous tag means this is the package's first release.

- Keep changes users of that package notice; skip docs, website, CI and repo chores.
- The PR number is in the squash subject `(#NN)`; the author handle comes from
  `gh pr view NN --json author -q .author.login`.
- When a subject is too vague for a user-facing note, read the commit (`git show --stat <sha>`).

### 3. Pick the versions

- 1.x line: patch for fixes, minor for new features or public API. Whether a version first goes
  through prereleases (`1.1.0-alpha.0`, then bumping the prerelease number) and when it moves to
  `beta`, `rc` or stable is the user's call.
- 0.19 line: patch for fixes, minor for new features or public API.
- logger / modal / vite-plugin: semver of their own API.

This is a proposal; the user confirms it in step 6.

### 4. Bump

Edit only the top-level `"version"` of each released `package.json` (no `v` prefix).

### 5. Write the changelog (core releases)

Follow the `writing-changelog` skill. Engine and modal changes go in core's entry. Logger, modal
and vite-plugin have no changelog file; their GitHub Release notes are generated from the commits.

### 6. Verify, then STOP for approval

Run the block of every package in the release:

```bash
# logger
pnpm --filter @inpageedit/logger typecheck && pnpm --filter @inpageedit/logger build
# modal
pnpm --filter @inpageedit/modal typecheck && pnpm --filter @inpageedit/modal build
# engine
pnpm --filter @inpageedit/engine typecheck && pnpm --filter @inpageedit/engine test \
  && pnpm --filter @inpageedit/engine build
# core (reads modal from its dist)
pnpm --filter @inpageedit/modal build && pnpm --filter core typecheck \
  && pnpm --filter core test && pnpm --filter core build
# vite-plugin
pnpm --filter @inpageedit/vite-plugin typecheck && pnpm --filter @inpageedit/vite-plugin test \
  && pnpm --filter @inpageedit/vite-plugin build
```

Show the user: each version and why, the changelog entry, the verification results.
**Commit, tag and push only after the user explicitly approves.** Adjust and re-show if asked.

### 7. Commit, push, tag

```bash
git add <the bumped package.json files> website/changelogs/
git commit -m "chore(core,engine): release 1.0.0-alpha.2"
git push origin <branch>
gh run list --workflow ci.yml -L 1    # wait until it is green
```

Then push the tags one by one in the publish order, each after the previous package's publish run
is green:

```bash
git tag engine/1.0.0-alpha.2 && git push origin engine/1.0.0-alpha.2
git tag core/1.0.0-alpha.2 && git push origin core/1.0.0-alpha.2
```

Tags are lightweight, with the package prefix and no `v`.

### 8. Watch CI and report

```bash
gh run list --workflow <workflow> -L 1
gh run watch <run-id> --exit-status
npm view <package> dist-tags    # prerelease: canary = new version, latest unchanged
gh release view <prefix>/<version>
```

npm holds a new version for a security scan before serving it: a green publish run shows up in
`npm view` after 10 minutes or more, depending on how busy npm is. Query the official registry
with `--prefer-online --registry https://registry.npmjs.org`: a mirror lags further behind. Wait it out; a
missing version right after a green run is not a failed publish.

A stable release also moves `canary` to it: prerelease testers load `@canary`, and left on the old
prerelease they would stay there for good. The publish workflow does this in its "Move canary"
step, unless `canary` already holds a newer prerelease. OIDC trusted publishing does not cover
`npm dist-tag`, so that step uses the `NPM_TOKEN` repository secret; without it the step leaves a
warning instead. Check `canary` in the `dist-tags` output; if it was not moved, run
`npm dist-tag add <package>@<version> canary --registry https://registry.npmjs.org` after
`npm login` (the repo's `.npmrc` points at a mirror).

Report each npm version and Release link. On failure show `gh run view <run-id> --log-failed` and
ask before deleting or re-pushing any tag: a published npm version can never be republished.

## A package not on npm yet

CI publishes through npm trusted publishing, which is configured per package on npmjs.com and needs
the package to exist. For a package's first version: build it, publish by hand from the release
commit (`pnpm --filter <package> publish --tag canary` for a prerelease), then ask the user to
register the workflow file name as the package's trusted publisher. Later versions go through CI.

## Forcing a dist-tag

```bash
gh workflow run <workflow> --ref <branch> -f version=<version> -f npm_tag=<tag>
```

`version` must equal the package's `package.json` on that branch. Manual runs create no GitHub
Release.

## Common mistakes

| Mistake                                     | Consequence                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| Tag ≠ `package.json` version                | CI "Version mismatch", nothing published                                    |
| Tag without the package prefix, or with `v` | Workflow not triggered                                                      |
| Core and engine on different versions       | Plugins' `@inpageedit/engine` peer ranges checked against the wrong version |
| Core tag before engine is on npm            | `npm i @inpageedit/core` fails to resolve engine                            |
| 0.19 release tagged from `master`           | Tag points at 1.x code                                                      |
| Tag pushed before the commit                | Tag references a commit the remote does not have                            |
| Committing before approval                  | Needs amend or extra commits; approval comes before commit                  |

# Release Process

Publishing is done by GitHub Actions: pushing a tag `<prefix>/<version>` publishes that package to
npm and creates a GitHub Release. The tag must equal the `version` in the package's `package.json`
exactly (no `v` prefix), otherwise CI stops with "Version mismatch".

| Package                   | Tag prefix     | Workflow                                         |
| ------------------------- | -------------- | ------------------------------------------------ |
| `@inpageedit/logger`      | `logger/`      | `logger-npm-publish.yml`                         |
| `@inpageedit/modal`       | `modal/`       | `modal-npm-publish.yml`                          |
| `@inpageedit/engine`      | `engine/`      | `engine-npm-publish.yml`                         |
| `@inpageedit/core`        | `core/`        | `core-npm-publish.yml`, `core-release-notes.yml` |
| `@inpageedit/vite-plugin` | `vite-plugin/` | `vite-plugin-npm-publish.yml`                    |

## Channels

- Versions are standard semver; prereleases are `a.b.c-{alpha,beta,rc}.n`. Every prerelease is
  published to the `canary` dist-tag and marked as prerelease on GitHub Releases; a stable version
  goes to `latest`.
- 0.19.x is released from the `v0.x` branch to `latest`. That branch only takes backports and bug
  fixes.
- 1.0 prereleases are released from `master` to `canary`. `latest` stays on 0.19.x until 1.0.0.

## Steps

1. Review changes since the last release of each package:
   ```bash
   git log $(git describe --tags --match 'core/*' --abbrev=0)..HEAD --oneline
   ```
2. Update `version` in the `package.json` of each package being released. Core and engine always
   share one version and are released together.
3. Write the changelog in `website/changelogs/` (core releases; engine changes go in core's entry).
4. Run typecheck, tests and the build of each package being released.
5. Commit and push the branch; wait for the `CI` workflow to pass.
6. Push the tags in this order, each after the previous publish run has finished:
   **logger and modal → engine → core and vite-plugin**. Example: `git tag engine/1.0.0-alpha.1`, then
   `git tag core/1.0.0-alpha.1`.

A package that is not on npm yet has no trusted publisher: publish its first version by hand, then
register its workflow file as the trusted publisher on npmjs.com.

> AI agents: follow the `releasing-core` skill in `skills/releasing-core/SKILL.md`.

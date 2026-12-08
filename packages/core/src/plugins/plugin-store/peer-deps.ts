/**
 * Minimal npm-compatible semver range matching and the plugin peerDependencies check.
 * Pure functions: no DOM, no services.
 */

interface SemVer {
  major: number
  minor: number
  patch: number
  pre: (string | number)[]
}

type Operator = '<' | '<=' | '>' | '>=' | '='

interface Comparator {
  op: Operator
  version: SemVer
}

const VERSION_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-.]+)?$/
const PARTIAL_RE =
  /^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-.]+)?$/

function parsePre(pre: string | undefined): (string | number)[] {
  if (!pre) return []
  return pre.split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id))
}

export function parseVersion(input: string): SemVer | null {
  const m = VERSION_RE.exec(input.trim())
  if (!m) return null
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: parsePre(m[4]) }
}

function comparePre(a: SemVer['pre'], b: SemVer['pre']): number {
  // A version without prerelease is higher than one with it
  if (!a.length && !b.length) return 0
  if (!a.length) return 1
  if (!b.length) return -1
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i]
    const y = b[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1
    // Numeric identifiers sort before alphanumeric ones
    if (typeof x === 'number') return -1
    if (typeof y === 'number') return 1
    return x < y ? -1 : 1
  }
  return 0
}

export function compareVersions(a: SemVer, b: SemVer): number {
  return (
    Math.sign(a.major - b.major) ||
    Math.sign(a.minor - b.minor) ||
    Math.sign(a.patch - b.patch) ||
    comparePre(a.pre, b.pre)
  )
}

const isX = (part: string | undefined) => part === undefined || /^[xX*]$/.test(part)

function v(major: number, minor: number, patch: number, pre: SemVer['pre'] = []): SemVer {
  return { major, minor, patch, pre }
}
/** `-0` marks the lowest prerelease, so `<2.0.0-0` excludes 2.0.0 prereleases. */
const ZERO_PRE = [0]

/** Desugar one range token (`^1.2`, `>=1`, `1.x`, …) into primitive comparators. */
function parseComparator(token: string): Comparator[] | null {
  const m = /^(\^|~>?|>=|<=|>|<|=)?\s*(.*)$/.exec(token)
  if (!m) return null
  const op = m[1] ?? ''
  const body = m[2]
  if (body === '' || isX(body)) {
    // `*`, `x`, `>=*`; `<*` / `>*` match nothing
    return op === '<' || op === '>' ? [{ op: '<', version: v(0, 0, 0, ZERO_PRE) }] : []
  }
  const p = PARTIAL_RE.exec(body)
  if (!p) return null
  const [, M, mi, pa, preRaw] = p
  const pre = parsePre(preRaw)
  const major = +M
  if (isX(M)) return op === '<' || op === '>' ? [{ op: '<', version: v(0, 0, 0, ZERO_PRE) }] : []
  const minorX = isX(mi)
  const patchX = minorX || isX(pa)
  const minor = minorX ? 0 : +mi!
  const patch = patchX ? 0 : +pa!

  switch (op) {
    case '^': {
      const lower = { op: '>=' as const, version: v(major, minor, patch, pre) }
      let upper: SemVer
      if (major > 0 || minorX) upper = v(major + 1, 0, 0, ZERO_PRE)
      else if (minor > 0 || patchX) upper = v(0, minor + 1, 0, ZERO_PRE)
      else upper = v(0, 0, patch + 1, ZERO_PRE)
      return [lower, { op: '<', version: upper }]
    }
    case '~':
    case '~>': {
      const lower = { op: '>=' as const, version: v(major, minor, patch, pre) }
      const upper = minorX ? v(major + 1, 0, 0, ZERO_PRE) : v(major, minor + 1, 0, ZERO_PRE)
      return [lower, { op: '<', version: upper }]
    }
    case '':
    case '=': {
      if (!patchX) return [{ op: '=', version: v(major, minor, patch, pre) }]
      const upper = minorX ? v(major + 1, 0, 0, ZERO_PRE) : v(major, minor + 1, 0, ZERO_PRE)
      return [
        { op: '>=', version: v(major, minor, 0) },
        { op: '<', version: upper },
      ]
    }
    case '>': {
      if (!patchX) return [{ op: '>', version: v(major, minor, patch, pre) }]
      return [{ op: '>=', version: minorX ? v(major + 1, 0, 0) : v(major, minor + 1, 0) }]
    }
    case '>=':
      return [{ op: '>=', version: v(major, minor, patch, pre) }]
    case '<':
      return [
        { op: '<', version: patchX ? v(major, minor, 0, ZERO_PRE) : v(major, minor, patch, pre) },
      ]
    case '<=': {
      if (!patchX) return [{ op: '<=', version: v(major, minor, patch, pre) }]
      const upper = minorX ? v(major + 1, 0, 0, ZERO_PRE) : v(major, minor + 1, 0, ZERO_PRE)
      return [{ op: '<', version: upper }]
    }
  }
  return null
}

function parseHyphen(from: string, to: string): Comparator[] | null {
  const lower = parseComparator(`>=${from}`)
  const upper = parseComparator(`<=${to}`)
  return lower && upper ? [...lower, ...upper] : null
}

/** Parse a range into OR-ed sets of AND-ed comparators; `null` when invalid. */
function parseRange(range: string): Comparator[][] | null {
  const sets: Comparator[][] = []
  for (const raw of range.trim().split('||')) {
    const part = raw.trim().replace(/(\^|~>?|>=|<=|>|<|=)\s+/g, '$1')
    const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(part)
    if (hyphen) {
      const set = parseHyphen(hyphen[1], hyphen[2])
      if (!set) return null
      sets.push(set)
      continue
    }
    const set: Comparator[] = []
    for (const token of part ? part.split(/\s+/) : ['']) {
      const comparators = parseComparator(token)
      if (!comparators) return null
      set.push(...comparators)
    }
    sets.push(set)
  }
  return sets
}

function test(c: Comparator, version: SemVer) {
  const r = compareVersions(version, c.version)
  switch (c.op) {
    case '<':
      return r < 0
    case '<=':
      return r <= 0
    case '>':
      return r > 0
    case '>=':
      return r >= 0
    case '=':
      return r === 0
  }
}

function testSet(set: Comparator[], version: SemVer) {
  if (!set.every((c) => test(c, version))) return false
  if (!version.pre.length) return true
  // npm rule: a prerelease only matches when a comparator names a prerelease of the same x.y.z
  return set.some(
    (c) =>
      c.version.pre.length > 0 &&
      c.version.major === version.major &&
      c.version.minor === version.minor &&
      c.version.patch === version.patch
  )
}

export function isValidRange(range: string): boolean {
  return parseRange(range) !== null
}

/**
 * Whether `version` satisfies the npm-style `range` (`^1.2.0`, `>=1.0.0-0 <2`, `1.x || 2.x`,
 * `1.0.0 - 1.5`). Follows npm: prereleases only match ranges that mention a prerelease of the
 * same `major.minor.patch` (write `^1.0.0-0` to accept `1.0.0-canary.3`). Invalid input → false.
 */
export function satisfies(version: string, range: string): boolean {
  const parsed = parseVersion(version)
  const sets = parseRange(range)
  if (!parsed || !sets) return false
  return sets.some((set) => testSet(set, parsed))
}

// ====== peer check ======

export interface PeerCandidate {
  /** Unique key of the installed plugin (e.g. "registry\nid") */
  key: string
  /** npm package name other plugins refer to in their peerDependencies */
  packageName?: string
  version: string
  peerDependencies?: Record<string, string>
}

export type PeerProblem =
  /** The host or plugin is present, but its version does not match */
  | { type: 'version'; name: string; range: string; found: string }
  /** A plugin package that is not installed, disabled, or itself not loadable */
  | { type: 'missing'; name: string; range: string }
  /** The range in the manifest cannot be parsed */
  | { type: 'invalid'; name: string; range: string }

/**
 * Decide which plugins may load. A plugin is blocked when one of its peers is unsatisfied:
 * - `host` names (`@inpageedit/core`, `@inpageedit/engine`) are checked against their versions;
 * - names in `pluginPackages` (every plugin package any registry knows) must be another
 *   candidate that is itself loadable, with a matching version;
 * - other names are not managed by the store and are ignored.
 *
 * Blocking is transitive: a plugin depending on a blocked plugin is blocked too.
 * Returns the problems of every blocked candidate; loadable candidates are absent.
 */
export function checkPeers(
  candidates: PeerCandidate[],
  host: Record<string, string>,
  pluginPackages: Iterable<string> = []
): Map<string, PeerProblem[]> {
  const known = new Set(pluginPackages)
  for (const c of candidates) if (c.packageName) known.add(c.packageName)
  const blocked = new Map<string, PeerProblem[]>()

  let changed = true
  while (changed) {
    changed = false
    for (const candidate of candidates) {
      if (blocked.has(candidate.key)) continue
      const problems: PeerProblem[] = []
      for (const [name, range] of Object.entries(candidate.peerDependencies ?? {})) {
        if (!isValidRange(range)) {
          if (name in host || known.has(name)) problems.push({ type: 'invalid', name, range })
          continue
        }
        if (name in host) {
          if (!satisfies(host[name], range)) {
            problems.push({ type: 'version', name, range, found: host[name] })
          }
          continue
        }
        if (!known.has(name)) continue
        const providers = candidates.filter(
          (c) => c.packageName === name && c.key !== candidate.key && !blocked.has(c.key)
        )
        if (!providers.length) {
          problems.push({ type: 'missing', name, range })
        } else if (!providers.some((p) => satisfies(p.version, range))) {
          problems.push({ type: 'version', name, range, found: providers[0].version })
        }
      }
      if (problems.length) {
        blocked.set(candidate.key, problems)
        changed = true
      }
    }
  }
  return blocked
}

import type { MarketPackage } from './schema'

/** Name of an npm person: `{ name }`, or a string such as `Name <email> (url)`. */
export function personName(person: unknown): string | undefined {
  const raw = typeof person === 'string' ? person : (person as { name?: unknown } | null)?.name
  if (typeof raw !== 'string') return
  // Two linear passes: `\s*(…)\s*` in one regex backtracks quadratically on long runs of spaces
  return (
    raw
      .replace(/<[^>]*>|\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || undefined
  )
}

/** The author, then the contributors, each name once (case-insensitive). */
export function packagePeople(
  pkg: Pick<MarketPackage, 'author' | 'contributors'> | undefined
): string[] {
  const people = new Map<string, string>()
  for (const person of [pkg?.author, ...(pkg?.contributors ?? [])]) {
    const name = personName(person)
    if (name && !people.has(name.toLowerCase())) people.set(name.toLowerCase(), name)
  }
  return [...people.values()]
}

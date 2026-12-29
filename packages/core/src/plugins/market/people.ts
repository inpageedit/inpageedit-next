import type { MarketPackage } from './schema'

/** Name of an npm person: `{ name }`, or a string such as `Name <email> (url)`. */
export function personName(person: unknown): string | undefined {
  const raw = typeof person === 'string' ? person : (person as { name?: unknown } | null)?.name
  if (typeof raw !== 'string') return
  // Each pass is linear. Do not widen to `<[^>]*>` or wrap in `\s*(…)\s*`: they backtrack
  // quadratically on long runs of `<` or spaces, and registry data is untrusted.
  return (
    raw
      .replace(/<[^<>]*>|\([^()]*\)/g, ' ')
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

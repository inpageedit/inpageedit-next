/** Parse a direct URL without reading it from the browser. The target wiki fetches it. */
export function parseUploadUrl(input: string): { url: string; suggestedName: string } | undefined {
  const value = input.trim()
  if (!/^https?:\/\//i.test(value) || /[\\\s]/.test(value)) return
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return
  }
  if (url.username || url.password || !url.hostname) return
  url.hash = ''
  const part = url.pathname.split('/').at(-1) ?? ''
  let suggestedName = ''
  try {
    const decoded = decodeURIComponent(part).trim()
    if (!/[\x00-\x1f\x7f[\]{}<>|#:/\\]/.test(decoded)) suggestedName = decoded
  } catch {
    // A usable URL does not have to encode a MediaWiki filename.
  }
  return { url: url.href, suggestedName }
}

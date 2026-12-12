/**
 * Logic-less template engine shared by i18n messages and user templates (e.g. edit summaries).
 *
 * Syntax (a Mustache subset with single braces):
 * - `{name}` / `{a.b}`   interpolation, dotted path lookup
 * - `{#x}…{/x}`          render the block when `x` is truthy
 * - `{^x}…{/x}`          render the block when `x` is falsy
 * - `\{`                 literal `{` (the only escape)
 *
 * Never evaluates code: templates come from translators and users.
 * An undefined variable renders as an empty string; the result is trimmed.
 */

type Token =
  | { type: 'text'; value: string }
  | { type: 'var'; path: string }
  | { type: 'section'; path: string; inverted: boolean; children: Token[] }

const IDENT = /^[A-Za-z_][\w.]*$/

export function parseTemplate(source: string): Token[] {
  const root: Token[] = []
  const stack: { path: string; children: Token[] }[] = [{ path: '', children: root }]
  let text = ''
  const flushText = () => {
    if (text) stack[stack.length - 1].children.push({ type: 'text', value: text })
    text = ''
  }

  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (ch === '\\' && source[i + 1] === '{') {
      text += '{'
      i += 2
      continue
    }
    if (ch === '{') {
      const end = source.indexOf('}', i + 1)
      const inner = end > i ? source.slice(i + 1, end) : ''
      const sigil = inner[0]
      const name = sigil === '#' || sigil === '^' || sigil === '/' ? inner.slice(1) : inner
      if (end > i && IDENT.test(name)) {
        flushText()
        if (sigil === '#' || sigil === '^') {
          const section: Token = {
            type: 'section',
            path: name,
            inverted: sigil === '^',
            children: [],
          }
          stack[stack.length - 1].children.push(section)
          stack.push({ path: name, children: section.children })
        } else if (sigil === '/') {
          // Close the matching open section; a stray closer is kept as text.
          if (stack.length > 1 && stack[stack.length - 1].path === name) {
            stack.pop()
          } else {
            text += source.slice(i, end + 1)
          }
        } else {
          stack[stack.length - 1].children.push({ type: 'var', path: name })
        }
        i = end + 1
        continue
      }
    }
    text += ch
    i++
  }
  flushText()
  // Unclosed sections render as if closed at the end of the template.
  return root
}

function lookup(scope: unknown, path: string): unknown {
  let cur: any = scope
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined) return undefined
    const property = Object.getOwnPropertyDescriptor(cur, part)
    if (!property || !Object.prototype.hasOwnProperty.call(property, 'value')) return undefined
    cur = property.value
  }
  return cur
}

function isTruthy(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  return !!value
}

function renderTokens(tokens: Token[], data: unknown): string {
  let out = ''
  for (const token of tokens) {
    if (token.type === 'text') {
      out += token.value
    } else if (token.type === 'var') {
      const value = lookup(data, token.path)
      out += value === undefined || value === null ? '' : String(value)
    } else {
      const pass = isTruthy(lookup(data, token.path))
      if (pass !== token.inverted) out += renderTokens(token.children, data)
    }
  }
  return out
}

export function renderTemplate(source: string, data: unknown = {}): string {
  return renderTokens(parseTemplate(source), data).trim()
}

/** Collect referenced variable paths, so forms can flag unknown variables before saving. */
export function collectTemplateVariables(source: string): string[] {
  const paths = new Set<string>()
  const walk = (tokens: Token[]) => {
    for (const t of tokens) {
      if (t.type === 'var') paths.add(t.path)
      if (t.type === 'section') {
        paths.add(t.path)
        walk(t.children)
      }
    }
  }
  walk(parseTemplate(source))
  return [...paths]
}

/**
 * Variables not covered by `allowed`. A path is allowed when it equals an allowed path
 * or extends one (`page` allows `page.title`).
 */
export function findUnknownTemplateVariables(source: string, allowed: string[]): string[] {
  return collectTemplateVariables(source).filter(
    (path) => !allowed.some((a) => path === a || path.startsWith(a + '.'))
  )
}

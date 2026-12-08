import type { ApiClient, ApiClientProvider } from '@inpageedit/engine'
import { ForeignApi, MwApi } from 'wiki-saikou/browser'

// Look fetch up per request: fexios otherwise keeps the one present at module load, which
// ignores later wrappers (dev mock, userscripts that instrument fetch).
const lateFetch: typeof fetch = (input, init) => globalThis.fetch(input, init)

/** API client of the wiki the page belongs to, identifying IPE to the server. */
export function createPageApiClient(endpoint: string, version: string): ApiClient {
  return new MwApi({
    baseURL: endpoint,
    fexiosConfigs: {
      fetch: lateFetch,
      headers: { 'x-api-user-agent': `InPageEdit-NEXT ${version}` },
    },
    throwOnApiError: true,
  })
}

/**
 * Clients for other endpoints (foreign file repos). Same-origin endpoints share the session;
 * cross-origin ones go through CORS with central-login cookies.
 */
export const browserApiClientProvider: ApiClientProvider = (endpoint) => {
  const url = new URL(endpoint, location.href)
  const config = {
    baseURL: url.toString(),
    throwOnApiError: true,
    fexiosConfigs: { fetch: lateFetch },
  }
  if (url.origin === location.origin) return new MwApi(config)
  const client = new ForeignApi(config)
  // Custom headers turn a CORS request into a preflighted one, which MediaWiki rejects.
  client.request.on('beforeRequest', (ctx) => {
    ctx.headers = client.request.mergeHeaders(ctx.headers, {
      'x-api-user-agent': null,
      'x-mw-token-name': null,
    })
  })
  return client
}

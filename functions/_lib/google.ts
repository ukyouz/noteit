// Shared by the Google sign-in functions (see README, "Staying signed in").
// The browser can't get a refresh token from Google by itself, so this server
// side holds the client secret, trades the sign-in code for one, keeps it in an
// HttpOnly cookie (page scripts never see it), and hands the page a fresh
// access token whenever it asks.

export type Env = {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** What the app may do in Drive; the same value as the page's VITE_GOOGLE_SCOPE. */
  GOOGLE_SCOPE?: string
}

export const COOKIE = 'noteit_rt'
export const STATE_COOKIE = 'noteit_oauth_state'
const YEAR = 365 * 86400

export const scopeOf = (env: Env) => env.GOOGLE_SCOPE || 'https://www.googleapis.com/auth/drive.file'
export const redirectUri = (url: URL) => `${url.origin}/api/auth/google/callback`

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

/** A cookie only these functions' paths receive, hidden from page scripts. */
export function setCookie(name: string, value: string, maxAge: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/api/auth; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
}
export const refreshCookie = (token: string) => setCookie(COOKIE, token, YEAR)
export const clearCookie = (name: string) => setCookie(name, '', 0)

export type TokenReply = { access_token?: string; expires_in?: number; refresh_token?: string; error?: string; error_description?: string }

export async function googleToken(params: Record<string, string>, env: Env): Promise<{ ok: boolean; body: TokenReply }> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID ?? '', client_secret: env.GOOGLE_CLIENT_SECRET ?? '', ...params }),
  })
  return { ok: res.ok, body: (await res.json().catch(() => ({}))) as TokenReply }
}

export const configured = (env: Env) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET

export const json = (body: unknown, status = 200, headers: Record<string, string | string[]> = {}) => {
  const h = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  for (const [k, v] of Object.entries(headers)) for (const one of [v].flat()) h.append(k, one)
  return new Response(JSON.stringify(body), { status, headers: h })
}

/** Only this app's own requests (a custom header, which other sites can't add without our permission). */
export const fromApp = (request: Request) => request.headers.get('X-Noteit') === '1'

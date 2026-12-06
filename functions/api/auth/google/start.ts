import { STATE_COOKIE, configured, redirectUri, scopeOf, setCookie, type Env } from '../../../_lib/google'

/** Sends the browser to Google's sign-in, asking for a refresh token. `?account=1` offers the account chooser. */
export const onRequestGet = ({ request, env }: { request: Request; env: Env }) => {
  if (!configured(env)) return new Response('Google sign-in is not set up on the server (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).', { status: 500 })
  const url = new URL(request.url)
  const state = crypto.randomUUID()
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  auth.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(url),
    response_type: 'code',
    scope: scopeOf(env),
    access_type: 'offline',
    include_granted_scopes: 'true',
    // Google only sends a refresh token on a consent screen.
    prompt: url.searchParams.get('account') ? 'select_account consent' : 'consent',
    state,
  }).toString()
  return new Response(null, { status: 302, headers: { Location: auth.toString(), 'Set-Cookie': setCookie(STATE_COOKIE, state, 600), 'Cache-Control': 'no-store' } })
}

import { STATE_COOKIE, clearCookie, googleToken, readCookie, redirectUri, refreshCookie, type Env } from '../../../_lib/google'

const fail = (message: string) =>
  new Response(`Google sign-in failed: ${message}\n\nGo back to the app and try again.`, {
    status: 400,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': clearCookie(STATE_COOKIE) },
  })

/** Google sends the browser back here: trade the code for tokens and keep the refresh token in a cookie. */
export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  const url = new URL(request.url)
  const error = url.searchParams.get('error')
  if (error) return error === 'access_denied' ? Response.redirect(url.origin + '/', 302) : fail(error)
  const state = url.searchParams.get('state')
  const code = url.searchParams.get('code')
  if (!code || !state || state !== readCookie(request, STATE_COOKIE)) return fail('the sign-in did not start here.')
  const { ok, body } = await googleToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(url) }, env)
  if (!ok || !body.refresh_token) return fail(body.error_description || body.error || 'Google sent no refresh token.')
  const headers = new Headers({ Location: url.origin + '/', 'Cache-Control': 'no-store' })
  headers.append('Set-Cookie', refreshCookie(body.refresh_token))
  headers.append('Set-Cookie', clearCookie(STATE_COOKIE))
  return new Response(null, { status: 302, headers })
}

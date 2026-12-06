import { COOKIE, clearCookie, configured, fromApp, googleToken, json, readCookie, refreshCookie, type Env } from '../../../_lib/google'

/** A fresh access token from the refresh token in the cookie: 401 when there's no usable sign-in. */
export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  if (!fromApp(request)) return json({ error: 'forbidden' }, 403)
  if (!configured(env)) return json({ error: 'not_configured' }, 501)
  const refresh = readCookie(request, COOKIE)
  if (!refresh) return json({ error: 'no_session' }, 401)
  const { ok, body } = await googleToken({ grant_type: 'refresh_token', refresh_token: refresh }, env)
  if (ok && body.access_token) {
    // Seen again: keep the cookie going for another year.
    return json({ access_token: body.access_token, expires_in: body.expires_in ?? 3600 }, 200, { 'Set-Cookie': refreshCookie(refresh) })
  }
  // Revoked or expired for good: forget it. Anything else (Google unreachable) may pass.
  if (body.error === 'invalid_grant') return json({ error: 'no_session' }, 401, { 'Set-Cookie': clearCookie(COOKIE) })
  return json({ error: 'unavailable' }, 502)
}

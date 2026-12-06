import { COOKIE, clearCookie, fromApp, json } from '../../../_lib/google'

/** Forgets the sign-in on this device. The grant itself stays, so signing in again skips nothing new. */
export const onRequestPost = ({ request }: { request: Request }) => {
  if (!fromApp(request)) return json({ error: 'forbidden' }, 403)
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(COOKIE) })
}

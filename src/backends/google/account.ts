import type { Account } from '../account'
import { t } from '../../i18n'

/** Who the current token belongs to. Drive's about endpoint works with any Drive scope. */
export async function fetchAccount(token: string): Promise<Account> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)',
    { headers: { Authorization: `Bearer ${token}` } },
  )
  if (!res.ok) throw new Error(t("Couldn't load your Google account ({status}).", { status: res.status }))
  const { user } = (await res.json()) as {
    user: { displayName?: string; emailAddress?: string; photoLink?: string }
  }
  const email = user.emailAddress ?? ''
  return { email, name: user.displayName || email, photoUrl: user.photoLink }
}

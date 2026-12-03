import { googleConfig, loadScript } from './config'

// Browser-only OAuth with Google Identity Services (token model). Tokens last
// about an hour and come without a refresh token, so they are renewed by asking
// GIS again with prompt: '' (no consent screen once the user has agreed).

const TOKEN_KEY = 'noteit.token'

type StoredToken = { value: string; expiresAt: number }

/**
 * Read-only Drive activity, for when notes were deleted. Asked for when the user
 * signs in (a click, so Google may show its consent screen), not on silent renewals.
 */
export const ACTIVITY_SCOPE = 'https://www.googleapis.com/auth/drive.activity.readonly'

let tokenClient: google.accounts.oauth2.TokenClient | null = null
let token: StoredToken | null = readStoredToken()
let pending: Promise<string> | null = null
// GIS fixes the callbacks at init time, so they forward to the pending request.
let onToken: ((resp: google.accounts.oauth2.TokenResponse) => void) | null = null
let onError: ((err: google.accounts.oauth2.ClientConfigError) => void) | null = null

function readStoredToken(): StoredToken | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY)
    return raw ? (JSON.parse(raw) as StoredToken) : null
  } catch {
    return null
  }
}

/** The user closed Google's popup without finishing. Not worth an error message. */
export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled.')
    this.name = 'SignInCancelled'
  }
}

export async function initAuth(): Promise<void> {
  if (tokenClient) return
  await loadScript('https://accounts.google.com/gsi/client')
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: googleConfig.clientId!,
    scope: googleConfig.scope,
    callback: (resp) => onToken?.(resp),
    error_callback: (err) => onError?.(err),
  })
}

export function hasValidToken(): boolean {
  return !!token && token.expiresAt - 60_000 > Date.now()
}

/**
 * Opens Google's sign-in popup. Call from a click handler so it isn't blocked.
 * `withActivity` also asks for ACTIVITY_SCOPE; silent renewals leave it out so
 * they never need a consent screen, and still get it once granted.
 */
export function requestToken(prompt?: '' | 'consent' | 'select_account', withActivity = false): Promise<string> {
  if (!tokenClient) return Promise.reject(new Error('Google sign-in is not ready yet.'))
  if (pending) return pending
  const client = tokenClient
  pending = new Promise<string>((resolve, reject) => {
    onToken = (resp) => {
      if (resp.error) {
        reject(new Error(resp.error_description || resp.error))
        return
      }
      token = { value: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in) * 1000 }
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token))
      resolve(token.value)
    }
    onError = (err) =>
      reject(err.type === 'popup_closed' ? new SignInCancelled() : new Error(err.message || err.type))
    client.requestAccessToken({
      ...(prompt === undefined ? {} : { prompt }),
      // Earlier grants carry over (include_granted_scopes is on by default).
      ...(withActivity ? { scope: `${googleConfig.scope} ${ACTIVITY_SCOPE}` } : {}),
    })
  }).finally(() => {
    pending = null
  })
  return pending
}

export async function getToken(): Promise<string> {
  if (hasValidToken()) return token!.value
  return requestToken('')
}

export function signOut(): void {
  if (token) google.accounts.oauth2.revoke(token.value, () => {})
  token = null
  sessionStorage.removeItem(TOKEN_KEY)
}

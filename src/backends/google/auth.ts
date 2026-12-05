import { googleConfig, loadScript } from './config'
import { t } from '../../i18n'

// Browser-only OAuth with Google Identity Services (token model). Tokens last
// about an hour and come without a refresh token, so they are renewed by asking
// GIS again with prompt: '' (no consent screen once the user has agreed).

const TOKEN_KEY = 'noteit.token'

type StoredToken = { value: string; expiresAt: number }

let tokenClient: google.accounts.oauth2.TokenClient | null = null
// Kept in localStorage so an update or relaunch doesn't sign the user out. The
// token is short-lived; the expiry is checked before every use.
let token: StoredToken | null = readStoredToken()
let pending: Promise<string> | null = null
// GIS fixes the callbacks at init time, so they forward to the pending request.
let onToken: ((resp: google.accounts.oauth2.TokenResponse) => void) | null = null
let onError: ((err: google.accounts.oauth2.ClientConfigError) => void) | null = null

function readStoredToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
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
 */
export function requestToken(prompt?: '' | 'consent' | 'select_account'): Promise<string> {
  if (!tokenClient) return Promise.reject(new Error(t('Google sign-in is not ready yet.')))
  if (pending) return pending
  const client = tokenClient
  pending = new Promise<string>((resolve, reject) => {
    onToken = (resp) => {
      if (resp.error) {
        reject(new Error(resp.error_description || resp.error))
        return
      }
      token = { value: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in) * 1000 }
      localStorage.setItem(TOKEN_KEY, JSON.stringify(token))
      resolve(token.value)
    }
    onError = (err) =>
      reject(err.type === 'popup_closed' ? new SignInCancelled() : new Error(err.message || err.type))
    client.requestAccessToken({
      ...(prompt === undefined ? {} : { prompt }),
    })
  }).finally(() => {
    pending = null
  })
  return pending
}

/**
 * At startup, no click to open a popup with: try renewing quietly. Resolves
 * false when Google needs the user to act (popup blocked, consent needed).
 */
export async function restoreSession(): Promise<boolean> {
  if (hasValidToken()) return true
  if (!token) return false // Never signed in on this device.
  try {
    await Promise.race([
      requestToken(''),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
    ])
    return true
  } catch {
    return false
  }
}

export async function getToken(): Promise<string> {
  if (hasValidToken()) return token!.value
  return requestToken('')
}

// Only forgets the token locally. Revoking would drop the user's grant and
// force the consent screen again on the next sign-in.
export function signOut(): void {
  token = null
  localStorage.removeItem(TOKEN_KEY)
}

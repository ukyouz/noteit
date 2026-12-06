import { googleConfig, loadScript } from './config'
import { create } from 'zustand'
import { t } from '../../i18n'

// Browser-only OAuth with Google Identity Services (token model). Tokens last
// about an hour and come without a refresh token, so they are renewed by asking
// GIS again with prompt: '' (no consent screen once the user has agreed).
//
// When the host runs the sign-in functions (functions/api/auth/google), that is
// replaced by Google's code flow: the server keeps a refresh token in a cookie
// and gives this page a fresh access token whenever it asks, so the user stays
// signed in across hours, relaunches and updates. Without them (the dev
// server), the popup flow above is used.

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

/** True while the token has run out and couldn't be renewed without a click: the app offers "Sign in again". */
export const useSignInNeeded = create<{ needed: boolean }>(() => ({ needed: false }))

/** The token has expired and renewing it needs the user (the popup can't open without a click). */
export class SignInNeeded extends Error {
  constructor() {
    super(t('Your Google sign-in has expired. Sign in again to keep saving.'))
    this.name = 'SignInNeeded'
  }
}

/** The user closed Google's popup without finishing. Not worth an error message. */
export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled.')
    this.name = 'SignInCancelled'
  }
}

const SERVER = '/api/auth/google'
const APP_HEADERS = { 'X-Noteit': '1' }
/** Whether the host runs the sign-in functions; unknown until the first answer. */
let serverAuth: boolean | null = null
let serverPending: Promise<StoredToken | null | 'unavailable'> | null = null

/** A fresh token from the server's refresh token: null when nobody is signed in, 'unavailable' without the functions. */
function fetchServerToken(): Promise<StoredToken | null | 'unavailable'> {
  if (serverAuth === false) return Promise.resolve('unavailable')
  serverPending ??= (async () => {
    const res = await fetch(`${SERVER}/token`, { method: 'POST', headers: APP_HEADERS, cache: 'no-store' })
    if (res.status === 401) {
      serverAuth = true
      return null
    }
    // No functions here: a missing route, or the page served in its place.
    if (res.status === 404 || res.status === 501 || !res.headers.get('Content-Type')?.includes('json')) {
      serverAuth = false
      return 'unavailable' as const
    }
    // Google or the network trouble: like being offline, the sign-in itself is fine.
    if (!res.ok) throw new TypeError('The sign-in server is unreachable.')
    const body = (await res.json()) as { access_token: string; expires_in: number }
    serverAuth = true
    token = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in) * 1000 }
    localStorage.setItem(TOKEN_KEY, JSON.stringify(token))
    useSignInNeeded.setState({ needed: false })
    return token
  })().finally(() => {
    serverPending = null
  })
  return serverPending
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
export async function requestToken(prompt?: '' | 'consent' | 'select_account'): Promise<string> {
  // Signing in (not a quiet renewal): with the server's help, go through Google's page and come back signed in.
  if (prompt !== '' && (await hasServerAuth())) {
    if (prompt !== 'select_account') {
      const kept = await fetchServerToken().catch(() => null)
      if (kept && kept !== 'unavailable') return kept.value
    }
    location.assign(`${SERVER}/start${prompt === 'select_account' ? '?account=1' : ''}`)
    return new Promise<string>(() => {}) // The page is leaving.
  }
  return requestPopupToken(prompt)
}

async function hasServerAuth(): Promise<boolean> {
  if (serverAuth === null) await fetchServerToken().catch(() => {})
  return serverAuth === true
}

function requestPopupToken(prompt?: '' | 'consent' | 'select_account'): Promise<string> {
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
      useSignInNeeded.setState({ needed: false })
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
  if (serverAuth !== false) {
    try {
      const fresh = await fetchServerToken()
      if (fresh !== 'unavailable') return !!fresh
    } catch {
      return false // Offline, or the server can't be reached.
    }
  }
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
  if (serverAuth !== false) {
    const fresh = await fetchServerToken() // Offline: throws, and the save waits on this device.
    if (fresh && fresh !== 'unavailable') return fresh.value
    if (fresh === null) {
      useSignInNeeded.setState({ needed: true })
      throw new SignInNeeded()
    }
  }
  try {
    return await requestToken('')
  } catch (e) {
    // No click behind this request, so Google's popup is usually blocked.
    useSignInNeeded.setState({ needed: true })
    throw e instanceof SignInCancelled ? e : new SignInNeeded()
  }
}

// Only forgets the token locally. Revoking would drop the user's grant and
// force the consent screen again on the next sign-in.
export function signOut(): void {
  token = null
  localStorage.removeItem(TOKEN_KEY)
  if (serverAuth) void fetch(`${SERVER}/signout`, { method: 'POST', headers: APP_HEADERS }).catch(() => {})
}

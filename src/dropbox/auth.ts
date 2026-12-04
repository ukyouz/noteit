import type { Account } from '../account'
import { dropboxConfig } from './config'

// Browser-only OAuth 2 with PKCE: no client secret. Sign-in leaves the page for
// Dropbox and comes back with ?code=…, which finishSignIn() exchanges. The
// refresh token is kept, so access tokens (about 4 hours) renew without asking.

const AUTHORIZE = 'https://www.dropbox.com/oauth2/authorize'
const TOKEN = 'https://api.dropboxapi.com/oauth2/token'
const REFRESH_KEY = 'noteit.dropbox.refresh'
const ACCESS_KEY = 'noteit.dropbox.access'
const VERIFIER_KEY = 'noteit.dropbox.verifier'

type StoredToken = { value: string; expiresAt: number }
type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; error_description?: string }

let access: StoredToken | null = read<StoredToken>(sessionStorage, ACCESS_KEY)
let refreshing: Promise<string> | null = null

function read<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

const redirectUri = () => location.origin + location.pathname

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Signed in before: a refresh token is kept on this device. */
export const isSignedIn = () => !!localStorage.getItem(REFRESH_KEY)

/** Leave for Dropbox's sign-in page; `chooseAccount` asks which account even when signed in there. */
export async function startSignIn(chooseAccount = false): Promise<void> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)))
  sessionStorage.setItem(VERIFIER_KEY, JSON.stringify({ verifier, state }))
  const params = new URLSearchParams({
    client_id: dropboxConfig.appKey!,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline',
    redirect_uri: redirectUri(),
    state,
  })
  if (chooseAccount) params.set('force_reauthentication', 'true')
  location.assign(`${AUTHORIZE}?${params}`)
}

/** The page came back from Dropbox's sign-in. */
export function isSignInReturn(): boolean {
  const params = new URLSearchParams(location.search)
  return params.has('state') && (params.has('code') || params.has('error')) && !!sessionStorage.getItem(VERIFIER_KEY)
}

function keep(data: TokenResponse) {
  access = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
  sessionStorage.setItem(ACCESS_KEY, JSON.stringify(access))
  if (data.refresh_token) localStorage.setItem(REFRESH_KEY, data.refresh_token)
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(TOKEN, { method: 'POST', body: new URLSearchParams({ client_id: dropboxConfig.appKey!, ...body }) })
  const data = (await res.json().catch(() => ({}))) as TokenResponse
  if (!res.ok) throw new Error(data.error_description || `Dropbox sign-in failed (${res.status}).`)
  return data
}

/** Exchange the ?code=… Dropbox sent back for tokens, and tidy the address. */
export async function finishSignIn(): Promise<void> {
  const params = new URLSearchParams(location.search)
  const pending = read<{ verifier: string; state: string }>(sessionStorage, VERIFIER_KEY)
  sessionStorage.removeItem(VERIFIER_KEY)
  history.replaceState(history.state, '', redirectUri() + location.hash)
  if (params.get('error')) throw new Error(params.get('error_description') || 'Dropbox sign-in was cancelled.')
  if (!pending || params.get('state') !== pending.state) throw new Error('Dropbox sign-in didn’t match. Please try again.')
  keep(
    await tokenRequest({
      code: params.get('code')!,
      grant_type: 'authorization_code',
      code_verifier: pending.verifier,
      redirect_uri: redirectUri(),
    }),
  )
}

export async function getToken(): Promise<string> {
  if (access && access.expiresAt - 60_000 > Date.now()) return access.value
  const refresh = localStorage.getItem(REFRESH_KEY)
  if (!refresh) throw new Error('Signed out of Dropbox.')
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh })
    .then((data) => {
      keep(data)
      return data.access_token
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

export async function signOut(): Promise<void> {
  const token = access?.value
  access = null
  sessionStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
  if (token)
    await fetch('https://api.dropboxapi.com/2/auth/token/revoke', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {})
}

/** Who the current token belongs to. */
export async function fetchAccount(token: string): Promise<Account> {
  const res = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Couldn't load your Dropbox account (${res.status}).`)
  const user = (await res.json()) as { email: string; name: { display_name: string }; profile_photo_url?: string }
  return { email: user.email, name: user.name.display_name || user.email, photoUrl: user.profile_photo_url }
}

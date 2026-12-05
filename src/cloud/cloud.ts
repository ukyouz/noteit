import type { Account } from './account'
import * as dropbox from './dropbox/auth'
import { hasDropbox } from './dropbox/config'
import { fetchAccount as fetchGoogleAccount } from './google/account'
import * as google from './google/auth'
import { hasGoogle } from './google/config'
import { createDropboxStore } from '../storage/dropboxStore'
import { createDriveStore } from '../storage/driveStore'
import type { NoteStore } from '../storage/types'

// The cloud services a workspace can live in, behind one shape.

export type CloudSource = 'googleDrive' | 'dropbox'

export type CloudProvider = {
  /** Shown to the user: "Google Drive", "Dropbox". */
  label: string
  configured: boolean
  store: NoteStore
  /** The workspace opened (and made, if missing) when an account has none saved. */
  defaultWorkspace: string
  /** What a purged .trash item goes to, for the settings and trash texts. */
  ownTrash: string
  getToken: () => Promise<string>
  fetchAccount: (token: string) => Promise<Account>
  /** Signed in on this device, so the account opens without asking. */
  hasSession: () => boolean
  /** Ask the user to sign in. Dropbox leaves the page and comes back signed in. */
  signIn: () => Promise<void>
  /** Sign in again, choosing the account. */
  chooseAccount: () => Promise<void>
  signOut: () => Promise<void>
}

export const providers: Record<CloudSource, CloudProvider> = {
  googleDrive: {
    label: 'Google Drive',
    configured: hasGoogle,
    store: createDriveStore(google.getToken),
    defaultWorkspace: 'noteit',
    ownTrash: 'Google Drive’s trash',
    getToken: google.getToken,
    fetchAccount: fetchGoogleAccount,
    hasSession: google.hasValidToken,
    signIn: async () => {
      await google.initAuth()
      await google.requestToken()
    },
    chooseAccount: async () => {
      await google.requestToken('select_account')
    },
    signOut: async () => google.signOut(),
  },
  dropbox: {
    label: 'Dropbox',
    configured: hasDropbox,
    store: createDropboxStore(dropbox.getToken),
    defaultWorkspace: 'Main Workspace',
    ownTrash: 'Dropbox’s deleted files',
    getToken: dropbox.getToken,
    fetchAccount: dropbox.fetchAccount,
    hasSession: dropbox.isSignedIn,
    // The page is leaving, so these never resolve.
    signIn: () => dropbox.startSignIn().then(() => new Promise<never>(() => {})),
    chooseAccount: () => dropbox.startSignIn(true).then(() => new Promise<never>(() => {})),
    signOut: dropbox.signOut,
  },
}

export const cloudSources = (Object.keys(providers) as CloudSource[]).filter((s) => providers[s].configured)

/** No cloud service configured: run against the in-memory demo store. */
export const isDemoMode = cloudSources.length === 0

export const isCloud = (source: string): source is CloudSource => source in providers

const PROVIDER_KEY = 'noteit.provider'

/** The cloud service used last on this device, or the first one configured. */
export function lastCloud(): CloudSource | undefined {
  const kept = localStorage.getItem(PROVIDER_KEY) as CloudSource | null
  return kept && cloudSources.includes(kept) ? kept : cloudSources[0]
}

export const rememberCloud = (source: CloudSource) => localStorage.setItem(PROVIDER_KEY, source)

export const dropboxConfig = {
  appKey: import.meta.env.VITE_DROPBOX_APP_KEY as string | undefined,
}

/** A Dropbox app key is configured, so "Sign in with Dropbox" is offered. */
export const hasDropbox = !!dropboxConfig.appKey

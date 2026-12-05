declare const __APP_RELEASE__: string
declare const __APP_VERSION__: string
declare const __BUILD_TIME__: string

/** The release number from package.json, e.g. 1.2.0. */
export const APP_RELEASE = __APP_RELEASE__
/** The commit this copy of the app was built from ('dev' on the dev server). */
export const APP_VERSION = __APP_VERSION__
/** When this copy was built, as an ISO time; empty on the dev server. */
export const BUILD_TIME = __BUILD_TIME__

export type UpdateCheck = 'latest' | 'ready' | 'offline'

/**
 * Ask the server which build is live. If it is newer than this one, have the
 * service worker fetch it, so a reload opens the new version.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  let live: string
  try {
    const res = await fetch('/version.json', { cache: 'no-store' })
    if (!res.ok) return 'offline'
    live = ((await res.json()) as { version: string }).version
  } catch {
    return 'offline'
  }
  if (live === APP_VERSION) return 'latest'
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) {
    await reg.update().catch(() => {})
    const worker = reg.installing ?? reg.waiting
    // The new worker takes over by itself (skipWaiting); wait until it has.
    if (worker && worker.state !== 'activated')
      await new Promise<void>((done) =>
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated' || worker.state === 'redundant') done()
        }),
      )
  }
  return 'ready'
}

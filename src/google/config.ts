export const googleConfig = {
  clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined,
  apiKey: import.meta.env.VITE_GOOGLE_API_KEY as string | undefined,
  /** Cloud project number. Lets the Picker grant drive.file access to what the user picks. */
  appId: import.meta.env.VITE_GOOGLE_APP_ID as string | undefined,
  scope:
    (import.meta.env.VITE_GOOGLE_SCOPE as string | undefined) ||
    'https://www.googleapis.com/auth/drive.file',
}

/** A Google client ID is configured, so "Sign in with Google" is offered. */
export const hasGoogle = !!googleConfig.clientId

const scriptCache = new Map<string, Promise<void>>()

export function loadScript(src: string): Promise<void> {
  let p = scriptCache.get(src)
  if (!p) {
    p = new Promise((resolve, reject) => {
      const el = document.createElement('script')
      el.src = src
      el.async = true
      el.onload = () => resolve()
      el.onerror = () => reject(new Error(`Couldn't load ${src}`))
      document.head.appendChild(el)
    })
    scriptCache.set(src, p)
  }
  return p
}

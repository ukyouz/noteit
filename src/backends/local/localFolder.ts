// Opening a folder on this computer as the workspace, through the browser's
// File System Access API (Chromium browsers only).

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission(d: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(d: { mode: 'readwrite' }): Promise<PermissionState>
}
type PickerWindow = Window & { showDirectoryPicker(o: { mode: 'readwrite'; id?: string }): Promise<FileSystemDirectoryHandle> }

export const supportsLocalFolders = typeof window !== 'undefined' && 'showDirectoryPicker' in window

/** Ask the user for a folder. Resolves null if they cancel. */
export async function pickLocalFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await (window as unknown as PickerWindow).showDirectoryPicker({ mode: 'readwrite', id: 'noteit' })
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null
    throw e
  }
}

/**
 * Whether the app may read and write `handle`. With `ask`, asks the user when
 * the browser wants to (which only works from a click).
 */
export async function hasPermission(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const h = handle as PermissionHandle
  if (typeof h.queryPermission !== 'function') return true
  const state = await h.queryPermission({ mode: 'readwrite' })
  if (state === 'granted') return true
  if (!ask || state === 'denied') return false
  return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'
}

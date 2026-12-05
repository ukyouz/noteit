import { type SetState } from './shared'

export type UiSlice = {
  error: string | null
  /** Something the user should know that isn't an error, such as a name changed to avoid a clash. */
  notice: string | null
  /** The note the address names, by its path, while it's found and opened (on first load, back or forward). */
  pendingNote: string[] | null
  sidebarOpen: boolean

  setSidebarOpen: (open: boolean) => void
  dismissError: () => void
  dismissNotice: () => void
}

export function createUiSlice(set: SetState): UiSlice {
  return {
    error: null,
    notice: null,
    pendingNote: null,
    sidebarOpen: false,
    setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
    dismissError: () => set({ error: null }),
    dismissNotice: () => set({ notice: null }),
  }
}

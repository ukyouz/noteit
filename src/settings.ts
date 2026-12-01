import { create } from 'zustand'

const AUTO_SAVE_KEY = 'noteit.autoSave'

type Settings = {
  /**
   * Save while typing. Off by default: notes then save on Cmd/Ctrl+S, the
   * Save button (which also leaves edit mode), or when leaving the note.
   */
  autoSave: boolean
  setAutoSave: (on: boolean) => void
}

export const useSettings = create<Settings>((set) => ({
  autoSave: localStorage.getItem(AUTO_SAVE_KEY) === 'on',
  setAutoSave(autoSave) {
    if (autoSave) localStorage.setItem(AUTO_SAVE_KEY, 'on')
    else localStorage.removeItem(AUTO_SAVE_KEY)
    set({ autoSave })
  },
}))

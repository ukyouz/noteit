import { create } from 'zustand'

const AUTO_SAVE_KEY = 'noteit.autoSave'
const EDITOR_STYLE_KEY = 'noteit.editorStyle'

/**
 * toolbar: a fixed formatting bar above the note.
 * blocks: Notion-like editing, with "/" commands, a menu over selected text
 * and drag handles to move blocks.
 */
export type EditorStyle = 'toolbar' | 'blocks'

type Settings = {
  /**
   * Save while typing. Off by default: notes then save on Cmd/Ctrl+S, the
   * Save button (which also leaves edit mode), or when leaving the note.
   */
  autoSave: boolean
  setAutoSave: (on: boolean) => void
  editorStyle: EditorStyle
  setEditorStyle: (style: EditorStyle) => void
}

export const useSettings = create<Settings>((set) => ({
  autoSave: localStorage.getItem(AUTO_SAVE_KEY) === 'on',
  setAutoSave(autoSave) {
    if (autoSave) localStorage.setItem(AUTO_SAVE_KEY, 'on')
    else localStorage.removeItem(AUTO_SAVE_KEY)
    set({ autoSave })
  },
  editorStyle: localStorage.getItem(EDITOR_STYLE_KEY) === 'blocks' ? 'blocks' : 'toolbar',
  setEditorStyle(editorStyle) {
    if (editorStyle === 'blocks') localStorage.setItem(EDITOR_STYLE_KEY, 'blocks')
    else localStorage.removeItem(EDITOR_STYLE_KEY)
    set({ editorStyle })
  },
}))

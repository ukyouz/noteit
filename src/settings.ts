import { create } from 'zustand'

const AUTO_SAVE_KEY = 'noteit.autoSave'
const EDITOR_STYLE_KEY = 'noteit.editorStyle'
const SIDEBAR_WIDTH_KEY = 'noteit.sidebarWidth'
const ATTACHMENTS_BY_MONTH_KEY = 'noteit.attachmentsByMonth'
const FULL_WIDTH_KEY = 'noteit.fullWidth'

export const SIDEBAR_MIN_WIDTH = 180
export const SIDEBAR_MAX_WIDTH = 520
export const SIDEBAR_DEFAULT_WIDTH = 256

export function clampSidebarWidth(width: number) {
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width)))
}

function loadSidebarWidth() {
  const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY))
  return stored ? clampSidebarWidth(stored) : SIDEBAR_DEFAULT_WIDTH
}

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
  /** Desktop sidebar width in px, set by dragging its edge. */
  sidebarWidth: number
  setSidebarWidth: (width: number) => void
  /** Put new uploads in attachments/YYYY/MM/ instead of straight in attachments/. On by default. */
  attachmentsByMonth: boolean
  setAttachmentsByMonth: (on: boolean) => void
  /** Show notes across all the room beside the sidebar, not in a column sized for reading. Off by default. */
  fullWidth: boolean
  setFullWidth: (on: boolean) => void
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
  sidebarWidth: loadSidebarWidth(),
  setSidebarWidth(width) {
    const sidebarWidth = clampSidebarWidth(width)
    if (sidebarWidth === SIDEBAR_DEFAULT_WIDTH) localStorage.removeItem(SIDEBAR_WIDTH_KEY)
    else localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth))
    set({ sidebarWidth })
  },
  attachmentsByMonth: localStorage.getItem(ATTACHMENTS_BY_MONTH_KEY) !== 'off',
  setAttachmentsByMonth(attachmentsByMonth) {
    if (attachmentsByMonth) localStorage.removeItem(ATTACHMENTS_BY_MONTH_KEY)
    else localStorage.setItem(ATTACHMENTS_BY_MONTH_KEY, 'off')
    set({ attachmentsByMonth })
  },
  fullWidth: localStorage.getItem(FULL_WIDTH_KEY) === 'on',
  setFullWidth(fullWidth) {
    if (fullWidth) localStorage.setItem(FULL_WIDTH_KEY, 'on')
    else localStorage.removeItem(FULL_WIDTH_KEY)
    set({ fullWidth })
  },
}))

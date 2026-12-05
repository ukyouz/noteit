import { create } from 'zustand'

const AUTO_SAVE_KEY = 'noteit.autoSave'
const EDITOR_STYLE_KEY = 'noteit.editorStyle'
const SIDEBAR_WIDTH_KEY = 'noteit.sidebarWidth'
const ATTACHMENTS_BY_MONTH_KEY = 'noteit.attachmentsByMonth'
const FULL_WIDTH_KEY = 'noteit.fullWidth'
const PANEL_WIDTH_KEY = 'noteit.panelWidth'
const PANEL_OPEN_KEY = 'noteit.panelOpen'
const TAG_PANEL_WIDTH_KEY = 'noteit.tagPanelWidth'
const INFO_OPEN_KEY = 'noteit.infoOpen'
const SIDE_DIFF_KEY = 'noteit.sideBySideDiff'
const SHOW_UNCHANGED_KEY = 'noteit.showUnchanged'
const TOC_OPEN_KEY = 'noteit.tocOpen'
const TOC_WIDTH_KEY = 'noteit.tocWidth'
const TRASH_DAYS_KEY = 'noteit.trashDays'
const TOC_DEPTH_KEY = 'noteit.tocDepth'
const NAV_POSITION_KEY = 'noteit.navPosition'
const SIDEBAR_HIDDEN_KEY = 'noteit.sidebarHidden'
const ATTACHMENT_VIEW_KEY = 'noteit.attachmentView'
const ATTACHMENT_FOLDERS_KEY = 'noteit.attachmentFolders'

/** The deepest heading level the table of contents lists: H1 to H6. */
export const TOC_DEPTH_CHOICES = [1, 2, 3, 4, 5, 6] as const
export type TocDepth = (typeof TOC_DEPTH_CHOICES)[number]
export const TOC_DEPTH_DEFAULT: TocDepth = 3

function toTocDepth(value: unknown): TocDepth {
  return TOC_DEPTH_CHOICES.find((d) => String(d) === String(value)) ?? TOC_DEPTH_DEFAULT
}

/** How long deleted notes may stay in .trash, in days; 0 keeps them until deleted by hand. */
export const TRASH_DAYS_CHOICES = [7, 14, 30, 0] as const
export type TrashDays = (typeof TRASH_DAYS_CHOICES)[number]
export const TRASH_DAYS_DEFAULT: TrashDays = 30

/** A stored choice, or the default for anything else (nothing stored, an old free-typed number). */
function toTrashDays(value: unknown): TrashDays {
  return TRASH_DAYS_CHOICES.find((d) => String(d) === String(value)) ?? TRASH_DAYS_DEFAULT
}

export const PANEL_MIN_WIDTH = 200
export const PANEL_MAX_WIDTH = 560
export const PANEL_DEFAULT_WIDTH = 288
/** Tag notes hold the fields editor, so their panel starts wider. */
export const TAG_PANEL_DEFAULT_WIDTH = 400

export const TOC_MIN_WIDTH = 160
export const TOC_MAX_WIDTH = 400
export const TOC_DEFAULT_WIDTH = 224

const clampTocWidth = (width: number) => Math.round(Math.min(TOC_MAX_WIDTH, Math.max(TOC_MIN_WIDTH, width)))
const clampPanelWidth = (width: number) => Math.round(Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, width)))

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

/**
 * Where the site navbar sits.
 * top: at the top, scrolling away with the note (the note's name bar stays).
 * fixedTop: always at the top.
 * bottom: always at the bottom.
 */
export type NavPosition = 'top' | 'fixedTop' | 'bottom'
const toNavPosition = (value: unknown): NavPosition =>
  // 'floating' was the scrolling top's earlier name.
  value === 'top' || value === 'floating' ? 'top' : value === 'bottom' ? 'bottom' : 'fixedTop'

type Settings = {
  /**
   * Save while typing. Off by default: notes then save on Cmd/Ctrl+S, the
   * Save button (which also leaves edit mode), or when leaving the note.
   */
  autoSave: boolean
  setAutoSave: (on: boolean) => void
  editorStyle: EditorStyle
  setEditorStyle: (style: EditorStyle) => void
  navPosition: NavPosition
  setNavPosition: (position: NavPosition) => void
  /** Desktop sidebar width in px, set by dragging its edge. */
  sidebarWidth: number
  setSidebarWidth: (width: number) => void
  /** Hide the sidebar on wide windows (closed with the navbar's toggle). Shown by default. */
  sidebarHidden: boolean
  setSidebarHidden: (hidden: boolean) => void
  /** How the attachment browser lays out files: image thumbnails or a table. */
  attachmentView: 'grid' | 'table'
  setAttachmentView: (view: 'grid' | 'table') => void
  /** Whether the attachment browser groups files in their folders (a tree) or lists them all together. */
  attachmentFolders: boolean
  setAttachmentFolders: (folders: boolean) => void
  /** Put new uploads in attachments/YYYY/MM/ instead of straight in attachments/. On by default. */
  attachmentsByMonth: boolean
  setAttachmentsByMonth: (on: boolean) => void
  /** Show notes across all the room beside the sidebar, not in a column sized for reading. Off by default. */
  fullWidth: boolean
  setFullWidth: (on: boolean) => void
  /** Show the panel of tags and attributes beside (or above) the note. On by default. */
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
  /** Width in px of that panel beside the note, set by dragging its edge. */
  panelWidth: number
  setPanelWidth: (width: number) => void
  /** Width in px of that panel beside a tag note, kept apart from other notes'. */
  tagPanelWidth: number
  setTagPanelWidth: (width: number) => void
  /** Show the note's info (created and modified times) at the bottom of the panel. Folded by default. */
  infoOpen: boolean
  setInfoOpen: (open: boolean) => void
  /** Show a version's changes in two columns (before, after) instead of one. Off by default. */
  sideBySideDiff: boolean
  setSideBySideDiff: (on: boolean) => void
  /** Show every unchanged line in a diff instead of folding runs away from the changes. Off by default. */
  showUnchanged: boolean
  setShowUnchanged: (on: boolean) => void
  /** Show the table of contents in a column left of the note (wide windows). On by default. */
  tocOpen: boolean
  setTocOpen: (open: boolean) => void
  /** Width in px of that column, set by dragging its edge. */
  tocWidth: number
  setTocWidth: (width: number) => void
  /** The deepest heading level the table of contents lists. H3 by default. */
  tocDepth: TocDepth
  setTocDepth: (depth: TocDepth) => void
  /** On narrow windows the table of contents floats over the note instead; not kept between visits. */
  tocFloating: boolean
  setTocFloating: (open: boolean) => void
  /** On narrow windows the tags and attributes float over the note; not kept between visits. */
  panelFloating: boolean
  setPanelFloating: (open: boolean) => void
  /**
   * Days a deleted note stays in the workspace's .trash folder before it goes
   * to Drive's own trash (deleted for good in a local folder), checked when
   * the workspace opens: 7, 14 or 30 (the default), or 0 to keep it always.
   */
  trashDays: TrashDays
  setTrashDays: (days: TrashDays) => void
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
  navPosition: toNavPosition(localStorage.getItem(NAV_POSITION_KEY)),
  setNavPosition(navPosition) {
    if (navPosition === 'fixedTop') localStorage.removeItem(NAV_POSITION_KEY)
    else localStorage.setItem(NAV_POSITION_KEY, navPosition)
    set({ navPosition })
  },
  sidebarWidth: loadSidebarWidth(),
  setSidebarWidth(width) {
    const sidebarWidth = clampSidebarWidth(width)
    if (sidebarWidth === SIDEBAR_DEFAULT_WIDTH) localStorage.removeItem(SIDEBAR_WIDTH_KEY)
    else localStorage.setItem(SIDEBAR_WIDTH_KEY, String(sidebarWidth))
    set({ sidebarWidth })
  },
  sidebarHidden: localStorage.getItem(SIDEBAR_HIDDEN_KEY) === 'on',
  setSidebarHidden(sidebarHidden) {
    if (sidebarHidden) localStorage.setItem(SIDEBAR_HIDDEN_KEY, 'on')
    else localStorage.removeItem(SIDEBAR_HIDDEN_KEY)
    set({ sidebarHidden })
  },
  attachmentView: localStorage.getItem(ATTACHMENT_VIEW_KEY) === 'table' ? 'table' : 'grid',
  setAttachmentView(attachmentView) {
    if (attachmentView === 'table') localStorage.setItem(ATTACHMENT_VIEW_KEY, 'table')
    else localStorage.removeItem(ATTACHMENT_VIEW_KEY)
    set({ attachmentView })
  },
  attachmentFolders: localStorage.getItem(ATTACHMENT_FOLDERS_KEY) === 'on',
  setAttachmentFolders(attachmentFolders) {
    if (attachmentFolders) localStorage.setItem(ATTACHMENT_FOLDERS_KEY, 'on')
    else localStorage.removeItem(ATTACHMENT_FOLDERS_KEY)
    set({ attachmentFolders })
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
  infoOpen: localStorage.getItem(INFO_OPEN_KEY) === 'on',
  setInfoOpen(infoOpen) {
    if (infoOpen) localStorage.setItem(INFO_OPEN_KEY, 'on')
    else localStorage.removeItem(INFO_OPEN_KEY)
    set({ infoOpen })
  },
  sideBySideDiff: localStorage.getItem(SIDE_DIFF_KEY) === 'on',
  setSideBySideDiff(sideBySideDiff) {
    if (sideBySideDiff) localStorage.setItem(SIDE_DIFF_KEY, 'on')
    else localStorage.removeItem(SIDE_DIFF_KEY)
    set({ sideBySideDiff })
  },
  showUnchanged: localStorage.getItem(SHOW_UNCHANGED_KEY) === 'on',
  setShowUnchanged(showUnchanged) {
    if (showUnchanged) localStorage.setItem(SHOW_UNCHANGED_KEY, 'on')
    else localStorage.removeItem(SHOW_UNCHANGED_KEY)
    set({ showUnchanged })
  },
  tocOpen: localStorage.getItem(TOC_OPEN_KEY) !== 'off',
  setTocOpen(tocOpen) {
    if (tocOpen) localStorage.removeItem(TOC_OPEN_KEY)
    else localStorage.setItem(TOC_OPEN_KEY, 'off')
    set({ tocOpen })
  },
  tocWidth: clampTocWidth(Number(localStorage.getItem(TOC_WIDTH_KEY)) || TOC_DEFAULT_WIDTH),
  setTocWidth(width) {
    const tocWidth = clampTocWidth(width)
    if (tocWidth === TOC_DEFAULT_WIDTH) localStorage.removeItem(TOC_WIDTH_KEY)
    else localStorage.setItem(TOC_WIDTH_KEY, String(tocWidth))
    set({ tocWidth })
  },
  tocDepth: toTocDepth(localStorage.getItem(TOC_DEPTH_KEY)),
  setTocDepth(depth) {
    const tocDepth = toTocDepth(depth)
    if (tocDepth === TOC_DEPTH_DEFAULT) localStorage.removeItem(TOC_DEPTH_KEY)
    else localStorage.setItem(TOC_DEPTH_KEY, String(tocDepth))
    set({ tocDepth })
  },
  tocFloating: false,
  setTocFloating(tocFloating) {
    set({ tocFloating })
  },
  panelFloating: false,
  setPanelFloating(panelFloating) {
    set({ panelFloating })
  },
  trashDays: toTrashDays(localStorage.getItem(TRASH_DAYS_KEY)),
  setTrashDays(days) {
    const trashDays = toTrashDays(days)
    if (trashDays === TRASH_DAYS_DEFAULT) localStorage.removeItem(TRASH_DAYS_KEY)
    else localStorage.setItem(TRASH_DAYS_KEY, String(trashDays))
    set({ trashDays })
  },
  panelOpen: localStorage.getItem(PANEL_OPEN_KEY) !== 'off',
  setPanelOpen(panelOpen) {
    if (panelOpen) localStorage.removeItem(PANEL_OPEN_KEY)
    else localStorage.setItem(PANEL_OPEN_KEY, 'off')
    set({ panelOpen })
  },
  panelWidth: clampPanelWidth(Number(localStorage.getItem(PANEL_WIDTH_KEY)) || PANEL_DEFAULT_WIDTH),
  setPanelWidth(width) {
    const panelWidth = clampPanelWidth(width)
    if (panelWidth === PANEL_DEFAULT_WIDTH) localStorage.removeItem(PANEL_WIDTH_KEY)
    else localStorage.setItem(PANEL_WIDTH_KEY, String(panelWidth))
    set({ panelWidth })
  },
  tagPanelWidth: clampPanelWidth(Number(localStorage.getItem(TAG_PANEL_WIDTH_KEY)) || TAG_PANEL_DEFAULT_WIDTH),
  setTagPanelWidth(width) {
    const tagPanelWidth = clampPanelWidth(width)
    if (tagPanelWidth === TAG_PANEL_DEFAULT_WIDTH) localStorage.removeItem(TAG_PANEL_WIDTH_KEY)
    else localStorage.setItem(TAG_PANEL_WIDTH_KEY, String(tagPanelWidth))
    set({ tagPanelWidth })
  },
}))

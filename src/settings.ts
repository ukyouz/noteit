import { create } from 'zustand'

const AUTO_SAVE_KEY = 'noteit.autoSave'
const AUTO_UPDATE_KEY = 'noteit.autoUpdateCheck'
const EDITOR_STYLE_KEY = 'noteit.editorStyle'
const SIDEBAR_WIDTH_KEY = 'noteit.sidebarWidth'
const ATTACHMENTS_BY_MONTH_KEY = 'noteit.attachmentsByMonth'
const FULL_WIDTH_KEY = 'noteit.fullWidth'
const PANEL_WIDTH_KEY = 'noteit.panelWidth'
const PANEL_OPEN_KEY = 'noteit.panelOpen'
const TAG_PANEL_WIDTH_KEY = 'noteit.tagPanelWidth'
const INFO_OPEN_KEY = 'noteit.infoOpen'
const SIDE_DIFF_KEY = 'noteit.sideBySideDiff'
const SIDE_BY_SIDE_KEY = 'noteit.sideBySide'
const PLAIN_TEXT_KEY = 'noteit.plainText'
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
  /** Look for a newer version when the app opens and now and then (on by default); off leaves it to the manual check. */
  autoUpdateCheck: boolean
  setAutoUpdateCheck: (on: boolean) => void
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
  /** While editing, show the markdown text beside the formatted note. Kept on this device; off by default. */
  sideBySide: boolean
  setSideBySide: (on: boolean) => void
  /** Edit notes as markdown text (plaintext mode). Kept on this device; off by default. */
  plainText: boolean
  setPlainText: (on: boolean) => void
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

/** Keep a setting in localStorage: the default as nothing, anything else as text. */
function keep<T>(key: string, value: T, fallback: T, text: (value: T) => string = String) {
  if (value === fallback) localStorage.removeItem(key)
  else localStorage.setItem(key, text(value))
}

/** A switch is stored as 'on' or 'off', whichever isn't its default. */
const flag = (on: boolean) => (on ? 'on' : 'off')

function loadFlag(key: string, fallback: boolean) {
  const stored = localStorage.getItem(key)
  return stored === 'on' ? true : stored === 'off' ? false : fallback
}

export const useSettings = create<Settings>((set) => ({
  autoSave: loadFlag(AUTO_SAVE_KEY, false),
  setAutoSave(autoSave) {
    keep(AUTO_SAVE_KEY, autoSave, false, flag)
    set({ autoSave })
  },
  autoUpdateCheck: loadFlag(AUTO_UPDATE_KEY, true),
  setAutoUpdateCheck(autoUpdateCheck) {
    keep(AUTO_UPDATE_KEY, autoUpdateCheck, true, flag)
    set({ autoUpdateCheck })
  },
  editorStyle: localStorage.getItem(EDITOR_STYLE_KEY) === 'blocks' ? 'blocks' : 'toolbar',
  setEditorStyle(editorStyle) {
    keep(EDITOR_STYLE_KEY, editorStyle, 'toolbar')
    set({ editorStyle })
  },
  navPosition: toNavPosition(localStorage.getItem(NAV_POSITION_KEY)),
  setNavPosition(navPosition) {
    keep(NAV_POSITION_KEY, navPosition, 'fixedTop')
    set({ navPosition })
  },
  sidebarWidth: loadSidebarWidth(),
  setSidebarWidth(width) {
    const sidebarWidth = clampSidebarWidth(width)
    keep(SIDEBAR_WIDTH_KEY, sidebarWidth, SIDEBAR_DEFAULT_WIDTH)
    set({ sidebarWidth })
  },
  sidebarHidden: loadFlag(SIDEBAR_HIDDEN_KEY, false),
  setSidebarHidden(sidebarHidden) {
    keep(SIDEBAR_HIDDEN_KEY, sidebarHidden, false, flag)
    set({ sidebarHidden })
  },
  attachmentView: localStorage.getItem(ATTACHMENT_VIEW_KEY) === 'table' ? 'table' : 'grid',
  setAttachmentView(attachmentView) {
    keep(ATTACHMENT_VIEW_KEY, attachmentView, 'grid')
    set({ attachmentView })
  },
  attachmentFolders: loadFlag(ATTACHMENT_FOLDERS_KEY, false),
  setAttachmentFolders(attachmentFolders) {
    keep(ATTACHMENT_FOLDERS_KEY, attachmentFolders, false, flag)
    set({ attachmentFolders })
  },
  attachmentsByMonth: loadFlag(ATTACHMENTS_BY_MONTH_KEY, true),
  setAttachmentsByMonth(attachmentsByMonth) {
    keep(ATTACHMENTS_BY_MONTH_KEY, attachmentsByMonth, true, flag)
    set({ attachmentsByMonth })
  },
  fullWidth: loadFlag(FULL_WIDTH_KEY, false),
  setFullWidth(fullWidth) {
    keep(FULL_WIDTH_KEY, fullWidth, false, flag)
    set({ fullWidth })
  },
  sideBySide: loadFlag(SIDE_BY_SIDE_KEY, false),
  setSideBySide(sideBySide) {
    keep(SIDE_BY_SIDE_KEY, sideBySide, false, flag)
    set({ sideBySide })
  },
  plainText: loadFlag(PLAIN_TEXT_KEY, false),
  setPlainText(plainText) {
    keep(PLAIN_TEXT_KEY, plainText, false, flag)
    set({ plainText })
  },
  infoOpen: loadFlag(INFO_OPEN_KEY, false),
  setInfoOpen(infoOpen) {
    keep(INFO_OPEN_KEY, infoOpen, false, flag)
    set({ infoOpen })
  },
  sideBySideDiff: loadFlag(SIDE_DIFF_KEY, false),
  setSideBySideDiff(sideBySideDiff) {
    keep(SIDE_DIFF_KEY, sideBySideDiff, false, flag)
    set({ sideBySideDiff })
  },
  showUnchanged: loadFlag(SHOW_UNCHANGED_KEY, false),
  setShowUnchanged(showUnchanged) {
    keep(SHOW_UNCHANGED_KEY, showUnchanged, false, flag)
    set({ showUnchanged })
  },
  tocOpen: loadFlag(TOC_OPEN_KEY, true),
  setTocOpen(tocOpen) {
    keep(TOC_OPEN_KEY, tocOpen, true, flag)
    set({ tocOpen })
  },
  tocWidth: clampTocWidth(Number(localStorage.getItem(TOC_WIDTH_KEY)) || TOC_DEFAULT_WIDTH),
  setTocWidth(width) {
    const tocWidth = clampTocWidth(width)
    keep(TOC_WIDTH_KEY, tocWidth, TOC_DEFAULT_WIDTH)
    set({ tocWidth })
  },
  tocDepth: toTocDepth(localStorage.getItem(TOC_DEPTH_KEY)),
  setTocDepth(depth) {
    const tocDepth = toTocDepth(depth)
    keep(TOC_DEPTH_KEY, tocDepth, TOC_DEPTH_DEFAULT)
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
    keep(TRASH_DAYS_KEY, trashDays, TRASH_DAYS_DEFAULT)
    set({ trashDays })
  },
  panelOpen: loadFlag(PANEL_OPEN_KEY, true),
  setPanelOpen(panelOpen) {
    keep(PANEL_OPEN_KEY, panelOpen, true, flag)
    set({ panelOpen })
  },
  panelWidth: clampPanelWidth(Number(localStorage.getItem(PANEL_WIDTH_KEY)) || PANEL_DEFAULT_WIDTH),
  setPanelWidth(width) {
    const panelWidth = clampPanelWidth(width)
    keep(PANEL_WIDTH_KEY, panelWidth, PANEL_DEFAULT_WIDTH)
    set({ panelWidth })
  },
  tagPanelWidth: clampPanelWidth(Number(localStorage.getItem(TAG_PANEL_WIDTH_KEY)) || TAG_PANEL_DEFAULT_WIDTH),
  setTagPanelWidth(width) {
    const tagPanelWidth = clampPanelWidth(width)
    keep(TAG_PANEL_WIDTH_KEY, tagPanelWidth, TAG_PANEL_DEFAULT_WIDTH)
    set({ tagPanelWidth })
  },
}))

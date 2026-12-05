import {
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  ChevronRight,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Tag,
  Trash2,
  type LucideIcon,
  Paperclip,
  X,
} from 'lucide-react'
import { closeButton } from './barStyles'
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode, useId, type MouseEvent as ReactMouseEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { usePins, type PinnedItem } from '../pins'
import { TrashButton } from './Trash'
import { browseAttachments } from './attachments'
import { loadFolderOnce, TAGS_DIR, TEMP_PREFIX, useApp } from '../state'
import type { DriveItem } from '../storage/types'
import { t, useT } from '../i18n'
import { useWide } from '../useWide'

/** Very small screens, where the name form is a prompt instead of a row in the tree. */
const TINY = '(max-width: 399.98px)'

type Creating = { parentId: string; kind: 'note' | 'folder' }
/** The open context menu: where it is and the row it's for (null: the empty space, i.e. the top level). */
type Menu = { x: number; y: number; id: string | null }

// Sidebar-only UI state: the active folder, the name form being shown, and
// drag and drop.
const useSidebarUi = create<{
  /** Folder last clicked; cleared when a note is opened. */
  activeFolderId: string | null
  creating: Creating | null
  dragId: string | null
  overId: string | null
  menu: Menu | null
  /** The row whose actions show in a sheet from the bottom (the swiped row's "…"). */
  sheetId: string | null
  setSheet: (id: string | null) => void
  /** The row swiped open to show its actions (phones). */
  swipedId: string | null
  setSwiped: (id: string | null) => void
  setActiveFolder: (id: string | null) => void
  setCreating: (c: Creating | null) => void
  setDrag: (dragId: string | null) => void
  setOver: (overId: string | null) => void
  setMenu: (menu: Menu | null) => void
}>((set) => ({
  activeFolderId: null,
  creating: null,
  dragId: null,
  overId: null,
  menu: null,
  setMenu: (menu) => set({ menu }),
  sheetId: null,
  setSheet: (sheetId) => set({ sheetId }),
  swipedId: null,
  setSwiped: (swipedId) => set({ swipedId }),
  setActiveFolder: (activeFolderId) => set({ activeFolderId }),
  setCreating: (creating) => set({ creating }),
  setDrag: (dragId) => set({ dragId, overId: null }),
  setOver: (overId) => {
    // One drop target shows at a time: a folder takes over from the Pinned area's line.
    if (overId !== null) usePinDrop.getState().set(undefined)
    set({ overId })
  },
}))

type SortBy = 'name' | 'modified' | 'created'
type SortPrefs = { by: SortBy; foldersFirst: boolean }
const SORT_KEY = 'noteit:sort'

function loadSort(): SortPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_KEY) ?? '{}') as Partial<SortPrefs>
    return { by: saved.by ?? 'name', foldersFirst: saved.foldersFirst ?? true }
  } catch {
    return { by: 'name', foldersFirst: true }
  }
}

/** How the tree is sorted (not the Pinned area, which keeps its own order); remembered on this device. */
const useSort = create<SortPrefs & { set: (p: Partial<SortPrefs>) => void }>((set, get) => ({
  ...loadSort(),
  set: (p) => {
    set(p)
    try {
      localStorage.setItem(SORT_KEY, JSON.stringify({ by: get().by, foldersFirst: get().foldersFirst }))
    } catch {
      // Not remembered, but still applied.
    }
  },
}))

const displayName = (item: DriveItem) => item.name.replace(/\.(md|markdown)$/i, '')
const byName = (a: DriveItem, b: DriveItem) =>
  displayName(a).localeCompare(displayName(b), undefined, { numeric: true, sensitivity: 'base' })

/** Items in sort order: times newest first, ties (and missing times) by name. */
function sortItems(items: DriveItem[], { by, foldersFirst }: SortPrefs): DriveItem[] {
  const time = (i: DriveItem) => (by === 'created' ? i.createdTime : i.modifiedTime) ?? ''
  return [...items].sort(
    (a, b) =>
      (foldersFirst ? Number(b.isFolder) - Number(a.isFolder) : 0) ||
      (by === 'name' ? 0 : time(b).localeCompare(time(a))) ||
      byName(a, b),
  )
}

const DRAG_TYPE = 'application/x-noteit-item'
const EXPAND_ON_HOVER_MS = 600
// The sidebar's rhythm: 8px (16px a level), or 6px (12px a level) below 400px wide; see .sidebar-grid.
const indent = (depth: number) => ({ paddingLeft: `calc(var(--row-pad) + ${depth} * var(--indent-step))` })
/** Under the icons: past the arrow slot (14px, the arrow's own size) and its gap (6px). */
const indentText = (depth: number) => ({ paddingLeft: `calc(var(--row-pad) + ${depth} * var(--indent-step) + 20px)` })
const rowClass = 'flex w-full items-center gap-1.5 rounded-md px-1.5 min-[400px]:px-2 py-1 text-left text-sm'

/**
 * Where "New note" and "New folder" create: inside the active folder, else
 * next to the open note, else at the top level.
 */
function targetFolder(): string | null {
  const app = useApp.getState()
  const { activeFolderId } = useSidebarUi.getState()
  if (activeFolderId && (activeFolderId === app.folder?.id || app.parentOf[activeFolderId])) return activeFolderId
  if (app.selectedId && app.parentOf[app.selectedId]) return app.parentOf[app.selectedId]
  return app.folder?.id ?? null
}

/** Open the name form for a new note or folder in the target folder, opening it first if needed. */
function startCreating(kind: Creating['kind'], parentId = targetFolder()) {
  if (!parentId) return
  const app = useApp.getState()
  if (parentId !== app.folder?.id && !app.expanded[parentId]) app.toggleFolder(parentId)
  useSidebarUi.getState().setCreating({ parentId, kind })
}

/** The selected row: the active folder, else the open note. */
function selectedItemId(): string | null {
  const app = useApp.getState()
  const { activeFolderId } = useSidebarUi.getState()
  if (activeFolderId && app.parentOf[activeFolderId]) return activeFolderId
  if (app.selectedId && app.parentOf[app.selectedId]) return app.selectedId
  return null
}

/** The item for an id in the loaded tree. */
function findItem(id: string | null): DriveItem | undefined {
  if (!id) return undefined
  const app = useApp.getState()
  return app.children[app.parentOf[id]]?.find((i) => i.id === id)
}

async function deleteSelected() {
  const id = selectedItemId()
  if (id) await deleteById(id)
}

async function deleteById(id: string) {
  const deleted = await useApp.getState().deleteItem(id)
  const ui = useSidebarUi.getState()
  if (deleted) usePins.getState().unpin(id)
  if (deleted && ui.activeFolderId === id) ui.setActiveFolder(null)
}

/** Whether the item being dragged can be pinned: it's in the tree and not pinned yet. */
/** Whether the item being dragged can go in the Pinned area: pinned already (to reorder), or in the tree. */
function canPin(id: string | null): id is string {
  if (!id || id.startsWith(TEMP_PREFIX)) return false
  return usePins.getState().pins.some((p) => p.id === id) || !!findItem(id)
}

/** Pin the dragged item before `beforeId` (at the end if null), or move its pin there. */
function placePin(id: string, beforeId: string | null) {
  const pin = usePins.getState().pins.find((p) => p.id === id)
  const item = findItem(id) ?? pin
  if (item) usePins.getState().place(item, useApp.getState().parentOf[id], beforeId)
}

/** Where a drag over the Pinned area would drop: before this pin, or at the end (null). */
const usePinDrop = create<{ before: string | null | undefined; set: (before: string | null | undefined) => void }>((set) => ({
  before: undefined,
  set: (before) => set({ before }),
}))

/** Height of a row: drags over a pinned row's top line reorder; below it, inside an open folder, they work as in the tree. */
const ROW_HEIGHT = 28

/**
 * Delete (or Backspace, the Mac "delete" key) deletes the selected row while
 * the sidebar was the last thing clicked or has focus. Safari doesn't focus
 * buttons on click, so clicks are tracked too.
 */
function useDeleteKey(nav: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let inSidebar = false
    const onPointer = (e: PointerEvent) => {
      inSidebar = !!nav.current?.contains(e.target as Node)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.shiftKey) return
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]')) return
      if (!inSidebar && !nav.current?.contains(target)) return
      e.preventDefault()
      void deleteSelected()
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [nav])
}

/** A touch anywhere but the swiped-open row closes it. */
function useCloseSwipe() {
  const swiped = useSidebarUi((s) => s.swipedId)
  useEffect(() => {
    if (!swiped) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(`[data-swipe-row="${CSS.escape(swiped)}"]`)) useSidebarUi.getState().setSwiped(null)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [swiped])
}

/** The kind of pointer that last went down: touch screens don't get the context menu (rows swipe instead). */
let lastPointer = 'mouse'
window.addEventListener('pointerdown', (e) => (lastPointer = e.pointerType), true)

/** Opens the context menu for a row (null: the top level) on right-click, with a mouse or pen. */
function menuTrigger(id: string | null) {
  return {
    onContextMenu: (e: ReactMouseEvent) => {
      // Text fields keep the browser's menu, for pasting.
      if ((e.target as HTMLElement).closest('input, select, textarea')) return
      e.preventDefault()
      e.stopPropagation()
      // A long press on a touch screen: no menu, and none of the browser's either.
      if (lastPointer === 'touch') return
      useSidebarUi.getState().setMenu({ x: e.clientX, y: e.clientY, id })
    },
  }
}

type MenuEntry = { label: string; icon: LucideIcon; run: () => void; danger?: boolean } | 'separator'

function menuEntries(id: string | null): MenuEntry[] {
  const app = useApp.getState()
  const root = app.folder?.id
  if (!id) {
    if (!root) return []
    return [
      { label: t('New note'), icon: Plus, run: () => startCreating('note', root) },
      { label: t('New folder'), icon: FolderPlus, run: () => startCreating('folder', root) },
    ]
  }
  const pin = usePins.getState().pins.find((p) => p.id === id)
  const item = findItem(id) ?? pin
  if (!item) return []
  const entries: MenuEntry[] = []
  if (item.isFolder) {
    entries.push(
      { label: t('New note'), icon: Plus, run: () => startCreating('note', id) },
      { label: t('New folder'), icon: FolderPlus, run: () => startCreating('folder', id) },
      'separator',
    )
  }
  if (!id.startsWith(TEMP_PREFIX) && findItem(id)) {
    entries.push({ label: t('Move to…'), icon: FolderInput, run: () => useMoveDialog.setState({ id }) })
  }
  if (!id.startsWith(TEMP_PREFIX)) {
    entries.push(
      pin
        ? { label: t('Unpin'), icon: PinOff, run: () => usePins.getState().unpin(id) }
        : { label: t('Pin'), icon: Pin, run: () => placePin(id, null) },
      'separator',
    )
  }
  entries.push({ label: t('Delete'), icon: Trash2, danger: true, run: () => void deleteById(id) })
  return entries
}

/** The item being moved with the Move to… dialog. */
const useMoveDialog = create<{ id: string | null }>(() => ({ id: null }))

/** Picks a folder to move an item to: the workspace's folders as a tree, opened on the item's own. */
function MoveDialog() {
  const id = useMoveDialog((s) => s.id)
  const close = () => useMoveDialog.setState({ id: null })
  const item = findItem(id)
  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id])
  if (!id || !item) return null
  return <MoveDialogBody key={id} id={id} name={item.name} onClose={close} />
}

function MoveDialogBody({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const t = useT()
  const root = useApp((s) => s.folder)
  const parentOf = useApp((s) => s.parentOf)
  const from = parentOf[id]
  // The folders opened in the picker: at first, those down to the item's own.
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const chain: Record<string, boolean> = {}
    for (let cur: string | undefined = from; cur; cur = parentOf[cur]) chain[cur] = true
    return chain
  })
  const [target, setTarget] = useState<string | null>(null)
  if (!root) return null
  const move = () => {
    if (!target) return
    useApp.getState().moveItem(id, target)
    onClose()
  }
  const toggle = (folderId: string) => {
    if (!open[folderId]) void loadFolderOnce(folderId)
    setOpen((o) => ({ ...o, [folderId]: !o[folderId] }))
  }
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4 max-[400px]:p-1.5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-title"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-xl bg-white shadow-xl dark:bg-neutral-900">
        <h2 id="move-title" className="truncate border-b border-neutral-200 px-4 py-3 text-base font-semibold max-[400px]:px-2.5 dark:border-neutral-800">
          {t('Move “{name}” to', { name })}
        </h2>
        <ul role="tree" aria-label={t('Folders')} className="min-h-32 flex-1 overflow-y-auto p-2 text-sm">
          <MoveFolderRow
            folder={root}
            isRoot
            depth={0}
            {...{ id, from, open, toggle, target, setTarget }}
          />
        </ul>
        <div className="flex justify-end gap-2 border-t border-neutral-200 px-4 py-3 max-[400px]:px-2.5 dark:border-neutral-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            disabled={!target}
            onClick={move}
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {t('Move')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** A folder in the Move to… picker, with its subfolders when opened. */
function MoveFolderRow({ folder, isRoot = false, depth, id, from, open, toggle, target, setTarget }: {
  folder: { id: string; name: string }
  isRoot?: boolean
  depth: number
  id: string
  from: string | undefined
  open: Record<string, boolean>
  toggle: (folderId: string) => void
  target: string | null
  setTarget: (folderId: string) => void
}) {
  const t = useT()
  const children = useApp((s) => s.children[folder.id])
  const canMove = useApp((s) => s.canMove)
  // The folder being moved, and anything in it, can't be picked or opened.
  if (folder.id === id) return null
  const expanded = !!open[folder.id]
  const subfolders = children?.filter((i) => i.isFolder && !i.id.startsWith(TEMP_PREFIX) && !(isRoot && i.name.toLowerCase() === TAGS_DIR))
  const here = folder.id === from
  const allowed = !here && canMove(id, folder.id)
  const picked = target === folder.id
  return (
    <li role="treeitem" aria-expanded={expanded} aria-selected={picked}>
      <div
        style={{ paddingLeft: `${depth * 1}rem` }}
        className={`flex items-center gap-1 rounded-md ${picked ? 'bg-teal-50 text-teal-900 dark:bg-teal-950 dark:text-teal-100' : ''}`}
      >
        <button
          type="button"
          onClick={() => toggle(folder.id)}
          aria-label={expanded ? t('Collapse') : t('Expand')}
          className={`flex size-6 shrink-0 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${children && !subfolders?.length ? 'invisible' : ''}`}
        >
          <ChevronRight size={14} className={`transition-transform ${expanded ? 'rotate-90' : ''}`} />
        </button>
        <button
          type="button"
          disabled={!allowed}
          onClick={() => setTarget(folder.id)}
          onDoubleClick={() => allowed && toggle(folder.id)}
          title={here ? t('Already in this folder') : undefined}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-left enabled:hover:bg-neutral-100 disabled:opacity-50 dark:enabled:hover:bg-neutral-800"
        >
          {isRoot ? <HardDrive size={14} className="shrink-0" /> : expanded ? <FolderOpen size={14} className="shrink-0" /> : <Folder size={14} className="shrink-0" />}
          <span className="truncate">{folder.name}</span>
        </button>
      </div>
      {expanded && (
        children ? (
          <ul role="group">
            {subfolders!.map((f) => (
              <MoveFolderRow key={f.id} folder={f} depth={depth + 1} {...{ id, from, open, toggle, target, setTarget }} />
            ))}
          </ul>
        ) : (
          <p style={{ paddingLeft: `${(depth + 1) * 1 + 1.75}rem` }} className="py-1 text-xs text-neutral-500">{t('Loading…')}</p>
        )
      )}
    </li>
  )
}

/** The explorer's context menu, at the pointer and kept on screen. */
function ContextMenu() {
  const menu = useSidebarUi((s) => s.menu)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const close = () => useSidebarUi.getState().setMenu(null)
  useLayoutEffect(() => {
    if (!menu || !ref.current) return setPos(null)
    const { width, height } = ref.current.getBoundingClientRect()
    setPos({
      left: Math.max(4, Math.min(menu.x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(menu.y, window.innerHeight - height - 4)),
    })
    ref.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [menu])
  useEffect(() => {
    if (!menu) return
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
        return
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
      const i = items.indexOf(document.activeElement as HTMLElement)
      const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
      items[next]?.focus()
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    document.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
      document.removeEventListener('scroll', close, true)
    }
  }, [menu])
  if (!menu) return null
  const entries = menuEntries(menu.id)
  if (entries.length === 0) return null
  // In <body>: the sidebar is transformed (it slides in on phones), which would
  // place a fixed menu inside it relative to the sidebar, not the window.
  return createPortal(
    <div
      ref={ref}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={pos ?? { left: menu.x, top: menu.y, visibility: 'hidden' }}
      className="fixed z-50 min-w-40 rounded-popup border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {entries.map((entry, i) =>
        entry === 'separator' ? (
          <div key={i} role="separator" className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
        ) : (
          <button
            key={entry.label}
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              entry.run()
            }}
            className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm outline-none hover:bg-neutral-100 focus:bg-neutral-100 dark:hover:bg-neutral-800 dark:focus:bg-neutral-800 ${entry.danger ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-300'}`}
          >
            <entry.icon size={14} className="shrink-0" />
            {entry.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  )
}

const SWIPE_BUTTON_WIDTH = 44
/** The gap before each button (Tailwind's gap-0.5). */
const SWIPE_GAP = 2
/** More actions than this and the last ones show, after a "…" that opens them all in a sheet. */
const SWIPE_MAX_BUTTONS = 3

/**
 * A row that a finger swipes left to show its actions (the context menu's)
 * as buttons behind it. Mouse and pen input is left alone.
 */
function SwipeRow({ id, children }: { id: string; children: ReactNode }) {
  // A pinned item has two rows (Pinned and the tree): each swipes on its own.
  const rowKey = useId()
  const open = useSidebarUi((s) => s.swipedId === rowKey)
  usePins((s) => s.pins.some((p) => p.id === id)) // Re-render when Pin turns to Unpin.
  /** The offset while a finger moves the row; null when it rests. */
  const [drag, setDrag] = useState<number | null>(null)
  const gesture = useRef<{ x: number; y: number; base: number; swiping: boolean } | null>(null)
  const swallowClick = useRef(false)

  const actions = menuEntries(id).filter((e): e is Exclude<MenuEntry, 'separator'> => e !== 'separator')
  const more = actions.length > SWIPE_MAX_BUTTONS
  const shown = more ? actions.slice(-(SWIPE_MAX_BUTTONS - 1)) : actions
  const width = (shown.length + (more ? 1 : 0)) * (SWIPE_BUTTON_WIDTH + SWIPE_GAP)
  const offset = drag ?? (open ? -width : 0)

  const end = () => {
    const g = gesture.current
    gesture.current = null
    if (!g?.swiping) return
    swallowClick.current = true
    useSidebarUi.getState().setSwiped((drag ?? 0) < -width / 2 ? rowKey : null)
    setDrag(null)
  }

  const button = (key: string, label: string, onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void, children: ReactNode, tone: string) => (
    <button
      key={key}
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick(e)
      }}
      title={label}
      aria-label={label}
      style={{ width: SWIPE_BUTTON_WIDTH }}
      className={`flex shrink-0 items-center justify-center rounded-md ${tone}`}
    >
      {children}
    </button>
  )

  return (
    <div
      data-swipe-row={rowKey}
      data-swiped={open || undefined}
      className="relative touch-pan-y overflow-hidden rounded-md"
      onPointerDownCapture={(e) => {
        if (e.pointerType !== 'touch' || actions.length === 0) return
        gesture.current = { x: e.clientX, y: e.clientY, base: offset, swiping: false }
      }}
      onPointerMoveCapture={(e) => {
        const g = gesture.current
        if (!g) return
        const dx = e.clientX - g.x
        const dy = e.clientY - g.y
        if (!g.swiping) {
          if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) gesture.current = null
          else if (Math.abs(dx) > 8) {
            g.swiping = true
            if (useSidebarUi.getState().swipedId !== rowKey) useSidebarUi.getState().setSwiped(null)
          }
          return
        }
        setDrag(Math.min(0, Math.max(-width - 24, g.base + dx)))
      }}
      onPointerUpCapture={end}
      onPointerCancelCapture={end}
      // A swipe isn't a tap, and a tap on a swiped row only closes it.
      onClickCapture={(e) => {
        if (!swallowClick.current && !open) return
        if ((e.target as HTMLElement).closest('[data-swipe-actions]')) return
        swallowClick.current = false
        e.preventDefault()
        e.stopPropagation()
        useSidebarUi.getState().setSwiped(null)
      }}
    >
      {offset < 0 && (
        // Each button is its own rounded box, a gap apart (and from the row).
        <div data-swipe-actions className="absolute inset-y-0 right-0 flex justify-end gap-0.5 py-px text-white" style={{ width }}>
          {more &&
            button(
              'more',
              t('More actions'),
              () => {
                useSidebarUi.getState().setSwiped(null)
                useSidebarUi.getState().setSheet(id)
              },
              <MoreHorizontal size={16} />,
              'bg-neutral-500 dark:bg-neutral-600',
            )}
          {shown.map((a) =>
            button(
              a.label,
              a.label,
              () => {
                useSidebarUi.getState().setSwiped(null)
                a.run()
              },
              <a.icon size={15} />,
              // Unpin has its own colour, so it doesn't read as Pin switched on.
              a.danger ? 'bg-red-600' : a.icon === PinOff ? 'bg-amber-600' : a.icon === Pin ? 'bg-teal-600' : 'bg-sky-600',
            ),
          )}
        </div>
      )}
      <div
        style={{ transform: offset ? `translateX(${offset}px)` : undefined, transition: drag === null ? 'transform 150ms ease-out' : 'none' }}
        className={offset ? 'relative bg-neutral-50 dark:bg-neutral-950' : 'relative'}
      >
        {children}
      </div>
    </div>
  )
}

/** A row's actions as a sheet from the bottom of the screen, for touch screens. */
function ActionSheet() {
  const id = useSidebarUi((s) => s.sheetId)
  const close = () => useSidebarUi.getState().setSheet(null)
  if (!id) return null
  const item = findItem(id) ?? usePins.getState().pins.find((p) => p.id === id)
  const entries = menuEntries(id)
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm backdrop-in" onClick={close}>
      <div
        role="dialog"
        aria-label={item ? t('Actions for {name}', { name: item.name }) : t('Actions')}
        onClick={(e) => e.stopPropagation()}
        className="rounded-t-xl bg-white pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-lg dark:bg-neutral-900"
      >
        {item && <p className="truncate border-b border-neutral-200 px-4 py-3 text-xs text-neutral-500 dark:border-neutral-800">{item.name}</p>}
        {entries.map((entry, i) =>
          entry === 'separator' ? (
            <div key={i} className="my-1 border-t border-neutral-200 dark:border-neutral-800" />
          ) : (
            <button
              key={entry.label}
              type="button"
              onClick={() => {
                close()
                entry.run()
              }}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left active:bg-neutral-100 dark:active:bg-neutral-800 ${entry.danger ? 'text-red-600 dark:text-red-400' : 'text-neutral-800 dark:text-neutral-200'}`}
            >
              <entry.icon size={18} className="shrink-0" />
              {entry.label}
            </button>
          ),
        )}
        <button
          type="button"
          onClick={close}
          className="mt-1 w-full border-t border-neutral-200 px-4 py-3 text-center font-medium text-neutral-600 dark:border-neutral-800 dark:text-neutral-300"
        >
          {t('Cancel')}
        </button>
      </div>
    </div>,
    document.body,
  )
}

/** Drag source props for a note or folder row. */
function dragSource(id: string) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DRAG_TYPE, id)
      // Moving into a folder, or linking into the Pinned area.
      e.dataTransfer.effectAllowed = 'linkMove'
      useSidebarUi.getState().setDrag(id)
    },
    onDragEnd: () => useSidebarUi.getState().setDrag(null),
  }
}

/** Drop target props for a folder (or the root). */
function useDropTarget(folderId: string, expandOnHover: boolean) {
  const isOver = useSidebarUi((s) => s.overId === folderId)
  const [timer, setTimer] = useState<number | undefined>()
  const accepts = () => {
    const { dragId } = useSidebarUi.getState()
    return !!dragId && useApp.getState().canMove(dragId, folderId)
  }
  return {
    isOver,
    props: {
      onDragOver: (e: DragEvent) => {
        e.stopPropagation()
        if (!accepts()) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (useSidebarUi.getState().overId !== folderId) {
          useSidebarUi.getState().setOver(folderId)
          window.clearTimeout(timer)
          if (expandOnHover && !useApp.getState().expanded[folderId]) {
            setTimer(window.setTimeout(() => {
              if (useSidebarUi.getState().overId === folderId) useApp.getState().toggleFolder(folderId)
            }, EXPAND_ON_HOVER_MS))
          }
        }
      },
      onDragLeave: (e: DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        window.clearTimeout(timer)
        if (useSidebarUi.getState().overId === folderId) useSidebarUi.getState().setOver(null)
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        e.stopPropagation()
        window.clearTimeout(timer)
        const id = e.dataTransfer.getData(DRAG_TYPE) || useSidebarUi.getState().dragId
        useSidebarUi.getState().setDrag(null)
        if (id) useApp.getState().moveItem(id, folderId)
      },
    },
  }
}

// Button labels that would wrap in a narrow sidebar: below the width set in
// index.css (room for New note, New folder and the paperclip side by side, in
// the current language) the buttons show only their icons (their titles still name them).
const narrowHidden = 'sidebar-label whitespace-nowrap'

const dropHighlight = 'bg-teal-50 ring-1 ring-teal-400 dark:bg-teal-950/50'

/** A row on its way to .trash: struck through and inert until that's done. */
const deletingClass = 'pointer-events-none line-through opacity-50'

function FileRow({ item, depth }: { item: DriveItem; depth: number }) {
  // A clicked folder takes the highlight from the open note, so only one row shows as selected.
  const isOpen = useApp((s) => s.selectedId === item.id)
  const folderActive = useSidebarUi((s) => s.activeFolderId !== null)
  const selected = isOpen && !folderActive
  const openNote = useApp((s) => s.openNote)
  const dragging = useSidebarUi((s) => s.dragId === item.id)
  const deleting = useApp((s) => !!s.deleting[item.id])
  return (
    <SwipeRow id={item.id}>
    <button
      disabled={deleting}
      aria-label={deleting ? `${item.name.replace(/\.(md|markdown)$/i, '')} (deleting)` : undefined}
      type="button"
      {...dragSource(item.id)}
      {...menuTrigger(item.id)}
      onClick={() => {
        useSidebarUi.getState().setActiveFolder(null)
        void openNote(item)
      }}
      style={indent(depth)}
      className={`${rowClass} ${dragging ? 'opacity-40' : ''} ${deleting ? deletingClass : ''} ${selected ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-white' : 'text-neutral-900 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-900'}`}
    >
      {/* Lines the icon up with folders', which have an arrow here. */}
      <span className="w-3.5 shrink-0" />
      <FileText size={15} className="shrink-0" />
      <span className="truncate">{item.name.replace(/\.(md|markdown)$/i, '')}</span>
    </button>
    </SwipeRow>
  )
}

function FolderRow({ item, depth }: { item: DriveItem; depth: number }) {
  const open = useApp((s) => !!s.expanded[item.id])
  const toggle = useApp((s) => s.toggleFolder)
  // The tags folder at the top of the notes folder shows a tag instead.
  const isTags = useApp(
    (s) => item.name.toLowerCase() === TAGS_DIR && !!s.folder && !!s.children[s.folder.id]?.some((i) => i.id === item.id),
  )
  const dragging = useSidebarUi((s) => s.dragId === item.id)
  const active = useSidebarUi((s) => s.activeFolderId === item.id)
  const deleting = useApp((s) => !!s.deleting[item.id])
  const { isOver, props } = useDropTarget(item.id, true)
  return (
    <div {...props} className={`rounded-md ${isOver ? dropHighlight : ''}`}>
      <SwipeRow id={item.id}>
      <div
        {...dragSource(item.id)}
        {...menuTrigger(item.id)}
        // The row's hover shade comes from the name only: over the arrow, just the arrow changes.
        aria-disabled={deleting || undefined}
        className={`flex items-center gap-1.5 rounded-md pr-1.5 min-[400px]:pr-2 ${dragging ? 'opacity-40' : ''} ${deleting ? deletingClass : ''} ${active ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-white' : 'text-neutral-900 has-[[data-folder-name]:hover]:bg-neutral-100 dark:text-neutral-100 dark:has-[[data-folder-name]:hover]:bg-neutral-900'}`}
      >
        {/* The arrow opens and closes the folder; clicking the name selects it,
            and double-clicking it opens or closes it too. The arrow's button
            reaches back over the indent to the row's left edge, so the whole
            space left of the folder icon is a target. */}
        <button
          type="button"
          onClick={() => toggle(item.id)}
          aria-label={open ? t('Close {name}', { name: item.name }) : t('Open {name}', { name: item.name })}
          aria-expanded={open}
          style={{ paddingLeft: indent(depth).paddingLeft }}
          // Hovering darkens the arrow only, no background.
          className="flex shrink-0 items-center self-stretch text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
        >
          <span className="flex h-6 w-3.5 items-center justify-center">
            <ChevronRight size={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
          </span>
        </button>
        <button
          type="button"
          onClick={() => useSidebarUi.getState().setActiveFolder(item.id)}
          onDoubleClick={() => toggle(item.id)}
          data-folder-name
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left text-sm"
        >
          {isTags ? (
            <Tag size={15} className="shrink-0" />
          ) : open ? (
            <FolderOpen size={15} className="shrink-0" />
          ) : (
            <Folder size={15} className="shrink-0" />
          )}
          <span className="truncate">{item.name}</span>
        </button>
      </div>
      </SwipeRow>
      {open && <Tree folderId={item.id} depth={depth + 1} />}
    </div>
  )
}

function Tree({ folderId, depth }: { folderId: string; depth: number }) {
  const loaded = useApp((s) => s.children[folderId])
  const isRoot = useApp((s) => s.folder?.id === folderId)
  // Pinned items stay here too, as well as in the Pinned area, except the
  // special tags folder at the top, which shows in the Pinned area only.
  const pins = usePins((s) => s.pins)
  const sort = useSort()
  const visible = loaded?.filter((i) => !(isRoot && i.isFolder && i.name.toLowerCase() === TAGS_DIR && pins.some((p) => p.id === i.id)))
  const items = visible && sortItems(visible, sort)
  const tiny = useWide(TINY)
  const creatingHere = useSidebarUi((s) => (s.creating?.parentId === folderId ? s.creating : null))
  const form = creatingHere && !tiny && <NameForm creating={creatingHere} depth={depth} />
  if (!items) {
    return (
      <>
        {form}
        <p className="px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-400" style={indentText(depth)}>{t('Loading…')}</p>
      </>
    )
  }
  if (items.length === 0 && !form) return <p className="px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-400" style={indentText(depth)}>{t('Empty')}</p>
  return (
    <>
      {form}
      {items.map((item) =>
        item.isFolder ? <FolderRow key={item.id} item={item} depth={depth} /> : <FileRow key={item.id} item={item} depth={depth} />,
      )}
    </>
  )
}

/** A pinned note or folder, as it is in the tree once its folder has loaded. */
function PinnedRow({ pin, nextId }: { pin: PinnedItem; nextId: string | null }) {
  const live = useApp((s) => s.children[s.parentOf[pin.id]]?.find((i) => i.id === pin.id))
  // The folder it was pinned in has loaded without it, and it isn't anywhere
  // else loaded: it was deleted (or moved) on another device.
  const gone = useApp((s) => !live && !!pin.parentId && !!s.children[pin.parentId] && !s.parentOf[pin.id])
  const lineBefore = usePinDrop((s) => s.before === pin.id)
  if (gone) return null
  const item = live ?? pin
  const name = item.name.replace(/\.(md|markdown)$/i, '')
  /** The pin to drop before, from where the pointer is over this row; undefined below its top line. */
  const target = (e: DragEvent) => {
    const top = e.currentTarget.getBoundingClientRect().top
    const y = e.clientY - top
    if (y > ROW_HEIGHT) return undefined
    return y < ROW_HEIGHT / 2 ? pin.id : nextId
  }
  return (
    <div
      className="group relative"
      // Capture, so reordering wins over a pinned folder's own drop target.
      onDragOverCapture={(e) => {
        const id = useSidebarUi.getState().dragId
        const before = target(e)
        if (before === undefined || !canPin(id)) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'link'
        useSidebarUi.getState().setOver(null)
        usePinDrop.getState().set(before)
      }}
      onDropCapture={(e) => {
        const id = e.dataTransfer.getData(DRAG_TYPE) || useSidebarUi.getState().dragId
        const before = target(e)
        if (before === undefined || !canPin(id)) return
        e.preventDefault()
        e.stopPropagation()
        usePinDrop.getState().set(undefined)
        useSidebarUi.getState().setDrag(null)
        placePin(id, before)
      }}
    >
      {lineBefore && <div className="pointer-events-none absolute inset-x-1.5 min-[400px]:inset-x-2 -top-px h-0.5 rounded bg-teal-500" />}
      {item.isFolder ? <FolderRow item={item} depth={0} /> : <FileRow item={item} depth={0} />}
      {/* Shown on hover (always on touch screens, which have none), but not over the swiped-open actions. */}
      <button
        type="button"
        onClick={() => usePins.getState().unpin(pin.id)}
        title={t('Unpin {name}', { name })}
        aria-label={t('Unpin {name}', { name })}
        className="absolute top-0 right-1.5 min-[400px]:right-2 flex h-7 items-center px-1 text-neutral-400 opacity-0 group-hover:opacity-100 group-has-[[data-swiped]]:hidden hover:text-neutral-700 focus:opacity-100 pointer-coarse:opacity-100 dark:hover:text-neutral-200"
      >
        <PinOff size={13} />
      </button>
    </div>
  )
}

/** Pinned notes and folders, above the tree. Dragging a row here pins it; dragging pins reorders them. */
function PinnedSection() {
  const pins = usePins((s) => s.pins)
  const before = usePinDrop((s) => s.before)
  const over = before !== undefined
  const dragging = useSidebarUi((s) => canPin(s.dragId))
  const t = useT()
  // Clear the drop line when a drag ends anywhere.
  useEffect(() => {
    if (!dragging) usePinDrop.getState().set(undefined)
  }, [dragging])
  return (
    <section
      aria-label={t('Pinned')}
      onDragOver={(e) => {
        e.stopPropagation()
        if (!canPin(useSidebarUi.getState().dragId)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'link'
        // Not over a row's top line: to the end.
        useSidebarUi.getState().setOver(null)
        usePinDrop.getState().set(null)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) usePinDrop.getState().set(undefined)
      }}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        usePinDrop.getState().set(undefined)
        const id = e.dataTransfer.getData(DRAG_TYPE) || useSidebarUi.getState().dragId
        useSidebarUi.getState().setDrag(null)
        if (canPin(id)) placePin(id, null)
      }}
      // A dashed outline only while a drag is over it; otherwise just a line under it, above the tree.
      // -mx-px: its (drop-target) border sits in the sidebar's padding, so its rows line up with the tree's.
      className={`relative -mx-px flex flex-col border pb-1 ${over ? 'rounded-md border-dashed border-teal-400' : 'border-transparent border-b-neutral-200 dark:border-b-neutral-800'} ${over ? 'bg-teal-50/50 dark:bg-teal-950/30' : ''}`}
    >
      <h2 className="mb-1 flex items-center gap-1.5 px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-500">
        <Pin size={12} className="shrink-0" /> {t('Pinned')}
      </h2>
      {pins.length === 0 && <p className="px-1.5 min-[400px]:px-2 pb-1 text-xs text-neutral-400">{t('Drag notes or folders here')}</p>}
      {pins.map((pin, i) => (
        <PinnedRow key={pin.id} pin={pin} nextId={pins[i + 1]?.id ?? null} />
      ))}
      {before === null && pins.length > 0 && <div className="pointer-events-none mx-1.5 min-[400px]:mx-2 h-0.5 rounded bg-teal-500" />}
    </section>
  )
}

/** The tree's heading, with its sort order. */
function NotesHeader() {
  const { by, foldersFirst, set } = useSort()
  const t = useT()
  return (
    <div className="mb-1 flex items-center gap-1 pt-1 text-xs text-neutral-500">
      <h2 className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 min-[400px]:px-2 py-1">
        <FileText size={12} className="shrink-0" /> {t('Notes')}
      </h2>
      <label className="flex h-5.5 min-w-0 items-center gap-1 rounded-md px-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-900" title={t('Sort by')}>
        {by === 'name' ? <ArrowDownNarrowWide size={12} className="shrink-0" /> : <ArrowDownWideNarrow size={12} className="shrink-0" />}
        <select
          value={by}
          onChange={(e) => set({ by: e.target.value as SortBy })}
          aria-label={t('Sort by')}
          className="h-full min-w-0 cursor-pointer bg-transparent outline-none"
        >
          <option value="name">{t('Name')}</option>
          <option value="modified">{t('Modified')}</option>
          <option value="created">{t('Created')}</option>
        </select>
      </label>
      <button
        type="button"
        onClick={() => set({ foldersFirst: !foldersFirst })}
        aria-pressed={foldersFirst}
        title={foldersFirst ? t('Folders on top (click to mix with notes)') : t('Folders mixed with notes (click to keep on top)')}
        aria-label={t('Keep folders on top')}
        className={`flex h-5.5 shrink-0 items-center rounded-md px-1.5 ${foldersFirst ? 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200' : 'hover:bg-neutral-100 dark:hover:bg-neutral-900'}`}
      >
        <FolderInput size={13} />
      </button>
    </div>
  )
}

/** Name state and submit for a new note or folder, shared by the inline form and the prompt. */
function useNameForm(creating: Creating) {
  const createNote = useApp((s) => s.createNote)
  const createFolder = useApp((s) => s.createFolder)
  const close = () => useSidebarUi.getState().setCreating(null)
  const [name, setName] = useState('')
  const isFolder = creating.kind === 'folder'
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    close()
    if (isFolder) createFolder(creating.parentId, trimmed)
    else {
      // The new note opens, so it takes the highlight.
      useSidebarUi.getState().setActiveFolder(null)
      createNote(creating.parentId, trimmed)
    }
  }
  return { name, setName, isFolder, close, submit }
}

const nameInputClass = 'min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-0.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700'

function NameForm({ creating, depth }: { creating: Creating; depth: number }) {
  const { name, setName, isFolder, close, submit } = useNameForm(creating)
  const t = useT()
  const Icon = isFolder ? Folder : FileText
  return (
    <form onSubmit={submit} className="flex items-center gap-1.5 py-0.5 pr-1.5 min-[400px]:pr-2" style={indent(depth)}>
      <span className="w-3.5 shrink-0" />
      <Icon size={15} className="shrink-0 text-neutral-400" />
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={close}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        placeholder={isFolder ? t('Folder name') : t('Note name')}
        aria-label={isFolder ? t('New folder name') : t('New note name')}
        className={nameInputClass}
      />
    </form>
  )
}

/** On very small screens: one prompt, for a new note and a new folder alike, in place of the inline form. */
function NamePrompt() {
  const tiny = useWide(TINY)
  const creating = useSidebarUi((s) => s.creating)
  if (!tiny || !creating) return null
  return <NamePromptDialog key={`${creating.kind}:${creating.parentId}`} creating={creating} />
}

function NamePromptDialog({ creating }: { creating: Creating }) {
  const { name, setName, isFolder, close, submit } = useNameForm(creating)
  const t = useT()
  const label = isFolder ? t('New folder name') : t('New note name')
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-1.5 backdrop-blur-sm backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl bg-white p-2.5 shadow-xl dark:bg-neutral-900">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{isFolder ? t('New folder') : t('New note')}</h2>
          <button type="button" onClick={close} aria-label={t('Close')} title={t('Close')} className={`-my-1 -mr-1.5 ${closeButton}`}>
            <X size={16} />
          </button>
        </div>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && close()}
          placeholder={isFolder ? t('Folder name') : t('Note name')}
          aria-label={label}
          className={`${nameInputClass} w-full py-1.5`}
        />
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {t('Cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {t('Create')}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}

export function Sidebar() {
  const folder = useApp((s) => s.folder)
  const root = useDropTarget(folder?.id ?? '', false)
  const nav = useRef<HTMLElement>(null)
  useDeleteKey(nav)
  useCloseSwipe()
  const t = useT()
  useEffect(() => {
    if (folder) usePins.getState().useRoot(folder.id)
  }, [folder])
  if (!folder) return null

  return (
    <nav ref={nav} {...root.props} {...menuTrigger(null)} className="sidebar-grid @container flex h-full flex-col gap-1 overflow-y-auto px-1.5 py-2 min-[400px]:px-2" aria-label={t('Notes')}>
      <div
        title={folder.name}
        className="flex items-center gap-1.5 rounded-md px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-500"
      >
        <HardDrive size={14} className="shrink-0" />
        <span className="truncate">{folder.name}</span>
      </div>
      <div className="flex gap-1.5 min-[400px]:gap-2">
        <button
          type="button"
          onClick={() => startCreating('note')}
          title={t('New note in the selected folder')}
          aria-label={t('New note')}
          className="flex h-6.5 flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-300 bg-white px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          <Plus size={14} className="shrink-0" /> <span className={narrowHidden}>{t('New note')}</span>
        </button>
        <button
          type="button"
          onClick={() => startCreating('folder')}
          title={t('New folder in the selected folder')}
          aria-label={t('New folder')}
          className="flex h-6.5 flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-300 bg-white px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          <FolderPlus size={14} className="shrink-0" /> <span className={narrowHidden}>{t('New folder')}</span>
        </button>
        <button
          type="button"
          onClick={browseAttachments}
          title={t('Browse and upload attachments')}
          aria-label={t('Attachments')}
          className="flex h-6.5 shrink-0 items-center justify-center rounded-md border border-neutral-300 bg-white px-1.5 min-[400px]:px-2 py-1 text-xs text-neutral-900 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          <Paperclip size={14} className="shrink-0" />
        </button>
      </div>
      <PinnedSection />
      {/* The top level: highlighted when a drag would drop there. */}
      <div className={`flex flex-1 flex-col rounded-md ${root.isOver ? dropHighlight : ''}`}>
        <NotesHeader />
        <div className="flex flex-col">
          <Tree folderId={folder.id} depth={0} />
        </div>
        {/* Fills the rest of the sidebar so there's room to drop items at the top level. */}
        <div className="min-h-8 flex-1" />
      </div>
      <TrashButton />
      <ContextMenu />
      <ActionSheet />
      <MoveDialog />
      <NamePrompt />
    </nav>
  )
}

import {
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Plus,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type RefObject } from 'react'
import { create } from 'zustand'
import { useApp } from '../state'
import type { DriveItem } from '../storage/types'

type Creating = { parentId: string; kind: 'note' | 'folder' }

// Sidebar-only UI state: the active folder, the name form being shown, and
// drag and drop.
const useSidebarUi = create<{
  /** Folder last clicked; cleared when a note is opened. */
  activeFolderId: string | null
  creating: Creating | null
  dragId: string | null
  overId: string | null
  setActiveFolder: (id: string | null) => void
  setCreating: (c: Creating | null) => void
  setDrag: (dragId: string | null) => void
  setOver: (overId: string | null) => void
}>((set) => ({
  activeFolderId: null,
  creating: null,
  dragId: null,
  overId: null,
  setActiveFolder: (activeFolderId) => set({ activeFolderId }),
  setCreating: (creating) => set({ creating }),
  setDrag: (dragId) => set({ dragId, overId: null }),
  setOver: (overId) => set({ overId }),
}))

const DRAG_TYPE = 'application/x-noteit-item'
const EXPAND_ON_HOVER_MS = 600
const indent = (depth: number) => ({ paddingLeft: 8 + depth * 14 })
/** Under the icons: past the arrow slot (16px) and its gap (6px). */
const indentText = (depth: number) => ({ paddingLeft: indent(depth).paddingLeft + 22 })
const rowClass = 'flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm'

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
function startCreating(kind: Creating['kind']) {
  const parentId = targetFolder()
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

async function deleteSelected() {
  const id = selectedItemId()
  if (!id) return
  const deleted = await useApp.getState().deleteItem(id)
  const ui = useSidebarUi.getState()
  if (deleted && ui.activeFolderId === id) ui.setActiveFolder(null)
}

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
      if (useApp.getState().deletePrompt) return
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

/** Drag source props for a note or folder row. */
function dragSource(id: string) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DRAG_TYPE, id)
      e.dataTransfer.effectAllowed = 'move'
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

// Button labels that would wrap in a narrow sidebar: below this width the
// buttons show only their icons (their titles still name them).
const narrowHidden = 'hidden whitespace-nowrap @[12.5rem]:inline'

const dropHighlight = 'bg-teal-50 ring-1 ring-teal-400 dark:bg-teal-950/50'

function FileRow({ item, depth }: { item: DriveItem; depth: number }) {
  // A clicked folder takes the highlight from the open note, so only one row shows as selected.
  const isOpen = useApp((s) => s.selectedId === item.id)
  const folderActive = useSidebarUi((s) => s.activeFolderId !== null)
  const selected = isOpen && !folderActive
  const openNote = useApp((s) => s.openNote)
  const dragging = useSidebarUi((s) => s.dragId === item.id)
  return (
    <button
      type="button"
      {...dragSource(item.id)}
      onClick={() => {
        useSidebarUi.getState().setActiveFolder(null)
        void openNote(item)
      }}
      style={indent(depth)}
      className={`${rowClass} ${dragging ? 'opacity-40' : ''} ${selected ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900'}`}
    >
      {/* Lines the icon up with folders', which have an arrow here. */}
      <span className="w-4 shrink-0" />
      <FileText size={15} className="shrink-0" />
      <span className="truncate">{item.name.replace(/\.(md|markdown)$/i, '')}</span>
    </button>
  )
}

function FolderRow({ item, depth }: { item: DriveItem; depth: number }) {
  const open = useApp((s) => !!s.expanded[item.id])
  const toggle = useApp((s) => s.toggleFolder)
  const dragging = useSidebarUi((s) => s.dragId === item.id)
  const active = useSidebarUi((s) => s.activeFolderId === item.id)
  const { isOver, props } = useDropTarget(item.id, true)
  return (
    <div {...props} className={`rounded-md ${isOver ? dropHighlight : ''}`}>
      <div
        {...dragSource(item.id)}
        // The row's hover shade comes from the name only: over the arrow, just the arrow changes.
        className={`flex items-center gap-1.5 rounded-md pr-2 ${dragging ? 'opacity-40' : ''} ${active ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-white' : 'text-neutral-600 has-[[data-folder-name]:hover]:bg-neutral-100 dark:text-neutral-400 dark:has-[[data-folder-name]:hover]:bg-neutral-900'}`}
      >
        {/* The arrow opens and closes the folder; clicking the name selects it,
            and double-clicking it opens or closes it too. The arrow's button
            reaches back over the indent to the row's left edge, so the whole
            space left of the folder icon is a target. */}
        <button
          type="button"
          onClick={() => toggle(item.id)}
          aria-label={open ? `Close ${item.name}` : `Open ${item.name}`}
          aria-expanded={open}
          style={{ paddingLeft: indent(depth).paddingLeft }}
          // Hovering darkens the arrow only, no background.
          className="flex shrink-0 items-center self-stretch text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
        >
          <span className="flex h-6 w-4 items-center justify-center">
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
          {open ? <FolderOpen size={15} className="shrink-0" /> : <Folder size={15} className="shrink-0" />}
          <span className="truncate">{item.name}</span>
        </button>
      </div>
      {open && <Tree folderId={item.id} depth={depth + 1} />}
    </div>
  )
}

function Tree({ folderId, depth }: { folderId: string; depth: number }) {
  const items = useApp((s) => s.children[folderId])
  const creatingHere = useSidebarUi((s) => (s.creating?.parentId === folderId ? s.creating : null))
  const form = creatingHere && <NameForm creating={creatingHere} depth={depth} />
  if (!items) {
    return (
      <>
        {form}
        <p className="px-2 py-1 text-xs text-neutral-400" style={indentText(depth)}>Loading…</p>
      </>
    )
  }
  if (items.length === 0 && !form) return <p className="px-2 py-1 text-xs text-neutral-400" style={indentText(depth)}>Empty</p>
  return (
    <>
      {form}
      {items.map((item) =>
        item.isFolder ? <FolderRow key={item.id} item={item} depth={depth} /> : <FileRow key={item.id} item={item} depth={depth} />,
      )}
    </>
  )
}

function NameForm({ creating, depth }: { creating: Creating; depth: number }) {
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
  const Icon = isFolder ? Folder : FileText
  return (
    <form onSubmit={submit} className="flex items-center gap-1.5 py-0.5 pr-1" style={indent(depth)}>
      <span className="w-4 shrink-0" />
      <Icon size={15} className="shrink-0 text-neutral-400" />
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={close}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        placeholder={isFolder ? 'Folder name' : 'Note name'}
        aria-label={isFolder ? 'New folder name' : 'New note name'}
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-0.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
      />
    </form>
  )
}

export function Sidebar() {
  const folder = useApp((s) => s.folder)
  const root = useDropTarget(folder?.id ?? '', false)
  const nav = useRef<HTMLElement>(null)
  useDeleteKey(nav)
  const activeFolderId = useSidebarUi((s) => s.activeFolderId)
  const hasSelection = useApp((s) => {
    if (activeFolderId && s.parentOf[activeFolderId]) return true
    return !!(s.selectedId && s.parentOf[s.selectedId])
  })
  if (!folder) return null

  return (
    <nav ref={nav} {...root.props} className="@container flex h-full flex-col gap-1 overflow-y-auto p-2" aria-label="Notes">
      <div
        title={folder.name}
        className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-neutral-500 ${root.isOver ? dropHighlight : ''}`}
      >
        <HardDrive size={14} className="shrink-0" />
        <span className="truncate">{folder.name}</span>
      </div>
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => startCreating('note')}
          title="New note in the selected folder"
          aria-label="New note"
          className="flex h-6.5 flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900"
        >
          <Plus size={14} className="shrink-0" /> <span className={narrowHidden}>New note</span>
        </button>
        <button
          type="button"
          onClick={() => startCreating('folder')}
          title="New folder in the selected folder"
          aria-label="New folder"
          className="flex h-6.5 flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900"
        >
          <FolderPlus size={14} className="shrink-0" /> <span className={narrowHidden}>New folder</span>
        </button>
        {/* Delete the selected row (the Delete key does too, but phones have none). */}
        <button
          type="button"
          onClick={() => void deleteSelected()}
          disabled={!hasSelection}
          title="Delete the selected note or folder"
          aria-label="Delete"
          className="flex h-6.5 shrink-0 items-center justify-center rounded-md border border-red-300 px-2 py-1 text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/50"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="flex flex-col">
        <Tree folderId={folder.id} depth={0} />
      </div>
      {/* Fills the rest of the sidebar so there's room to drop items at the top level. */}
      <div className="min-h-8 flex-1" />
    </nav>
  )
}

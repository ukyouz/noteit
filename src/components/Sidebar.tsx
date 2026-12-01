import {
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Plus,
} from 'lucide-react'
import { useState, type DragEvent, type FormEvent } from 'react'
import { create } from 'zustand'
import { isDemoMode } from '../google/config'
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

const dropHighlight = 'bg-blue-50 ring-1 ring-blue-400 dark:bg-blue-950/50'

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
      <button
        type="button"
        {...dragSource(item.id)}
        // First click selects the folder; clicking it again opens or closes it.
        onClick={() => {
          if (useSidebarUi.getState().activeFolderId === item.id) toggle(item.id)
          else useSidebarUi.getState().setActiveFolder(item.id)
        }}
        style={indent(depth)}
        className={`${rowClass} ${dragging ? 'opacity-40' : ''} ${active ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900'}`}
        aria-expanded={open}
      >
        {open ? <FolderOpen size={15} className="shrink-0" /> : <Folder size={15} className="shrink-0" />}
        <span className="truncate">{item.name}</span>
      </button>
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
        <p className="px-2 py-1 text-xs text-neutral-400" style={indent(depth)}>Loading…</p>
      </>
    )
  }
  if (items.length === 0 && !form) return <p className="px-2 py-1 text-xs text-neutral-400" style={indent(depth)}>Empty</p>
  return (
    <>
      {form}
      {items.map((item) =>
        item.isFolder ? <FolderRow key={item.id} item={item} depth={depth} /> : <FileRow key={item.id} item={item} depth={depth} />,
      )}
    </>
  )
}

/** Name search over every folder loaded so far. */
function SearchResults({ query }: { query: string }) {
  const children = useApp((s) => s.children)
  const q = query.toLowerCase()
  const matches = Object.values(children)
    .flat()
    .filter((i) => !i.isFolder && i.name.toLowerCase().includes(q))
  if (matches.length === 0) return <p className="px-2 py-1 text-xs text-neutral-400">No notes match “{query}”.</p>
  return matches.map((item) => <FileRow key={item.id} item={item} depth={0} />)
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
      <Icon size={15} className="shrink-0 text-neutral-400" />
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={close}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        placeholder={isFolder ? 'Folder name' : 'Note name'}
        aria-label={isFolder ? 'New folder name' : 'New note name'}
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-0.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700"
      />
    </form>
  )
}

export function Sidebar() {
  const folder = useApp((s) => s.folder)
  const query = useApp((s) => s.query)
  const chooseFolder = useApp((s) => s.chooseFolder)
  const root = useDropTarget(folder?.id ?? '', false)
  if (!folder) return null

  return (
    <nav {...root.props} className="flex h-full flex-col gap-1 overflow-y-auto p-2" aria-label="Notes">
      <button
        type="button"
        onClick={() => void chooseFolder()}
        disabled={isDemoMode}
        title={isDemoMode ? 'Demo mode uses sample notes' : 'Choose another folder'}
        className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-neutral-500 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-900 ${root.isOver ? dropHighlight : ''}`}
      >
        <HardDrive size={14} className="shrink-0" />
        <span className="truncate">{folder.name}</span>
        {!isDemoMode && <ChevronDown size={14} className="ml-auto shrink-0" />}
      </button>
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => startCreating('note')}
          title="New note in the selected folder"
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900"
        >
          <Plus size={14} /> New note
        </button>
        <button
          type="button"
          onClick={() => startCreating('folder')}
          title="New folder in the selected folder"
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-900"
        >
          <FolderPlus size={14} /> New folder
        </button>
      </div>
      <div className="flex flex-col">
        {query.trim() ? <SearchResults query={query.trim()} /> : <Tree folderId={folder.id} depth={0} />}
      </div>
      {/* Fills the rest of the sidebar so there's room to drop items at the top level. */}
      <div className="min-h-8 flex-1" />
    </nav>
  )
}

import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, HardDrive, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { isDemoMode } from '../google/config'
import { useApp } from '../state'
import type { DriveItem } from '../storage/types'

const rowClass = 'flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm'

function FileRow({ item, depth }: { item: DriveItem; depth: number }) {
  const selected = useApp((s) => s.selectedId === item.id)
  const openNote = useApp((s) => s.openNote)
  return (
    <button
      type="button"
      onClick={() => void openNote(item)}
      style={{ paddingLeft: 8 + depth * 14 }}
      className={`${rowClass} ${selected ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-800 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900'}`}
    >
      <FileText size={15} className="shrink-0" />
      <span className="truncate">{item.name.replace(/\.(md|markdown)$/i, '')}</span>
    </button>
  )
}

function FolderRow({ item, depth }: { item: DriveItem; depth: number }) {
  const open = useApp((s) => !!s.expanded[item.id])
  const toggle = useApp((s) => s.toggleFolder)
  return (
    <>
      <button
        type="button"
        onClick={() => toggle(item.id)}
        style={{ paddingLeft: 8 + depth * 14 }}
        className={`${rowClass} text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900`}
        aria-expanded={open}
      >
        {open ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
        {open ? <FolderOpen size={15} className="shrink-0" /> : <Folder size={15} className="shrink-0" />}
        <span className="truncate">{item.name}</span>
      </button>
      {open && <Tree folderId={item.id} depth={depth + 1} />}
    </>
  )
}

function Tree({ folderId, depth }: { folderId: string; depth: number }) {
  const items = useApp((s) => s.children[folderId])
  if (!items) return <p className="px-2 py-1 text-xs text-neutral-400" style={{ paddingLeft: 8 + depth * 14 }}>Loading…</p>
  if (items.length === 0) return <p className="px-2 py-1 text-xs text-neutral-400" style={{ paddingLeft: 8 + depth * 14 }}>Empty</p>
  return items.map((item) =>
    item.isFolder ? <FolderRow key={item.id} item={item} depth={depth} /> : <FileRow key={item.id} item={item} depth={depth} />,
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

function NewNoteForm({ onDone }: { onDone: () => void }) {
  const folder = useApp((s) => s.folder)
  const createNote = useApp((s) => s.createNote)
  const [name, setName] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!folder || !name.trim()) return
    void createNote(folder.id, name.trim())
    onDone()
  }
  return (
    <form onSubmit={submit} className="px-1 py-1">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={onDone}
        onKeyDown={(e) => e.key === 'Escape' && onDone()}
        placeholder="meeting-notes"
        className="w-full rounded-md border border-neutral-300 bg-transparent px-2 py-1 text-sm outline-none focus:border-blue-500 dark:border-neutral-700"
      />
    </form>
  )
}

export function Sidebar() {
  const folder = useApp((s) => s.folder)
  const query = useApp((s) => s.query)
  const chooseFolder = useApp((s) => s.chooseFolder)
  const [creating, setCreating] = useState(false)
  if (!folder) return null

  return (
    <nav className="flex h-full flex-col gap-1 overflow-y-auto p-2" aria-label="Notes">
      <button
        type="button"
        onClick={() => void chooseFolder()}
        disabled={isDemoMode}
        title={isDemoMode ? 'Demo mode uses sample notes' : 'Choose another folder'}
        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-neutral-500 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-900"
      >
        <HardDrive size={14} className="shrink-0" />
        <span className="truncate">{folder.name}</span>
        {!isDemoMode && <ChevronDown size={14} className="ml-auto shrink-0" />}
      </button>
      <div className="flex flex-col">
        {query.trim() ? <SearchResults query={query.trim()} /> : <Tree folderId={folder.id} depth={0} />}
      </div>
      {creating ? (
        <NewNoteForm onDone={() => setCreating(false)} />
      ) : (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className={`${rowClass} mt-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900`}
        >
          <Plus size={15} /> New note
        </button>
      )}
    </nav>
  )
}

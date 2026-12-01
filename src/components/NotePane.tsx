import { Check, FileText, Loader2, Pencil } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { pathOf, useApp } from '../state'
import { NoteEditor } from './NoteEditor'

export function NotePane() {
  const note = useApp((s) => s.note)
  const loadKey = useApp((s) => s.loadKey)
  const noteLoading = useApp((s) => s.noteLoading)
  const editing = useApp((s) => s.editing)
  const setEditing = useApp((s) => s.setEditing)
  const path = useApp(useShallow((s) => (s.note ? pathOf(s.note.id, s) : [])))

  if (!note) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-neutral-500">
        {noteLoading ? (
          <Loader2 className="animate-spin" />
        ) : (
          <>
            <FileText size={32} strokeWidth={1.5} />
            <p className="font-medium text-neutral-700 dark:text-neutral-300">Open a note</p>
            <p className="text-sm">Pick a markdown file from the sidebar, or create a new one.</p>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <span className="min-w-0 truncate text-xs text-neutral-500">
          {[...path, note.name].join(' / ')}
        </span>
        <span
          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] ${editing ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'}`}
        >
          {editing ? 'Editing' : 'Viewing'}
        </span>
        {noteLoading && <Loader2 size={14} className="animate-spin text-neutral-400" />}
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          {editing ? <Check size={15} /> : <Pencil size={15} />}
          {editing ? 'Done' : 'Edit'}
        </button>
      </div>
      <NoteEditor key={`${note.id}:${loadKey}`} note={note} />
    </div>
  )
}

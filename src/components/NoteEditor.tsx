import { Markdown } from '@tiptap/markdown'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { registerEditorFlush, useApp } from '../state'
import type { LoadedNote } from '../storage/types'
import { Toolbar } from './Toolbar'

const AUTOSAVE_MS = 1500

/**
 * One Tiptap editor for both modes: view mode is the same rendered document
 * with editing turned off, so switching modes doesn't change the layout.
 */
export function NoteEditor({ note }: { note: LoadedNote }) {
  const editing = useApp((s) => s.editing)
  const save = useApp((s) => s.save)
  const markUnsaved = useApp((s) => s.markUnsaved)
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: true, autolink: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown,
    ],
    content: note.markdown,
    contentType: 'markdown',
    editable: false,
    editorProps: {
      attributes: {
        class:
          'prose prose-neutral dark:prose-invert max-w-none focus:outline-none prose-headings:font-semibold prose-code:before:content-none prose-code:after:content-none prose-code:rounded prose-code:bg-neutral-100 prose-code:px-1 prose-code:py-0.5 prose-code:font-normal dark:prose-code:bg-neutral-800 prose-blockquote:font-normal prose-blockquote:not-italic prose-blockquote:text-neutral-600 dark:prose-blockquote:text-neutral-400 [&_blockquote_p]:before:content-none [&_blockquote_p]:after:content-none prose-li:my-0.5 [&_li>p]:my-0 prose-pre:bg-neutral-100 prose-pre:text-neutral-800 [&_pre_code]:bg-transparent [&_pre_code]:p-0 dark:prose-pre:bg-neutral-800 dark:prose-pre:text-neutral-100',
      },
    },
    onUpdate: ({ editor }) => {
      // Only user edits count; loading content or toggling modes doesn't.
      if (!editor.isEditable) return
      dirty.current = true
      markUnsaved()
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => flushRef.current(), AUTOSAVE_MS)
    },
  })

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    if (!dirty.current || !editor) return
    dirty.current = false
    void save(note.id, editor.getMarkdown())
  }, [editor, note.id, save])
  const flushRef = useRef(flush)
  useLayoutEffect(() => {
    flushRef.current = flush
  }, [flush])

  useEffect(() => {
    if (!editor) return
    editor.setEditable(editing)
    if (editing) editor.commands.focus('end')
    else flushRef.current()
  }, [editor, editing])

  // Save pending edits when switching notes or closing the editor, and let the
  // app flush them before it changes account or folder.
  useEffect(() => {
    registerEditorFlush(() => flushRef.current())
    return () => {
      registerEditorFlush(null)
      flushRef.current()
    }
  }, [])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {editing && editor && <Toolbar editor={editor} />}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={`mx-auto max-w-3xl px-6 py-8 md:px-10 ${editing ? 'cursor-text' : ''}`}>
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}

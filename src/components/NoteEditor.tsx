import Code from '@tiptap/extension-code'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react'
import { Selection } from '@tiptap/pm/state'
import { useSettings } from '../settings'
import { isModKey } from '../shortcuts'
import { registerEditor, useApp } from '../state'
import type { LoadedNote } from '../storage/types'
import { AttachmentBrowser } from './AttachmentBrowser'
import { AttachmentImage, Attachments } from './attachments'
import { BlockEditorUI } from './BlockEditor'
import { CodeBlockWithLanguage } from './codeBlock'
import { ChangeTracker, resetChanges } from './changeGutter'
import { ChangeGutter } from './ChangeGutterUI'
import { SlashCommands } from './slashCommands'
import { TableMenu } from './TableMenu'
import { TabKeys } from './tabKeys'
import { Toolbar } from './Toolbar'

const AUTOSAVE_MS = 1500

// Inline code without its Mod-e shortcut: Cmd/Ctrl+E switches edit mode instead.
const InlineCode = Code.extend({ addKeyboardShortcuts: () => ({}) })

/**
 * One Tiptap editor for both modes: view mode is the same rendered document
 * with editing turned off, so switching modes doesn't change the layout.
 */
export function NoteEditor({ note }: { note: LoadedNote }) {
  const editing = useApp((s) => s.editing)
  const save = useApp((s) => s.save)
  const markUnsaved = useApp((s) => s.markUnsaved)
  const editorStyle = useSettings((s) => s.editorStyle)
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const content = useRef<HTMLDivElement>(null)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ code: false, codeBlock: false, link: { openOnClick: true, autolink: true } }),
      InlineCode,
      CodeBlockWithLanguage,
      TaskList,
      TaskItem.configure({ nested: true }),
      // Markdown tables have no column widths, so columns aren't resizable.
      TableKit.configure({ table: { resizable: false } }),
      AttachmentImage,
      Attachments,
      Markdown,
      SlashCommands,
      TabKeys,
      ChangeTracker,
      // Hint on the empty line under the cursor, in block style only.
      Placeholder.configure({
        placeholder: ({ node }) =>
          useSettings.getState().editorStyle === 'blocks' && node.type.name === 'paragraph'
            ? 'Type “/” for commands'
            : '',
      }),
    ],
    content: note.markdown,
    contentType: 'markdown',
    editable: false,
    editorProps: {
      attributes: {
        class:
          'prose prose-neutral dark:prose-invert max-w-none focus:outline-none prose-headings:font-semibold prose-code:before:content-none prose-code:after:content-none prose-code:rounded prose-code:bg-neutral-100 prose-code:px-1 prose-code:py-0.5 prose-code:font-normal dark:prose-code:bg-neutral-800 prose-blockquote:font-normal prose-blockquote:not-italic prose-blockquote:text-neutral-600 dark:prose-blockquote:text-neutral-400 [&_blockquote_p]:before:content-none [&_blockquote_p]:after:content-none prose-li:my-0.5 [&_li>p]:my-0 [&_td>p]:my-0 [&_th>p]:my-0 prose-pre:bg-neutral-100 prose-pre:text-neutral-800 [&_pre_code]:bg-transparent [&_pre_code]:p-0 dark:prose-pre:bg-neutral-800 dark:prose-pre:text-neutral-100',
      },
    },
    // Let plugins that normalize the document (like the empty paragraph added
    // after a trailing code block) run now, while read-only, so their change
    // doesn't count as an edit later.
    onCreate: ({ editor }) => editor.view.dispatch(editor.state.tr),
    onUpdate: ({ editor }) => {
      // Only user edits count; loading content or toggling modes doesn't.
      if (!editor.isEditable) return
      dirty.current = true
      markUnsaved()
      window.clearTimeout(timer.current)
      if (useSettings.getState().autoSave) {
        timer.current = window.setTimeout(() => flushRef.current(), AUTOSAVE_MS)
      }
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
    // emitUpdate=false: toggling modes is not an edit, so it must not mark the note unsaved.
    editor.setEditable(editing, false)
    if (editing) {
      // Changed-line markers compare against the note as it was when editing started.
      editor.view.dispatch(resetChanges(editor.state))
      // Focus right away (Tiptap's focus() waits a frame), so typing straight
      // after clicking Edit or pressing Cmd/Ctrl+E isn't lost.
      editor.view.dispatch(editor.state.tr.setSelection(Selection.atEnd(editor.state.doc)))
      editor.view.focus()
    } else flushRef.current()
  }, [editor, editing])

  // Save pending edits when switching notes or closing the editor, and let the
  // app flush them before it changes account or folder.
  useEffect(() => {
    registerEditor({
      isDirty: () => dirty.current,
      flush: () => flushRef.current(),
      discard: () => {
        window.clearTimeout(timer.current)
        dirty.current = false
      },
    })
    return () => {
      registerEditor(null)
      flushRef.current()
    }
  }, [])

  // Turning auto save on saves edits made while it was off.
  useEffect(
    () =>
      useSettings.subscribe((s, prev) => {
        if (s.autoSave && !prev.autoSave) flushRef.current()
      }),
    [],
  )

  // Cmd/Ctrl+S works like the Save button: save, then back to view mode.
  // (The browser's "Save page" dialog is blocked in App.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isModKey(e, 's')) return
      e.preventDefault()
      const { editing, setEditing } = useApp.getState()
      if (editing) setEditing(false) // Leaving edit mode saves.
      else flushRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // In edit mode, a click on blank space around the text (margins, below the
  // last line) puts the cursor at the nearest spot instead of doing nothing.
  const focusFromBlank = (e: MouseEvent) => {
    if (!editing || !editor || e.button !== 0) return
    const dom = editor.view.dom
    if (dom.contains(e.target as Node)) return
    // Leave the scrollbar alone.
    const area = e.currentTarget
    if (e.clientX - area.getBoundingClientRect().left >= area.clientWidth) return
    e.preventDefault() // Keep focus from leaving the editor.
    const rect = dom.getBoundingClientRect()
    if (e.clientY >= rect.bottom) {
      editor.commands.focus('end')
      return
    }
    if (e.clientY < rect.top) {
      editor.commands.focus('start')
      return
    }
    // Beside the text: use the closest position on the same line.
    const pos = editor.view.posAtCoords({
      left: Math.min(Math.max(e.clientX, rect.left + 1), rect.right - 1),
      top: e.clientY,
    })
    // Passing the position to focus() sets it after focusing, so the browser
    // doesn't restore its old cursor over it.
    editor.commands.focus(pos ? pos.pos : 'end')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {editing && editor && editorStyle === 'toolbar' && <Toolbar editor={editor} />}
      {editing && editor && editorStyle === 'blocks' && <BlockEditorUI editor={editor} />}
      {editing && <AttachmentBrowser />}
      {editing && editor && <TableMenu editor={editor} />}
      <div className={`min-h-0 flex-1 overflow-y-auto ${editing ? 'cursor-text' : ''}`} onMouseDown={focusFromBlank}>
        <div ref={content} className="relative mx-auto max-w-3xl px-6 py-8 md:px-10">
          {editing && editor && <ChangeGutter editor={editor} container={content} />}
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  )
}

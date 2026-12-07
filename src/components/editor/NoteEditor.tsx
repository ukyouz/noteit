import Code from '@tiptap/extension-code'
import Highlight from '@tiptap/extension-highlight'
import Link from '@tiptap/extension-link'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from 'react'
import { Selection } from '@tiptap/pm/state'
import { linkIconType } from '../../notes/attachmentPaths'
import { noteIdFromTitle, parseNoteHref, type LinkMap } from '../../notes/noteLinks'
import { useSettings } from '../../settings'
import { useWide } from '../../utils/useWide'
import { isModKey } from '../../utils/shortcuts'
import { splitFrontmatter, withFront } from '../../notes/frontmatter'
import { registerEditor, useApp } from '../../state'
import { tagOfItem } from '../../notes/tagTree'
import type { LoadedNote } from '../../backends/types'
import { Backlinks } from '../Backlinks'
import { FloatingPanel } from '../FloatingPanel'
import { closeNoteMenu, NoteMenuItems, useNoteMenu, useSplitFocus } from '../noteMenu'
import { Toc } from '../Toc'
import { AttachmentImage, Attachments, activeEditor } from '../../editorExtensions/imageExtension'
import { ImageUpload } from './imageUpload'
import { BlockEditorUI } from './BlockEditor'
import { CodeBlockWithLanguage } from '../codeBlock'
import { DetailsContent, DetailsMd, DetailsSummary } from '../../editorExtensions/details'
import { BlockShortcuts } from '../blockShortcuts'
import { ChangeTracker, resetChanges } from '../../editorExtensions/changeGutter'
import { ChangeGutter } from './ChangeGutterUI'
import { SlashCommands } from '../../editorExtensions/slashCommands'
import { LinkMenu } from './LinkMenu'
import { NoteLinkClicks } from '../../editorExtensions/noteLinkClicks'
import { closeNoteSuggest, NoteSuggest } from '../../editorExtensions/noteSuggest'
import { NoteSuggestMenu } from './NoteSuggestMenu'
import { PasteLinkOnSelection } from '../../editorExtensions/pasteLink'
import { repairDocument } from '../../editorExtensions/repairDocument'
import { ListItemSameNumber } from '../../editorExtensions/orderedListOnes'
import { TableMenu } from './TableMenu'
import { TabKeys } from '../../editorExtensions/tabKeys'
import { SubscriptMd, SuperscriptMd } from '../../editorExtensions/subSup'
import { Toolbar } from './Toolbar'
import { TagBar } from '../TagBar'
import { TagNotes } from '../TagNotes'
import { NoteInfo, countWords } from '../NoteInfo'
import { PanelResizeHandle, TocResizeHandle } from '../SidebarResizeHandle'
import { FindBar } from './FindBar'
import { SearchReplace } from '../../editorExtensions/searchReplace'
import { FirefoxBreakCaret } from '../../editorExtensions/firefoxBreakCaret'
import { useT } from '../../i18n'
import { TocToggle } from '../TocToggle'

const AUTOSAVE_MS = 1500

// Inline code without its Mod-e shortcut: Cmd/Ctrl+E switches edit mode instead.
const InlineCode = Code.extend({ addKeyboardShortcuts: () => ({}) })

// Links carry their kind (data-link-type: a kind of file, or a web page) for an icon in front; see index.css.
// Links to other notes get none.
const IconLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // A link to another note keeps the note's id in its title ("id:…"):
      // shown as data-note-id for clicks to use, not as a tooltip.
      title: {
        default: null,
        parseHTML: (el) => el.getAttribute('title') ?? (el.dataset.noteId ? `id:${el.dataset.noteId}` : null),
        renderHTML: (attrs) => {
          const id = noteIdFromTitle(attrs.title)
          if (id) return { 'data-note-id': id }
          return attrs.title ? { title: attrs.title } : {}
        },
      },
      fileType: {
        default: null,
        parseHTML: () => null,
        // Worked out from the address each time, so it follows edits to it.
        renderHTML: (attrs) => {
          const type = parseNoteHref(attrs.href) ? null : linkIconType(attrs.href)
          return type ? { 'data-link-type': type } : {}
        },
      },
    }
  },
})

/** The side columns slide open and shut, but follow a drag on their edge at once. */
const PANEL_SLIDE = 'transition-[width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none [body[data-resizing]_&]:transition-none'

/**
 * One Tiptap editor for both modes: view mode is the same rendered document
 * with editing turned off, so switching modes doesn't change the layout.
 */
export function NoteEditor({ note }: { note: LoadedNote }) {
  const t = useT()
  const editing = useApp((s) => s.editing)
  const save = useApp((s) => s.save)
  const markUnsaved = useApp((s) => s.markUnsaved)
  const editorStyle = useSettings((s) => s.editorStyle)
  const fullWidth = useSettings((s) => s.fullWidth)
  // Markdown mode: the note's text in a plain text box, saved exactly as typed.
  // Side by side: the markdown text with the formatted note beside it, both
  // editable, over either mode (turned off, the editor is back in that mode).
  const split = useSettings((s) => s.sideBySide) && editing
  const raw = useApp((s) => s.editing && s.rawMode) || split
  // Plaintext mode alone: only the text box shows, without the side panels.
  const textOnly = raw && !split
  const splitRef = useRef(split)
  splitRef.current = split
  const previewTimer = useRef<number | undefined>(undefined)
  /** Side by side below md: the half showing. */
  const [pane, setPane] = useState<'preview' | 'text'>('text')
  const textBox = useRef<HTMLTextAreaElement>(null)
  const [rawText, setRawText] = useState('')
  const rawStart = useRef('')
  /** The text of the latest edits made in markdown mode, until rich edits replace them. */
  const rawEdits = useRef<string | null>(null)
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const content = useRef<HTMLDivElement>(null)
  // The frontmatter (tags and fields) is kept apart from the text in the editor
  // and put back on save, so the editor neither shows nor rewrites it.
  const [front, setFront] = useState(() => splitFrontmatter(note.markdown).front)
  const frontRef = useRef(front)
  const isTagNote = useApp((s) => tagOfItem(note.id, s) !== null)
  const side = useWide()
  // Side by side needs room for two halves: narrower than this (the middle column, not the
  // window), they stack as tabs, one at a time.
  const [splitWide, setSplitWide] = useState(true)
  useLayoutEffect(() => {
    const el = content.current
    if (!el) return
    const measure = () => setSplitWide(el.clientWidth >= 768)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [split])
  const panelOpen = useSettings((s) => s.panelOpen)
  const tocOpen = useSettings((s) => s.tocOpen)
  const tocFloating = useSettings((s) => s.tocFloating)
  const tocWidth = useSettings((s) => s.tocWidth)
  const showToc = side && tocOpen
  const panelFloating = useSettings((s) => s.panelFloating)
  const closeToc = useCallback(() => useSettings.getState().setTocFloating(false), [])
  const closePanel = useCallback(() => useSettings.getState().setPanelFloating(false), [])
  // The note bar's menu (below 400px wide), floating like the panels.
  const menuOpen = useNoteMenu((s) => s.open)
  const panelWidth = useSettings((s) => (isTagNote ? s.tagPanelWidth : s.panelWidth))
  /** The find bar: closed, find only, or opened for replacing. */
  const [find, setFind] = useState<null | { mode: 'find' | 'replace'; at: number }>(null)

  // A floating panel belongs to the note it was opened on.
  useEffect(
    () => () => {
      useSettings.getState().setTocFloating(false)
      useSettings.getState().setPanelFloating(false)
    },
    [],
  )

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ code: false, codeBlock: false, link: false, listItem: false }),
      ListItemSameNumber,
      FirefoxBreakCaret,
      // Links open on click in view mode only (the browser follows them); in
      // edit mode a click puts the cursor in the link and LinkMenu shows.
      IconLink.configure({ openOnClick: false, autolink: true }),
      InlineCode,
      // ==text== in markdown.
      Highlight,
      SubscriptMd,
      SuperscriptMd,
      CodeBlockWithLanguage,
      DetailsMd,
      DetailsSummary,
      DetailsContent,
      BlockShortcuts,
      TaskList,
      TaskItem.configure({ nested: true }),
      // Markdown tables have no column widths, so columns aren't resizable.
      TableKit.configure({ table: { resizable: false } }),
      AttachmentImage,
      Attachments,
      ImageUpload,
      NoteLinkClicks,
      PasteLinkOnSelection,
      Markdown,
      SlashCommands,
      NoteSuggest,
      TabKeys,
      ChangeTracker,
      SearchReplace,
      // Hint on the empty line under the cursor, in block style only.
      Placeholder.configure({
        placeholder: ({ node }) =>
          useSettings.getState().editorStyle === 'blocks' && node.type.name === 'paragraph'
            ? 'Type “/” for commands'
            : '',
      }),
    ],
    content: splitFrontmatter(note.markdown).body,
    contentType: 'markdown',
    editable: false,
    editorProps: {
      // With the navbar at Top the page scrolls, and the name bar and toolbar stick
      // over the note's top: keep the cursor clear of them when following it.
      ...(useSettings.getState().navPosition === 'top' && {
        scrollMargin: { top: 110, bottom: 24, left: 5, right: 5 },
        scrollThreshold: { top: 110, bottom: 24, left: 5, right: 5 },
      }),
      attributes: {
        class:
          'prose prose-neutral dark:prose-invert max-w-none focus:outline-none prose-headings:font-semibold prose-code:before:content-none prose-code:after:content-none prose-code:rounded prose-code:bg-neutral-100 prose-code:px-1 prose-code:py-0.5 prose-code:font-normal dark:prose-code:bg-neutral-800 prose-blockquote:font-normal prose-blockquote:not-italic [&_blockquote_p]:before:content-none [&_blockquote_p]:after:content-none prose-li:my-0.5 [&_li>p]:my-0 [&_td>p]:my-0 [&_th>p]:my-0 [&_td_:is(ul,ol,li)]:my-0 [&_th_:is(ul,ol,li)]:my-0 prose-pre:bg-neutral-100 prose-pre:text-neutral-800 [&_pre_code]:bg-transparent [&_pre_code]:p-0 dark:prose-pre:bg-neutral-800 dark:prose-pre:text-neutral-100',
      },
    },
    // Fit the loaded markdown to the schema, and let plugins that normalize
    // the document (like the empty paragraph added after a trailing code
    // block) run now, while read-only, so neither counts as an edit later.
    onCreate: ({ editor }) => {
      repairDocument(editor)
      editor.view.dispatch(editor.state.tr)
    },
    onUpdate: ({ editor }) => {
      // Only user edits count; loading content or toggling modes doesn't.
      if (!editor.isEditable) return
      rawEdits.current = null
      // Side by side, edits in the preview show in the markdown text too.
      if (splitRef.current) {
        window.clearTimeout(previewTimer.current)
        setRawText(frontRef.current + editor.getMarkdown())
      }
      dirty.current = true
      markUnsaved()
      window.clearTimeout(timer.current)
      if (useSettings.getState().autoSave) {
        timer.current = window.setTimeout(() => flushRef.current(), AUTOSAVE_MS)
      }
    },
  })

  // Live word count of the text in the editor, for the panel's info.
  const words = useEditorState({
    editor,
    selector: ({ editor }) => (editor ? countWords(editor.state.doc.textBetween(0, editor.state.doc.content.size, ' ', ' ')) : 0),
  })

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    if (!dirty.current || !editor) return
    dirty.current = false
    // Edits made as markdown text save exactly as typed, not as the editor would rewrite them.
    const markdown = rawEdits.current ?? frontRef.current + editor.getMarkdown()
    rawEdits.current = null
    void save(note.id, markdown)
  }, [editor, note.id, save])
  const flushRef = useRef(flush)
  useLayoutEffect(() => {
    flushRef.current = flush
  }, [flush])

  // Leaving the app (switching away, closing the installed app) saves at once instead of
  // waiting for the timer; if the upload fails, the edit is kept on this device.
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === 'hidden' && dirty.current && useSettings.getState().autoSave) flushRef.current()
    }
    document.addEventListener('visibilitychange', leave)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', leave)
      window.removeEventListener('pagehide', leave)
    }
  }, [])

  // Give links new addresses (a linked note moved): an edit while editing; in
  // view mode only what's shown changes, and the app saves the file itself.
  const relink = useCallback(
    (map: LinkMap) => {
      if (!editor) return
      const { state } = editor
      const type = state.schema.marks.link
      const tr = state.tr
      state.doc.descendants((node, pos) => {
        const mark = node.isText ? node.marks.find((m) => m.type === type) : undefined
        const next = mark && map(mark.attrs.href as string, (mark.attrs.title as string | null) ?? null)
        if (!mark || !next) return
        tr.addMark(pos, pos + node.nodeSize, type.create({ ...mark.attrs, ...next }))
      })
      if (tr.docChanged) editor.view.dispatch(tr)
    },
    [editor],
  )
  const relinkRef = useRef(relink)
  useLayoutEffect(() => {
    relinkRef.current = relink
  }, [relink])

  useEffect(() => {
    activeEditor.current = editor
    return () => {
      if (activeEditor.current === editor) activeEditor.current = null
    }
  }, [editor])
  useEffect(() => {
    if (!editor) return
    // onCreate's repair comes a tick later than this effect: fit a note that loaded misfit
    // (a lone image as the last line) to the schema first, or the dispatches below throw.
    repairDocument(editor)
    // emitUpdate=false: toggling modes is not an edit, so it must not mark the note unsaved.
    editor.setEditable(editing, false)
    if (editing) {
      // Changed-line markers compare against the note as it was when editing started.
      editor.view.dispatch(resetChanges(editor.state))
      // Focus right away (Tiptap's focus() waits a frame), so typing straight
      // after clicking Edit or pressing Cmd/Ctrl+E isn't lost. Not on touch screens, where
      // focusing would open the keyboard at once.
      if (!window.matchMedia('(pointer: coarse)').matches) {
        editor.view.dispatch(editor.state.tr.setSelection(Selection.atEnd(editor.state.doc)))
        editor.view.focus()
      }
    } else {
      // The table and link menus only re-check on edits or cursor moves, so close them here.
      editor.view.dispatch(editor.state.tr.setMeta('tableMenu', 'hide').setMeta('linkMenu', 'hide'))
      flushRef.current()
    }
  }, [editor, editing])

  // Switching to markdown mode shows the text as saved when nothing changed yet,
  // so the file's own formatting is kept; switching back loads any text edits
  // into the rich editor.
  useEffect(() => {
    if (!editor) return
    if (raw) {
      const saved = useApp.getState().note
      const text =
        rawEdits.current ??
        (dirty.current ? frontRef.current + editor.getMarkdown() : saved?.id === note.id ? saved.markdown : note.markdown)
      rawStart.current = text
      setRawText(text)
      return () => {
        const edited = rawEdits.current
        if (edited !== null && edited !== rawStart.current) {
          const parts = splitFrontmatter(edited)
          frontRef.current = parts.front
          setFront(parts.front)
          editor.commands.setContent(parts.body, { contentType: 'markdown', emitUpdate: false })
          repairDocument(editor)
        }
      }
    }
  }, [editor, raw, note])

  // Side by side, the toolbar applies while the preview has focus.
  useEffect(() => {
    if (!editor || !split) return
    const onFocus = () => useSplitFocus.setState({ preview: true })
    editor.on('focus', onFocus)
    return () => {
      editor.off('focus', onFocus)
      useSplitFocus.setState({ preview: false })
    }
  }, [editor, split])

  // Tags and field values changed in the tag bar: an edit, like typing.
  const onFrontChange = (next: string) => {
    frontRef.current = next
    setFront(next)
    if (rawEdits.current !== null) rawEdits.current = withFront(rawEdits.current, () => next)
    // In markdown mode, the text box shows the new tags and fields too.
    if (raw) {
      setRawText((text) => {
        const updated = withFront(text, () => next)
        rawEdits.current = updated
        return updated
      })
    }
    dirty.current = true
    markUnsaved()
    window.clearTimeout(timer.current)
    if (useSettings.getState().autoSave) {
      timer.current = window.setTimeout(() => flushRef.current(), AUTOSAVE_MS)
    }
  }

  // The note's stored text can change while it's shown (a tag note's list of
  // notes, updated in the background); show its new frontmatter. Only when the
  // stored text changes: leaving edit mode must keep the edits on screen while
  // they upload. While editing, patchFront brings such changes in.
  const storedText = useRef(note.markdown)
  useEffect(() => {
    if (note.markdown === storedText.current) return
    storedText.current = note.markdown
    if (editing || dirty.current) return
    const next = splitFrontmatter(note.markdown).front
    frontRef.current = next
    setFront(next)
  }, [note.markdown, editing])

  const onRawChange = (text: string) => {
    setRawText(text)
    // Tags and fields typed in the text show in the tag panel.
    if (raw) {
      const nextFront = splitFrontmatter(text).front
      if (nextFront !== frontRef.current) {
        frontRef.current = nextFront
        setFront(nextFront)
      }
    }
    // The preview, the contents and the word count follow the text shortly after each change (not as an edit of its own).
    if (raw && editor) {
      window.clearTimeout(previewTimer.current)
      previewTimer.current = window.setTimeout(() => {
        editor.commands.setContent(splitFrontmatter(text).body, { contentType: 'markdown', emitUpdate: false })
        repairDocument(editor)
      }, 150)
    }
    rawEdits.current = text
    dirty.current = true
    markUnsaved()
    window.clearTimeout(timer.current)
    if (useSettings.getState().autoSave) {
      timer.current = window.setTimeout(() => flushRef.current(), AUTOSAVE_MS)
    }
  }

  // Tab indents by two spaces (a nested list level) instead of leaving the box.
  const onRawKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    // insertText keeps the browser's own undo working.
    document.execCommand('insertText', false, '  ')
  }

  // Save pending edits when switching notes or closing the editor, and let the
  // app flush them before it changes account or folder.
  useEffect(() => {
    registerEditor({
      isDirty: () => dirty.current,
      flush: () => flushRef.current(),
      discard: () => {
        window.clearTimeout(timer.current)
        rawEdits.current = null
        dirty.current = false
      },
      relink: (map) => relinkRef.current(map),
      patchFront: (change) => {
        const next = change(frontRef.current)
        if (next !== frontRef.current) {
          frontRef.current = next
          setFront(next)
        }
        if (rawEdits.current !== null) {
          rawEdits.current = withFront(rawEdits.current, change)
          setRawText(rawEdits.current)
        }
      },
    })
    return () => {
      registerEditor(null)
      closeNoteSuggest()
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

  // Cmd/Ctrl+F finds in the note; Cmd/Ctrl+Alt+F or Ctrl+H also opens replace.
  // Markdown mode leaves them to the browser, which finds in the text box.
  useEffect(() => {
    if (raw) return
    const onKey = (e: KeyboardEvent) => {
      const f = e.code === 'KeyF' || e.key.toLowerCase() === 'f'
      const h = e.code === 'KeyH' || e.key.toLowerCase() === 'h'
      const mod = e.metaKey || e.ctrlKey
      let mode: 'find' | 'replace' | null = null
      if (mod && !e.shiftKey && f) mode = e.altKey ? 'replace' : 'find'
      else if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && h) mode = 'replace'
      if (!mode) return
      e.preventDefault()
      setFind({ mode, at: e.timeStamp })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [raw])

  // In edit mode, a click on blank space around the text (margins, below the
  // last line) puts the cursor at the nearest spot instead of doing nothing.
  // Show a half (below md) and put the cursor in it, once it's no longer hidden.
  const showPane = (p: 'preview' | 'text') => {
    setPane(p)
    // No scrolling to the cursor: a tab click shouldn't throw the page to the end of the note.
    requestAnimationFrame(() => (p === 'text' ? textBox.current?.focus({ preventScroll: true }) : editor?.commands.focus(null, { scrollIntoView: false })))
  }

  const focusFromBlank = (e: MouseEvent) => {
    if (!editing || !editor || e.button !== 0) return
    const dom = editor.view.dom
    if (dom.contains(e.target as Node)) return
    // The tag bar's own boxes and buttons.
    if ((e.target as Element).closest?.('[data-tagbar]')) return
    // The block style's drag handle: preventing the default here would stop its drag.
    if ((e.target as Element).closest?.('.drag-handle')) return
    // Leave the scrollbar alone.
    const area = e.currentTarget
    if (e.clientX - area.getBoundingClientRect().left >= area.clientWidth) return
    e.preventDefault() // Keep focus from leaving the editor.
    // Side by side, focus may be in the markdown text: move it now, not a frame later
    // (Tiptap's focus() waits one), so the click always lands in the note.
    if (!editor.view.hasFocus()) editor.view.focus()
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

  // Wide panes: the toolbar tops the note's column only, so the contents and the
  // tags/attributes columns run up to the header beside it.
  const inCenter = side
  const barInGrid = !!(editing && editor && editorStyle === 'toolbar' && inCenter)
  return (
    <div data-note-col data-toolbar={editing && editorStyle === 'toolbar' && !inCenter ? '' : undefined} className="flex min-h-0 flex-1 flex-col">
      {editing && editor && editorStyle === 'toolbar' && !inCenter && <Toolbar editor={editor} />}
      {editing && (!raw || split) && editor && editorStyle === 'blocks' && <BlockEditorUI editor={editor} />}
      {/* Always mounted (they show only while editing): a bubble menu mounted with
          the cursor already in a table or link is shown, then detached by Tiptap's
          cleanup of the previous mount, and stays hidden until the cursor leaves. */}
      {editor && <TableMenu editor={editor} />}
      {editor && <LinkMenu editor={editor} />}
      {editing && (!raw || split) && <NoteSuggestMenu />}
      <div className="relative flex min-h-0 flex-1 flex-col">
      {find && !raw && editor && (
        <FindBar
          key={find.mode}
          editor={editor}
          editing={editing}
          withReplace={find.mode === 'replace'}
          focusAt={find.at}
          onClose={() => setFind(null)}
        />
      )}
      {/* Narrow panes: the contents, and the tags and attributes, float over the note. */}
      {!side && tocFloating && editor && (
        <FloatingPanel name="toc" label={t('Contents')} side="left" editing={editing} onClose={closeToc}>
          <Toc editor={editor} text={textOnly ? textBox : undefined} onPick={closeToc} />
        </FloatingPanel>
      )}
      {!side && panelFloating && (
        <FloatingPanel name="panel" label={t('Tag & attributes')} side="right" editing={editing} onClose={closePanel}>
          {(front || editing || isTagNote) && (
            <TagBar noteId={note.id} front={front} editing={editing} onChange={onFrontChange} side />
          )}
          <NoteInfo noteId={note.id} words={words} />
        </FloatingPanel>
      )}
      {menuOpen && (
        <FloatingPanel name="menu" label={t('Actions')} hideLabel side="right" editing={editing} onClose={closeNoteMenu}>
          <NoteMenuItems noteId={note.id} />
        </FloatingPanel>
      )}
      {/* A darker ground behind the note (also seen when scrolling past its ends), which sits on it like a sheet of paper. */}
      <div data-split-wide={split && splitWide ? '' : undefined} className={`group/split note-scroller min-h-0 flex-1 overflow-y-auto bg-white dark:bg-neutral-900 ${editing ? 'cursor-text' : ''} ${split ? 'data-split-wide:overflow-hidden' : ''}`} onMouseDown={raw ? undefined : focusFromBlank}>
        {/* Three columns, the note in the middle: the side columns share the free space
            equally, so the note keeps its place when a panel opens or closes, and only
            moves over when a panel needs more room than its half of the space. */}
        <div className={`grid min-h-full ${split ? 'group-data-split-wide/split:h-full group-data-split-wide/split:grid-rows-[minmax(0,1fr)]' : ''} grid-cols-[auto_minmax(0,1fr)_auto]`}>
        <div className="col-start-2 row-start-1 flex min-h-0 min-w-0 flex-col">
        {/* The toolbar lives in the centre column, so it runs between the side panels and follows them as they open, close or resize. */}
        {barInGrid && editor && <Toolbar editor={editor} className="sticky top-0 z-40" />}
        {/* The contents button, at the top-left of the note area just under the toolbar, staying put as the note scrolls. */}
        <div className={`relative z-10 hidden h-0 md:sticky md:block ${barInGrid ? 'md:top-(--toolbar-h) tabs-under-toolbar' : 'md:top-0 toc-btn'}`}><div className="absolute top-[calc((var(--note-bar-h)-2rem)/2)] left-2 max-[400px]:left-1"><TocToggle /></div></div>
        {/* One row: the contents slot, the note, a spacer. The slot and the spacer share the free
            space, and the slot is never narrower than the open contents panel, so the note
            only moves over when the panel needs the room, and follows it as it resizes. */}
        <div className="flex min-h-0 flex-1">
        <div
          aria-hidden={!showToc}
          inert={!showToc}
          style={{ minWidth: showToc ? tocWidth : 0 }}
          className={`relative min-w-0 overflow-x-clip transition-[min-width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none [body[data-resizing]_&]:transition-none ${fullWidth ? 'flex-none' : 'flex-1'}`}
        >
          {side && editor && (
            <aside aria-label={t('Contents')} style={{ width: tocWidth }} className={`absolute inset-y-0 left-0 transition-[translate,opacity] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none [body[data-resizing]_&]:transition-none ${showToc ? 'translate-x-0 border-r border-neutral-200 bg-neutral-50 opacity-100 dark:border-neutral-800 dark:bg-neutral-950' : 'pointer-events-none -translate-x-full opacity-0'}`}>
              {showToc && <TocResizeHandle />}
              <div className={`toc-sticky sticky max-h-[calc(100dvh-6rem)] overflow-y-auto pt-[calc((var(--note-bar-h)-2rem)/2)] pb-8 pr-3 pl-4 ${barInGrid ? 'top-(--toolbar-h) tabs-under-toolbar' : 'top-0'}`}>
                <h2 className="mb-2 flex h-8 items-center pl-8 text-xs font-medium tracking-wide text-neutral-500 uppercase">{t('Contents')}</h2>
                <Toc editor={editor} text={textOnly ? textBox : undefined} />
              </div>
            </aside>
          )}
        </div>
        {/* Small screens: room on the left only for the block style's drag grip (20px, centred in it). */}
        <div ref={content} className={`relative flex min-w-0 flex-col bg-white dark:bg-neutral-900 ${fullWidth ? 'flex-1' : `w-full ${split ? 'max-w-[96rem]' : 'max-w-3xl'}`} ${
          split
            ? // Side by side (md and up), each half scrolls on its own, the full height of the pane.
              // Below md, one half at a time, picked by the headers.
              `group-data-split-wide/split:grid group-data-split-wide/split:min-h-0 group-data-split-wide/split:grid-cols-2 group-data-split-wide/split:grid-rows-[auto_minmax(0,1fr)]`
            : `pt-4 md:pt-8 pb-[calc(2rem+var(--safe-bot,0px))] pr-4 max-[400px]:pr-3 md:pr-10 md:pl-14 ${editing && editorStyle === 'blocks' && !raw ? 'blocks-gutter pl-10' : 'pl-4 max-[400px]:pl-3'}`
        }`}>
          {/* The bars sit on the note's left edge, clear of the drag grip dots. */}
          {editing && !raw && editor && (
            <ChangeGutter editor={editor} container={content} />
          )}
          {split && (
            // Side by side, each half's header; below md they're tabs showing one half at a time.
            <div role="tablist" aria-label={t('Side by side')} className={`sticky ${barInGrid ? 'top-(--toolbar-h) tabs-under-toolbar' : 'top-0'} z-10 flex shrink-0 items-end gap-0.5 border-b border-neutral-200 bg-white px-2 pt-1 group-data-split-wide/split:static group-data-split-wide/split:col-span-2 group-data-split-wide/split:grid group-data-split-wide/split:grid-cols-2 group-data-split-wide/split:gap-0 group-data-split-wide/split:px-0 dark:border-neutral-800 dark:bg-neutral-900`}>
              {(['preview', 'text'] as const).map((p) => (
                // Wide, each tab sits over its own half, both showing as selected.
                <div key={p} className="contents group-data-split-wide/split:flex group-data-split-wide/split:items-end group-data-split-wide/split:px-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={pane === p}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => showPane(p)}
                    className={`relative top-px flex-1 rounded-t-md border border-b-0 px-3 py-1 text-xs group-data-split-wide/split:flex-none group-data-split-wide/split:pointer-events-none group-data-split-wide/split:border-neutral-200 group-data-split-wide/split:bg-white group-data-split-wide/split:text-neutral-800 dark:group-data-split-wide/split:border-neutral-800 dark:group-data-split-wide/split:bg-neutral-900 dark:group-data-split-wide/split:text-neutral-200 ${
                      pane === p
                        ? 'border-neutral-200 bg-white text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200'
                        : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                    }`}
                  >
                    {p === 'preview' ? t('Preview') : t('Plaintext')}
                  </button>
                </div>
              ))}
            </div>
          )}
          {raw && (
            <textarea
              ref={textBox}
              autoFocus
              data-raw-markdown
              aria-label={t('Markdown text')}
              spellCheck={false}
              wrap="off"
              value={rawText}
              onChange={(e) => onRawChange(e.target.value)}
              onKeyDown={onRawKey}
              onFocus={() => useSplitFocus.setState({ preview: false })}
              style={{ fieldSizing: 'content' } as CSSProperties}
              className={`block min-h-[60vh] w-full resize-none bg-transparent font-mono text-base leading-6 md:text-sm text-neutral-800 outline-none dark:text-neutral-200 ${split ? `order-2 px-4 pt-4 pb-6 max-[400px]:px-3 group-data-split-wide/split:h-full group-data-split-wide/split:min-h-0 group-data-split-wide/split:overflow-y-auto group-data-split-wide/split:pb-8 group-data-split-wide/split:pr-10 group-data-split-wide/split:pl-10 group-data-split-wide/split:[field-sizing:fixed] ${pane === 'text' ? '' : 'group-[:not([data-split-wide])]/split:hidden'}` : ''}`}
            />
          )}
          {/* In view mode, hide the empty paragraph Tiptap keeps at the end of the
              document (after a heading, say) so it leaves no gap below the text. */}
          <div
            hidden={raw && !split}
            // Side by side, a click on blank space in this half focuses the formatted note.
            onMouseDown={split ? focusFromBlank : undefined}
            aria-label={split ? t('Preview') : undefined}
            className={
              split
                ? `order-1 min-w-0 pt-4 pb-6 pr-4 max-[400px]:pr-3 group-data-split-wide/split:h-full group-data-split-wide/split:overflow-y-auto group-data-split-wide/split:border-r group-data-split-wide/split:border-neutral-200 group-data-split-wide/split:pb-8 group-data-split-wide/split:pr-10 dark:border-neutral-800 ${editing && editorStyle === 'blocks' ? 'blocks-gutter pl-10 group-data-split-wide/split:pl-14' : 'pl-4 max-[400px]:pl-3 group-data-split-wide/split:pl-10'} ${pane === 'preview' ? '' : 'group-[:not([data-split-wide])]/split:hidden'} [&_.ProseMirror>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:hidden`
                : editing
                  ? ''
                  : '[&_.ProseMirror>p:last-child:has(>br.ProseMirror-trailingBreak:only-child)]:hidden'
            }
          >
            <EditorContent editor={editor} />
          </div>
          {!editing && isTagNote && <TagNotes noteId={note.id} front={front} />}
          {/* At the bottom of the pane under a short note (the column fills the pane's height).
              The negative margin takes it from the column's 2rem bottom padding to the
              panel's 1rem, so it lines up with the info section there. */}
          {!editing && (
            <div className="-mb-4 mt-auto pt-12">
              <Backlinks noteId={note.id} />
            </div>
          )}
        </div>
        {!fullWidth && <div className="flex-1" />}
        </div>
        </div>
        {/* Wide panes: tags and attributes in a column beside the note, staying in view.
            Kept mounted while closed so it can slide shut. */}
        {side && (
          <aside
            data-tagbar
            aria-label={t('Tags and attributes')}
            aria-hidden={!panelOpen}
            inert={!panelOpen}
            style={{ width: panelOpen ? panelWidth : 0 }}
            className={`relative col-start-3 row-start-1 flex min-w-0 shrink-0 flex-col justify-self-end ${panelOpen ? 'border-l border-neutral-200 dark:border-neutral-800' : ''} ${PANEL_SLIDE}`}
          >
            {panelOpen && <PanelResizeHandle tag={isTagNote} />}
            <div className="flex flex-1 justify-end overflow-x-clip">
              <div style={{ width: panelWidth }} className="flex shrink-0 flex-col">
                {/* Always headed, so the panel reads the same with or without tags. */}
                <div className="sticky top-0 pt-4 pb-8 pr-6 pl-5">
                  <h2 className="mb-3 text-xs font-medium tracking-wide text-neutral-500 uppercase">{t('Tag & attributes')}</h2>
                  {front || editing || isTagNote ? (
                    <TagBar noteId={note.id} front={front} editing={editing} onChange={onFrontChange} side visible={panelOpen} />
                  ) : (
                    <p className="text-sm text-neutral-400">{t('No tags or attributes')}</p>
                  )}
                </div>
                {/* Kept at the bottom of the panel, in view while the note scrolls. */}
                <div className="sticky bottom-0 mt-auto pr-6 pb-4 pl-5">
                  <NoteInfo noteId={note.id} words={words} />
                </div>
              </div>
            </div>
          </aside>
        )}
        </div>
      </div>
      </div>
    </div>
  )
}

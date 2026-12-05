import { Columns2, FileCode, FileText, ImagePlus, Loader2, ListTree, Info, MoreHorizontal, Pencil, Save, TextCursorInput, X } from 'lucide-react'
import { activeEditor, openAttachmentBrowser } from '../editorExtensions/imageExtension'
import { atBarEnd, atBarStart, barPadding, iconButton, iconOnlyBelowLarge, iconOnlyOnMobile } from './barStyles'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { togglePlaintext, toggleSideBySide, useNoteMenu, useRenameRequest } from './noteMenu'
import { useShallow } from 'zustand/react/shallow'
import { isModKey, modLabel } from '../utils/shortcuts'
import { useSettings } from '../settings'
import { allNotes, loadFolderOnce, pathOf, useApp } from '../state'
import { tagNotes, TAGS_DIR } from '../notes/tagTree'
import { openTag } from '../notes/tagIndex'
import { useWide } from '../utils/useWide'
import { useHistory } from '../notes/history'
import { HistoryToggle, RevisionBar, RevisionDiff } from './History'
import { NoteEditor } from './editor/NoteEditor'
import { useNoteSuggest } from '../editorExtensions/noteSuggest'
import { useSlash } from '../editorExtensions/slashCommands'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useT } from '../i18n'
import { Modal, modalButton, modalPrimaryButton } from './Modal'


export function NotePane() {
  const t = useT()
  const note = useApp((s) => s.note)
  const loadKey = useApp((s) => s.loadKey)
  const noteLoading = useApp((s) => s.noteLoading)
  const pendingNote = useApp((s) => !!s.pendingNote)
  const editing = useApp((s) => s.editing)
  const noteReadOnly = useApp((s) => s.noteReadOnly)
  const setEditing = useApp((s) => s.setEditing)
  const cancelEditing = useApp((s) => s.cancelEditing)
  const rawMode = useApp((s) => s.rawMode)
  // The toolbar has its own Markdown switch; block style has no toolbar, so it goes here.
  const split = useSettings((s) => s.sideBySide)
  const plain = rawMode
  const path = useApp(useShallow((s) => (s.note ? pathOf(s.note.id, s) : [])))
  const hasNote = !!note
  const historyOpen = useHistory((s) => !!note && s.noteId === note.id)
  // Below 400px wide, Edit, History, Rename and Plaintext mode fold into one menu.
  const tiny = useWide('(max-width: 399.98px)')

  // Cmd/Ctrl+E enters edit mode (Cmd/Ctrl+S saves and leaves it).
  useEffect(() => {
    if (!hasNote) return
    const onKey = (e: KeyboardEvent) => {
      if (!isModKey(e, 'e')) return
      e.preventDefault()
      useApp.getState().setEditing(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hasNote])

  // Esc cancels editing. It's caught before the editor sees it (the editor
  // marks every Esc as handled), except when something else needs it: the "/"
  // menu, a dialog, a form field, or an input method composing text.
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('input, textarea:not([data-raw-markdown]), select, [role="dialog"], [role="alertdialog"]')) return
      if (document.querySelector('[aria-modal="true"]') || useSlash.getState().rect || useNoteSuggest.getState().rect) return
      e.preventDefault()
      e.stopPropagation()
      void useApp.getState().cancelEditing()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editing])

  // A note from the address (first load, back or forward) shows loading at once, even over the last note.
  if (pendingNote || (!note && noteLoading)) return <LoadingNote />
  if (!note) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 overflow-auto p-8 text-center text-neutral-500">
        <FileText size={32} strokeWidth={1.5} />
        <p className="font-medium text-neutral-700 dark:text-neutral-300">{t('Open a note')}</p>
        <p className="text-sm">{t('Pick a markdown file from the sidebar, or create a new one.')}</p>
        <RecentNotesAndTags />
      </div>
    )
  }

  if (historyOpen) {
    return (
      <div className="flex min-w-0 flex-1 flex-col">
        <RevisionBar />
        <RevisionDiff />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className={`note-bar flex h-(--note-bar-h) shrink-0 items-center gap-2 border-b border-neutral-200 bg-white ${barPadding} dark:border-neutral-800 dark:bg-neutral-950`}>
        <TocToggle />
        {/* Insert an image or file: upload, pick from attachments, or paste a link. */}
        {editing && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => activeEditor.current && openAttachmentBrowser(activeEditor.current)}
            title={t('Insert image or file')}
            aria-label={t('Insert image or file')}
            className="-ml-1.5 flex size-8 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <ImagePlus size={18} />
          </button>
        )}
        <NoteTitle key={note.id} path={path} name={note.name} />
        {/* Left of the buttons, so the last one keeps its place at the bar's right edge. */}
        {noteLoading && <Loader2 size={14} className="shrink-0 animate-spin text-neutral-400" />}
        {/* Edit switches to edit mode; Save saves and switches back to view mode;
            Cancel switches back without saving. */}
        {tiny && <NoteMenu />}
        {editing && !tiny && (
          <button
            type="button"
            onClick={toggleSideBySide}
            aria-pressed={split}
            title={t('Show the preview beside the markdown text')}
            className={`flex shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2 h-8 text-sm ${iconOnlyOnMobile.button} ${split ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
          >
            <Columns2 size={16} />
            <span className={iconOnlyOnMobile.label}>{t('Side by side')}</span>
          </button>
        )}
        {editing && !tiny && (
          // 32px tall, like every button of the bar.
          // 8px padding, like the icon buttons, so its text sits as far from Cancel as the
          // page info icon from Save. On mobile (below md, where the sidebar becomes a drawer), only its icon.
          <button
            type="button"
            onClick={togglePlaintext}
            aria-pressed={plain}
            title={plain ? t('Back to the formatted editor') : t('Edit the markdown text')}
            className={`-ml-1.5 flex shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2 h-8 text-sm ${iconOnlyOnMobile.button} ${plain ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
          >
            <FileCode size={16} />
            <span className={iconOnlyOnMobile.label}>{t('Plaintext mode')}</span>
          </button>
        )}
        {/* History and Edit (Save then Cancel while editing, when History hides) sit close
            together, apart from the page info toggle; below lg (1024px) Cancel and Save
            show only their icons, in buttons the size of the panel toggles (32px). */}
        <div className="flex shrink-0 items-center gap-1">
        {/* Bordered like Cancel: a button of the Edit group, not a panel toggle. */}
        {!tiny && <HistoryToggle noteId={note.id} className={outlineButton} labelClassName={iconOnlyBelowLarge.label} />}
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          // Saves need the note's version, which loads after its text.
          disabled={!editing && (noteLoading || noteReadOnly)}
          title={editing ? `${t('Save')} (${modLabel}S)` : noteReadOnly ? t("Can't edit: this note's details didn't load") : `${t('Edit')} (${modLabel}E)`}
          // Teal text and edge (not filled): the main action (Edit, then Save), shaped like its neighbours.
          className={`flex shrink-0 items-center gap-1.5 rounded-md border border-teal-600 px-3 h-8 text-sm font-medium text-teal-700 hover:bg-teal-50 ${iconOnlyBelowLarge.button} disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent dark:border-teal-500 dark:text-teal-400 dark:hover:bg-teal-950`}
        >
          {editing ? <Save size={16} /> : <Pencil size={16} />}
          <span className={iconOnlyBelowLarge.label}>{editing ? t('Save') : t('Edit')}</span>
        </button>
        {editing && (
          <button
            type="button"
            onClick={() => void cancelEditing()}
            title={t('Cancel (Esc)')}
            className={outlineButton}
          >
            <X size={16} />
            <span className={iconOnlyBelowLarge.label}>{t('Cancel')}</span>
          </button>
        )}
        </div>
        <PanelToggle />
      </div>
      {/* Keyed by load, not id: a new note's temporary id becomes its real id
          without remounting the editor (which would drop what was typed). */}
      <EditorErrorBoundary key={loadKey} markdown={note.markdown}>
        <NoteEditor note={note} />
      </EditorErrorBoundary>
    </div>
  )
}

/** A bordered button beside Edit/Save (History, Cancel): labelled from lg, icon only below. */
const outlineButton = `flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-neutral-300 px-3 text-sm text-neutral-600 hover:bg-neutral-100 ${iconOnlyBelowLarge.button} dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800`

const toggleClass = (on: boolean) =>
  `${iconButton} ${on ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'}`

/** Shows or hides the table of contents. In the header while a note loads too, as it's always there. */
function TocToggle() {
  const t = useT()
  const wide = useWide()
  const tocOpen = useSettings((s) => (wide ? s.tocOpen : s.tocFloating))
  const setTocOpen = useSettings((s) => (wide ? s.setTocOpen : s.setTocFloating))
  const label = tocOpen ? t('Hide contents') : t('Show contents')
  return (
    <button
      type="button"
      data-panel-toggle="toc"
      onClick={() => setTocOpen(!tocOpen)}
      aria-pressed={tocOpen}
      title={label}
      aria-label={label}
      className={`${atBarStart} ${toggleClass(tocOpen)}`}
    >
      <ListTree size={16} />
    </button>
  )
}

/** Shows or hides the tags and attributes panel; wide windows keep it beside the note (remembered), narrow ones float it. */
function PanelToggle() {
  const t = useT()
  const wide = useWide()
  const panelOpen = useSettings((s) => (wide ? s.panelOpen : s.panelFloating))
  const setPanelOpen = useSettings((s) => (wide ? s.setPanelOpen : s.setPanelFloating))
  const label = panelOpen ? t('Hide tags and attributes') : t('Show tags and attributes')
  return (
    <button
      type="button"
      data-panel-toggle="panel"
      onClick={() => setPanelOpen(!panelOpen)}
      aria-pressed={panelOpen}
      title={label}
      aria-label={label}
      // Pulled right as the contents toggle is pulled left: its icon sits as far from
      // the bar's right edge as that one's from the left.
      className={`${atBarEnd} ${toggleClass(panelOpen)}`}
    >
      <Info size={16} />
    </button>
  )
}

/** Widths of the placeholder lines, ragged like a paragraph's. */
const SKELETON_LINES = ['92%', '100%', '85%', '96%', '60%', '0%', '88%', '100%', '74%']

/**
 * The note being opened, before its text arrives: its name and an empty page
 * with a spinner, shown the moment it's clicked.
 */
function LoadingNote() {
  const t = useT()
  const name = useApp((s) => {
    const id = s.selectedId
    const parent = id ? s.parentOf[id] : undefined
    return (parent ? s.children[parent]?.find((i) => i.id === id)?.name : undefined) ?? ''
  })
  const path = useApp(useShallow((s) => (s.selectedId ? pathOf(s.selectedId, s) : [])))
  // Opening from the address: its folders and name come from there.
  const pending = useApp((s) => s.pendingNote)
  const item = pending ? { name: pending[pending.length - 1], path: pending.slice(0, -1) } : { name, path }
  return (
    <div className="flex min-w-0 flex-1 flex-col" aria-busy="true">
      <div className={`note-bar flex h-(--note-bar-h) shrink-0 items-center gap-2 border-b border-neutral-200 bg-white ${barPadding} dark:border-neutral-800 dark:bg-neutral-950`}>
        <TocToggle />
        <h2 className="mr-auto -ml-1 max-[400px]:ml-0.75 flex min-w-0 items-center text-xs" title={[...item.path, item.name].join('/')}>
          {item.path.length > 0 && <span className="min-w-0 shrink-[999] truncate text-neutral-400">{item.path.join('/')}/</span>}
          <span className="min-w-0 truncate text-neutral-900 dark:text-neutral-100">{item.name}</span>
        </h2>
        <Loader2 size={14} className="shrink-0 animate-spin text-neutral-400" />
        <PanelToggle />
      </div>
      <div className="note-scroller min-h-0 flex-1 overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col bg-white px-4 py-8 shadow-sm max-[400px]:px-3 md:px-14 dark:bg-neutral-900">
          {/* Grey bars where the text will be, a light band sweeping across until it arrives. */}
          <div className="space-y-3" role="status" aria-label={t('Loading note')}>
            <div className="skeleton mb-6 h-7 w-2/5 rounded" />
            {SKELETON_LINES.map((width, i) => (
              <div key={i} style={{ width }} className="skeleton h-3.5 rounded" />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const NOTE_EXT = /\.(md|markdown)$/i

/** Below 400px wide: opens the note menu (see noteMenu.tsx), a floating panel like the note info. */
function NoteMenu() {
  const t = useT()
  const open = useNoteMenu((s) => s.open)
  return (
    <button
      type="button"
      data-panel-toggle="menu"
      onClick={() => useNoteMenu.setState({ open: !open })}
      aria-expanded={open}
      title={t('More')}
      aria-label={t('More')}
      className={`shrink-0 ${toggleClass(open)}`}
    >
      <MoreHorizontal size={16} />
    </button>
  )
}

/**
 * The note's folder path and file name, with a pencil button to rename it: in place,
 * or below 400px wide (too little room in the bar) in a popup.
 */
function NoteTitle({ path, name }: { path: string[]; name: string }) {
  const t = useT()
  const tiny = useWide('(max-width: 399.98px)')
  // The name being typed (without its extension), while renaming.
  const [draft, setDraft] = useState<string | null>(null)
  const ext = name.match(NOTE_EXT)?.[0] ?? ''
  // Rename from the note menu (below 400px, where the pencil folds into it).
  const asked = useRenameRequest((s) => s.n)
  const seen = useRef(asked)
  useEffect(() => {
    if (asked === seen.current) return
    seen.current = asked
    setDraft(name.replace(NOTE_EXT, ''))
  }, [asked, name])

  const commit = () => {
    if (draft === null) return
    // A name that can't be used keeps the box open to fix it (the error says why).
    if (useApp.getState().renameNote(draft)) setDraft(null)
  }

  const nameInput = (
    <input
      autoFocus
      aria-label={t('Note name')}
      value={draft ?? ''}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      // In the popup, leaving the box doesn't rename: Rename or Enter does.
      onBlur={tiny ? undefined : commit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          // Keep Esc from also cancelling edit mode.
          e.preventDefault()
          e.stopPropagation()
          setDraft(null)
        }
      }}
      style={tiny ? undefined : ({ fieldSizing: 'content' } as CSSProperties)}
      className={tiny ? 'min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700' : 'max-w-80 min-w-16 rounded bg-neutral-100 px-1 py-0.5 outline-none focus:ring-1 focus:ring-teal-600 dark:bg-neutral-800'}
    />
  )

  return (
    <div className="mr-auto flex min-w-0 items-center gap-1">
      <h2 className="flex min-w-0 items-center text-xs" title={[...path, name].join('/')}>
        {path.length > 0 && <span className="min-w-0 shrink-[999] truncate text-neutral-400">{path.join('/')}/</span>}
        {draft === null || tiny ? (
          <span className="min-w-0 truncate text-neutral-900 dark:text-neutral-100">{name}</span>
        ) : (
          <span className="flex min-w-0 items-center text-neutral-900 dark:text-neutral-100">
            {nameInput}
            <span className="text-neutral-400">{ext}</span>
          </span>
        )}
      </h2>
      {draft === null && !tiny && (
        <button
          type="button"
          onClick={() => setDraft(name.replace(NOTE_EXT, ''))}
          title={t('Rename note')}
          aria-label={t('Rename note')}
          // Phones only (desktop renames from the explorer's menu). As big a target as the bar's other buttons (32px),
          // the icon still small beside the name; below 400px pulled 8px towards the name.
          className={`${iconButton} md:hidden max-[400px]:-ml-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200`}
        >
          <TextCursorInput size={13} />
        </button>
      )}
      {tiny && draft !== null && (
        <Modal
          onClose={() => setDraft(null)}
          onSubmit={commit}
          title={t('Rename note')}
          footer={
            <>
              <button type="button" onClick={() => setDraft(null)} className={modalButton}>{t('Cancel')}</button>
              <button type="submit" className={modalPrimaryButton}>{t('Rename')}</button>
            </>
          }
        >
          <div className="flex items-center gap-1.5">
            {nameInput}
            <span className="shrink-0 text-sm text-neutral-400">{ext}</span>
          </div>
        </Modal>
      )}
    </div>
  )
}

/** The most recently changed notes and the workspace's tags, as quick ways in when no note is open. */
function RecentNotesAndTags() {
  const t = useT()
  const openNote = useApp((s) => s.openNote)
  // Computed from the tree, which only changes when it loads or is edited. (A selector
  // building new { item, path } objects on every read never compares equal, and loops.)
  const children = useApp((s) => s.children)
  const folder = useApp((s) => s.folder)
  // Folders load lazily and the tags folder is usually closed, so read it (and its
  // subfolders, for tags like project/noteit) once; nothing else is fetched here.
  const tagsFolderId = useApp((s) =>
    s.folder ? s.children[s.folder.id]?.find((i) => i.isFolder && i.name.toLowerCase() === TAGS_DIR)?.id : undefined,
  )
  useEffect(() => {
    if (!tagsFolderId) return
    const load = async (id: string): Promise<void> => {
      await loadFolderOnce(id)
      const subfolders = (useApp.getState().children[id] ?? []).filter((i) => i.isFolder)
      await Promise.all(subfolders.map((f) => load(f.id)))
    }
    void load(tagsFolderId).catch(() => {})
  }, [tagsFolderId])
  const recent = useMemo(
    () =>
      allNotes({ children, folder })
        .filter((n) => n.path[0]?.toLowerCase() !== TAGS_DIR)
        .sort((a, b) => (b.item.modifiedTime ?? '').localeCompare(a.item.modifiedTime ?? ''))
        .slice(0, 8),
    [children, folder],
  )
  // Strings compare equal between reads, so this one can be a shallow selector.
  const tags = useApp(useShallow((s) => tagNotes(s).map((n) => n.tag).sort((a, b) => a.localeCompare(b)).slice(0, 20)))
  if (!recent.length && !tags.length) return null
  return (
    <div className="mt-6 flex w-full max-w-sm flex-col gap-6 text-left">
      {recent.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-xs font-semibold text-neutral-500">{t('Recent notes')}</h2>
          <ul className="flex flex-col">
            {recent.map(({ item, path }) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void openNote(item)}
                  className="flex w-full min-w-0 items-baseline gap-2 rounded-md px-2 py-1 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span className="truncate text-neutral-800 dark:text-neutral-200">{item.name.replace(/\.(md|markdown)$/i, '')}</span>
                  {path.length > 0 && <span className="truncate text-xs text-neutral-400">{path.join(' / ')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tags.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-xs font-semibold text-neutral-500">{t('Tags')}</h2>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => void openTag(tag)}
                className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs text-teal-800 hover:bg-teal-100 dark:bg-teal-900/40 dark:text-teal-300 dark:hover:bg-teal-900/70"
              >
                #{tag}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/**
 * If the editor throws on a note, show the error and the note's text here instead of
 * leaving the whole app blank; the rest of the app keeps working.
 */
class EditorErrorBoundary extends Component<{ markdown: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('The editor failed on this note:', error, info.componentStack)
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 text-sm">
        <p className="font-medium text-red-600 dark:text-red-400">This note couldn't be opened in the editor.</p>
        <pre className="overflow-x-auto rounded-md bg-neutral-100 p-3 text-xs whitespace-pre-wrap dark:bg-neutral-900">{error.stack ?? error.message}</pre>
        <p className="text-neutral-500">The file itself is untouched. Its text:</p>
        <textarea readOnly value={this.props.markdown} className="min-h-40 w-full rounded-md border border-neutral-300 bg-transparent p-3 font-mono text-xs dark:border-neutral-700" />
      </div>
    )
  }
}

import { FileCode, FileText, Loader2, ListTree, Info, Pencil, Save, X } from 'lucide-react'
import { atBarEnd, atBarStart, barPadding, iconButton, iconOnlyBelowLarge, iconOnlyOnMobile } from './barStyles'
import { useEffect, useState, type CSSProperties } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { isModKey, modLabel } from '../shortcuts'
import { useSettings } from '../settings'
import { pathOf, useApp } from '../state'
import { useWide } from '../useWide'
import { useHistory } from '../history'
import { HistoryToggle, RevisionBar, RevisionDiff } from './History'
import { NoteEditor } from './NoteEditor'
import { useNoteSuggest } from './noteSuggest'
import { useSlash } from './slashCommands'
import { useT } from '../i18n'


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
  const setRawMode = useApp((s) => s.setRawMode)
  // The toolbar has its own Markdown switch; block style has no toolbar, so it goes here.
  const headerRawSwitch = useSettings((s) => s.editorStyle === 'blocks')
  const path = useApp(useShallow((s) => (s.note ? pathOf(s.note.id, s) : [])))
  const hasNote = !!note
  const historyOpen = useHistory((s) => !!note && s.noteId === note.id)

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
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-neutral-500">
        <FileText size={32} strokeWidth={1.5} />
        <p className="font-medium text-neutral-700 dark:text-neutral-300">{t('Open a note')}</p>
        <p className="text-sm">{t('Pick a markdown file from the sidebar, or create a new one.')}</p>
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
      <div className={`note-bar flex h-(--note-bar-h) shrink-0 items-center gap-3 border-b border-neutral-200 bg-white ${barPadding} dark:border-neutral-800 dark:bg-neutral-950`}>
        <TocToggle />
        <NoteTitle key={note.id} path={path} name={note.name} />
        {/* Left of the buttons, so the last one keeps its place at the bar's right edge. */}
        {noteLoading && <Loader2 size={14} className="shrink-0 animate-spin text-neutral-400" />}
        {/* Edit switches to edit mode; Save saves and switches back to view mode;
            Cancel switches back without saving. */}
        {editing && headerRawSwitch && (
          // 32px tall, like every button of the bar.
          // 8px padding, like the icon buttons, so its text sits as far from Cancel as the
          // page info icon from Save. On mobile (below md, where the sidebar becomes a drawer), only its icon.
          <button
            type="button"
            onClick={() => setRawMode(!rawMode)}
            aria-pressed={rawMode}
            title={rawMode ? t('Back to the formatted editor') : t('Edit the markdown text')}
            className={`flex shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2 h-8 text-sm ${iconOnlyOnMobile.button} ${rawMode ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'}`}
          >
            <FileCode size={16} />
            <span className={iconOnlyOnMobile.label}>{t('Edit plaintext')}</span>
          </button>
        )}
        {/* History and Edit (Save then Cancel while editing, when History hides) sit close
            together, apart from the page info toggle; below lg (1024px) Cancel and Save
            show only their icons, in buttons the size of the panel toggles (32px). */}
        <div className="flex shrink-0 items-center gap-1">
        {/* Bordered like Cancel: a button of the Edit group, not a panel toggle. */}
        <HistoryToggle noteId={note.id} className={outlineButton} labelClassName={iconOnlyBelowLarge.label} />
        <button
          type="button"
          onClick={() => setEditing(!editing)}
          // Saves need the note's version, which loads after its text.
          disabled={!editing && (noteLoading || noteReadOnly)}
          title={editing ? `Save (${modLabel}S)` : noteReadOnly ? "Can't edit: this note's details didn't load" : `Edit (${modLabel}E)`}
          // Teal: the main action (Edit, then Save).
          className={`flex shrink-0 items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-3 h-8 text-sm text-white hover:border-teal-700 hover:bg-teal-700 ${iconOnlyBelowLarge.button} disabled:cursor-not-allowed disabled:opacity-50 dark:border-teal-600 dark:bg-teal-600 dark:hover:border-teal-500 dark:hover:bg-teal-500`}
        >
          {editing ? <Save size={16} /> : <Pencil size={16} />}
          <span className={iconOnlyBelowLarge.label}>{editing ? 'Save' : 'Edit'}</span>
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
      <NoteEditor key={loadKey} note={note} />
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
      <div className={`note-bar flex h-(--note-bar-h) shrink-0 items-center gap-3 border-b border-neutral-200 bg-white ${barPadding} dark:border-neutral-800 dark:bg-neutral-950`}>
        <TocToggle />
        <h2 className="mr-auto -ml-1 flex min-w-0 items-center text-xs" title={[...item.path, item.name].join('/')}>
          {item.path.length > 0 && <span className="shrink-0 text-neutral-400">{item.path.join('/')}/</span>}
          <span className="truncate text-neutral-900 dark:text-neutral-100">{item.name}</span>
        </h2>
        <Loader2 size={14} className="shrink-0 animate-spin text-neutral-400" />
        <PanelToggle />
      </div>
      <div className="note-scroller min-h-0 flex-1 overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col bg-white px-4 py-8 shadow-sm md:px-14 dark:bg-neutral-900">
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

/** The note's folder path and file name, with a pencil button to rename it in place. */
function NoteTitle({ path, name }: { path: string[]; name: string }) {
  const t = useT()
  // The name being typed (without its extension), while renaming.
  const [draft, setDraft] = useState<string | null>(null)
  const ext = name.match(NOTE_EXT)?.[0] ?? ''

  const commit = () => {
    if (draft === null) return
    // A name that can't be used keeps the box open to fix it (the error says why).
    if (useApp.getState().renameNote(draft)) setDraft(null)
  }

  // 8px after the contents toggle (instead of the bar's 12px gap): the name then sits
  // 16px from its icon.
  return (
    <div className="mr-auto -ml-1 flex min-w-0 items-center gap-1">
      <h2 className="flex min-w-0 items-center text-xs" title={[...path, name].join('/')}>
        {path.length > 0 && <span className="shrink-0 text-neutral-400">{path.join('/')}/</span>}
        {draft === null ? (
          <span className="truncate text-neutral-900 dark:text-neutral-100">{name}</span>
        ) : (
          <span className="flex min-w-0 items-center text-neutral-900 dark:text-neutral-100">
            <input
              autoFocus
              aria-label={t('Note name')}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={commit}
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
              style={{ fieldSizing: 'content' } as CSSProperties}
              className="max-w-80 min-w-16 rounded bg-neutral-100 px-1 py-0.5 outline-none focus:ring-1 focus:ring-teal-600 dark:bg-neutral-800"
            />
            <span className="text-neutral-400">{ext}</span>
          </span>
        )}
      </h2>
      {draft === null && (
        <button
          type="button"
          onClick={() => setDraft(name.replace(NOTE_EXT, ''))}
          title={t('Rename note')}
          aria-label={t('Rename note')}
          // As big a target as the bar's other buttons (32px), the icon still small beside the name.
          className={`${iconButton} text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200`}
        >
          <Pencil size={13} />
        </button>
      )}
    </div>
  )
}

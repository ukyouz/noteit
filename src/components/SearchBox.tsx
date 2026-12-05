import { FileText, Loader2, Search, TextSearch, X } from 'lucide-react'
import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { isModKey, modLabel } from '../utils/shortcuts'
import { allNotes, searchNoteText, useApp, type NoteEntry, type TextHit } from '../state'
import { displayName, matchNames, matchRuns, recentNotes } from '../editorExtensions/noteMatch'
import { useT } from '../i18n'
import { menuSide, useNavAtBottom } from './navPlacement'
import { iconButton } from './barStyles'

type TextSearchState =
  | { status: 'loading'; query: string }
  | { status: 'done'; query: string; hits: TextHit[] }
  | { status: 'error'; query: string; message: string }

const optionClass = (active: boolean) =>
  `flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left ${active ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`

/** Text with the characters matching the query highlighted in pink. */
function Highlighted({ text, query }: { text: string; query?: string }) {
  if (!query?.trim()) return <>{text}</>
  return (
    <>
      {matchRuns(text, query).map((run, i) =>
        run.hit ? (
          <span key={i} className="font-semibold text-pink-600 dark:text-pink-400">
            {run.text}
          </span>
        ) : (
          <Fragment key={i}>{run.text}</Fragment>
        ),
      )}
    </>
  )
}

export function NoteLabel({ entry, query }: { entry: NoteEntry; query?: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="min-w-0 truncate">
        <Highlighted text={displayName(entry.item.name)} query={query} />
      </span>
      {entry.path.length > 0 && (
        <span className="min-w-0 flex-1 truncate text-xs text-neutral-500">
          <Highlighted text={entry.path.join(' / ')} query={query} />
        </span>
      )}
    </span>
  )
}

/**
 * The top bar's note search: a dropdown of notes whose name or folder matches
 * as you type, and a full-text search over note contents on request.
 * Collapsed to an icon until asked for (click or Cmd/Ctrl+P).
 */
export function SearchBox() {
  const t = useT()
  const atBottom = useNavAtBottom()
  const children = useApp((s) => s.children)
  const folder = useApp((s) => s.folder)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [active, setActive] = useState(0)
  const [loadingFolders, setLoadingFolders] = useState(false)
  // Full-text results; cleared when the query changes, which goes back to name matches.
  const [textSearch, setTextSearch] = useState<TextSearchState | null>(null)
  const searchRun = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()

  const query = text.trim()
  const notes = useMemo(() => allNotes({ children, folder }), [children, folder])
  // Name matches for the query, or recently modified notes while the query is empty.
  const nameMatches = useMemo(() => (query ? matchNames(notes, query) : recentNotes(notes)), [notes, query])

  // Name search needs every folder's contents, not just the expanded ones.
  const loadEverything = () => {
    setLoadingFolders(true)
    void useApp.getState().loadAllFolders().finally(() => setLoadingFolders(false))
  }

  const close = () => setOpen(false)

  const collapse = () => {
    searchRun.current++
    setText('')
    setTextSearch(null)
    setOpen(false)
    setExpanded(false)
  }

  // Focus the input once it mounts after expanding.
  useEffect(() => {
    if (expanded) input.current?.focus()
  }, [expanded])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Cmd/Ctrl+P jumps to the search box. (The browser's print dialog is blocked in App.)
  // Capture phase, so it still works while the note editor has focus.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!isModKey(e, 'p')) return
      e.preventDefault()
      setExpanded(true)
      input.current?.focus()
      input.current?.select()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const openEntry = ({ item }: NoteEntry) => {
    collapse()
    input.current?.blur()
    const app = useApp.getState()
    app.revealItem(item.id)
    void app.openNote(item)
  }

  const runTextSearch = async () => {
    if (!query) return
    const run = ++searchRun.current
    setTextSearch({ status: 'loading', query })
    setActive(0)
    try {
      await useApp.getState().loadAllFolders()
      const hits = await searchNoteText(query, allNotes(useApp.getState()))
      if (run === searchRun.current) setTextSearch({ status: 'done', query, hits })
    } catch (e) {
      if (run === searchRun.current) {
        setTextSearch({ status: 'error', query, message: e instanceof Error ? e.message : String(e) })
      }
    }
  }

  // Options: the full-text hits, or the name matches followed by "search contents"
  // (which needs a query).
  const textHits = textSearch?.status === 'done' ? textSearch.hits : []
  const optionCount = textSearch ? textHits.length : nameMatches.length + (query ? 1 : 0)
  const activate = (index: number) => {
    if (textSearch) {
      if (textHits[index]) openEntry(textHits[index])
    } else if (index < nameMatches.length) openEntry(nameMatches[index])
    else void runTextSearch()
  }
  const activeIndex = Math.min(active, optionCount - 1)
  const showList = open

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!showList) {
        setOpen(true)
        return
      }
      if (optionCount === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((activeIndex + step + optionCount) % optionCount)
    } else if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing) return
      e.preventDefault()
      if (!showList) setOpen(true)
      else activate(activeIndex)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (showList) close()
      else {
        collapse()
        input.current?.blur()
      }
    }
  }

  const optionProps = (index: number) => ({
    id: `${listId}-${index}`,
    role: 'option' as const,
    'aria-selected': index === activeIndex,
    onMouseEnter: () => setActive(index),
    onClick: () => activate(index),
    className: optionClass(index === activeIndex),
  })

  const status = (content: ReactNode) => (
    <p className="flex items-center gap-2 px-2 py-1.5 text-xs text-neutral-500">{content}</p>
  )

  return (
    <div
      ref={box}
      // Open, it fills the navbar's free space; on small screens it covers the whole navbar,
      // reaching the grid's outer edge (8px, 6px below 400px wide, like the sidebar's rows).
      className={`relative z-30 -ml-1 flex-1 ${
        expanded
          ? 'max-md:absolute max-md:inset-0 max-md:ml-0 max-md:flex max-md:items-center max-md:bg-(--navbar-bg) max-md:px-2 max-[400px]:px-1.5!'
          : ''
      }`}
    >
      {/* Collapsed, the box is just its icon; expanding slides the input out to the right. */}
      {/* The input and its list, which opens just past the navbar's border like its other menus. */}
      <div className="relative min-w-0 flex-1">
        <label
          title={expanded ? undefined : `${t('Search notes')} (${modLabel}P)`}
          // Focusing the input while the label is still folded scrolls it sideways (it clips its
          // content), which leaves the icon off its place once it has opened: keep it at the start.
          onScroll={(e) => {
            e.currentTarget.scrollLeft = 0
          }}
          className={`flex h-8 items-center gap-2 overflow-hidden rounded-md px-2 text-sm transition-[width,background-color] duration-200 ease-out ${
            expanded
              ? 'w-full bg-teal-700'
              : 'w-8 cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          {/* 32px square when folded, its icon 17px: like the bar's other buttons. */}
          <Search
            size={17}
            className={`shrink-0 transition-colors ${expanded ? 'text-neutral-400' : 'text-neutral-500'}`}
          />
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              searchRun.current++
              setText(e.target.value)
              setTextSearch(null)
              setActive(0)
              setOpen(true)
            }}
            onFocus={() => {
              setExpanded(true)
              loadEverything()
              setActive(0)
              setOpen(true)
            }}
            // Fold back to the icon when focus leaves an empty box.
            onBlur={(e) => {
              if (!e.currentTarget.value.trim()) collapse()
            }}
            // Reopen after Escape or picking a note while focus stayed in the box.
            onClick={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={t('Search notes')}
            title={`${t('Search notes')} (${modLabel}P)`}
            aria-label={t('Search notes')}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={showList && optionCount > 0 ? `${listId}-${activeIndex}` : undefined}
            className={`w-full min-w-0 bg-transparent outline-none placeholder:text-neutral-400 ${expanded ? '' : 'cursor-pointer'}`}
          />
          {/* Clears the text, at the box's right end (flush with its edge); focus stays in the box. */}
          {expanded && text && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault()
                searchRun.current++
                setText('')
                setTextSearch(null)
                setActive(0)
                input.current?.focus()
              }}
              aria-label={t('Clear search')}
              title={t('Clear search')}
              className={`-mr-2 ${iconButton} text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800`}
            >
              <X size={17} />
            </button>
          )}
          {/* Small screens, once the box is empty: closes the open search, in the same place. */}
          {expanded && !text && (
            <button
              type="button"
              // Keep focus in the input until the click lands, so the box doesn't fold first.
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault()
                collapse()
                input.current?.blur()
              }}
              aria-label={t('Close search')}
              // A shade darker than the box on hover (the box itself is neutral-100 / 900).
              className={`-mr-2 ${iconButton} text-neutral-500 hover:bg-neutral-200 md:hidden dark:hover:bg-neutral-800`}
            >
              <X size={17} />
            </button>
          )}
        </label>
        {showList && (
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={textSearch ? t('Notes containing the text') : query ? t('Matching notes') : t('Recent notes')}
            // Keep focus in the input while clicking options.
            onMouseDown={(e) => e.preventDefault()}
            // On small screens the list joins the input's edge, at the input's width.
            className={`navbar-popup absolute left-0 z-20 ${menuSide(atBottom)} max-h-[min(28rem,70vh)] w-full min-w-72 overflow-y-auto rounded-popup border border-neutral-200 bg-white p-1 text-sm shadow-lg max-md:min-w-0 ${atBottom ? 'rounded-b-none border-b-0' : 'rounded-t-none border-t-0'} dark:border-neutral-800 dark:bg-neutral-900`}
          >
            {textSearch ? (
              <>
                <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-neutral-500">
                  <span className="truncate">{t('Notes containing “{query}”', { query: textSearch.query })}</span>
                  <button
                    type="button"
                    onClick={() => {
                      searchRun.current++
                      setTextSearch(null)
                      setActive(0)
                    }}
                    className="shrink-0 rounded px-1 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                  >
                    {t('Back to names')}
                  </button>
                </div>
                {textSearch.status === 'loading' &&
                  status(
                    <>
                      <Loader2 size={13} className="animate-spin" /> {t('Searching note contents…')}
                    </>,
                  )}
                {textSearch.status === 'error' && status(<span className="text-red-600 dark:text-red-400">{t('Search failed: {message}', { message: textSearch.message })}</span>)}
                {textSearch.status === 'done' && textSearch.hits.length === 0 && status(t('No notes contain this text.'))}
                {textSearch.status === 'done' &&
                  textSearch.hits.map((hit, i) => (
                    <div key={hit.item.id} {...optionProps(i)}>
                      <FileText size={15} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="flex items-baseline gap-2">
                          <span className="truncate">{displayName(hit.item.name)}</span>
                          {hit.path.length > 0 && (
                            <span className="truncate text-xs text-neutral-500">{hit.path.join(' / ')}</span>
                          )}
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-xs break-words text-neutral-600 dark:text-neutral-400">
                          {hit.before}
                          <mark className="rounded-sm bg-amber-200 px-0.5 text-neutral-900 dark:bg-amber-500/40 dark:text-amber-50">
                            {hit.match}
                          </mark>
                          {hit.after}
                        </span>
                      </span>
                    </div>
                  ))}
              </>
            ) : (
              <>
                {!query && <div className="px-2 py-1 text-xs text-neutral-500">{t('Recent notes')}</div>}
                {nameMatches.map((entry, i) => (
                  <div key={entry.item.id} {...optionProps(i)}>
                    <FileText size={15} className="mt-0.5 shrink-0" />
                    <NoteLabel entry={entry} query={query} />
                  </div>
                ))}
                {nameMatches.length === 0 &&
                  status(
                    loadingFolders ? (
                      <>
                        <Loader2 size={13} className="animate-spin" /> {t('Looking through folders…')}
                      </>
                    ) : query ? (
                      t('No note names match.')
                    ) : (
                      t('No notes yet.')
                    ),
                  )}
                {query && (
                  <>
                    <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" />
                    <div {...optionProps(nameMatches.length)}>
                      <TextSearch size={15} className="mt-0.5 shrink-0" />
                      <span className="min-w-0 truncate">
                        {t('Search note contents for “{query}”')
                          .split('{query}')
                          .map((part, i) =>
                            i ? (
                              <Fragment key={i}>
                                <span className="font-medium">{query}</span>
                                {part}
                              </Fragment>
                            ) : (
                              part
                            ),
                          )}
                      </span>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

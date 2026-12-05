import { FileSymlink } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useApp } from '../state'
import { noteSuggestions, useNoteSuggest } from './noteSuggest'
import { NoteLabel } from './SearchBox'
import { useT } from '../i18n'

/** The list of notes "[[" opens at the cursor; see noteSuggest. */
export function NoteSuggestMenu() {
  const t = useT()
  const { query, index, rect, pick } = useNoteSuggest()
  // Recomputed as folders load, so notes not loaded when "[[" was typed still show up.
  const children = useApp((s) => s.children)
  const items = useMemo(() => (rect ? noteSuggestions(query) : []), [rect, query, children])
  const active = Math.min(index, items.length - 1)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!rect || !pick) return null
  // Open below the "[[", or above it when there's no room below.
  const below = rect.bottom + 300 < window.innerHeight
  const style = below
    ? { left: rect.left, top: rect.bottom + 6 }
    : { left: rect.left, bottom: window.innerHeight - rect.top + 6 }

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={t('Link to a note')}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 max-h-72 w-72 overflow-y-auto rounded-popup border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {items.length === 0 && <p className="px-2 py-1.5 text-neutral-500">{t('No matching notes')}</p>}
      {items.map((entry, i) => (
        <button
          key={entry.item.id}
          type="button"
          role="option"
          aria-selected={i === active}
          onMouseEnter={() => useNoteSuggest.setState({ index: i })}
          onClick={() => pick(entry)}
          className={`flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left ${i === active ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`}
        >
          <FileSymlink size={16} className="mt-0.5 shrink-0 text-neutral-400" />
          <NoteLabel entry={entry} query={query} />
        </button>
      ))}
    </div>
  )
}

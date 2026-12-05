import { FileSymlink } from 'lucide-react'
import { useMemo } from 'react'
import { useApp } from '../../state'
import { noteSuggestions, useNoteSuggest } from '../../editorExtensions/noteSuggest'
import { NoteLabel } from '../SearchBox'
import { useT } from '../../i18n'
import { CaretListbox } from './CaretListbox'

/** The list of notes "[[" opens at the cursor; see noteSuggest. */
export function NoteSuggestMenu() {
  const t = useT()
  const { query, index, rect, pick } = useNoteSuggest()
  // Recomputed as folders load, so notes not loaded when "[[" was typed still show up.
  const children = useApp((s) => s.children)
  const items = useMemo(() => (rect ? noteSuggestions(query) : []), [rect, query, children])
  const active = Math.min(index, items.length - 1)
  if (!rect || !pick) return null
  return (
    <CaretListbox rect={rect} label={t('Link to a note')} active={active} className="w-72 text-sm">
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
    </CaretListbox>
  )
}

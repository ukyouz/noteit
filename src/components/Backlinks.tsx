import { ChevronRight, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { findBacklinks, type Backlink } from '../notes/noteLinking'
import { MAX_TEXT_READS, useApp } from '../state'
import { displayName } from '../editorExtensions/noteMatch'
import { useT } from '../i18n'

/**
 * At the bottom of a note in view mode: a closed "Linked from" section. Opening
 * it looks up the notes that link here (only then, since it reads notes), and
 * lists each with the lines holding the link.
 */
export function Backlinks({ noteId }: { noteId: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState<{ for: string; links: Backlink[]; cut: boolean } | null>(null)

  useEffect(() => {
    if (!open) return
    let current = true
    findBacklinks(noteId).then(
      ({ links, cut }) => current && setFound({ for: noteId, links, cut }),
      // Backlinks are extra: a failed lookup just shows none.
      () => current && setFound({ for: noteId, links: [], cut: false }),
    )
    return () => {
      current = false
    }
  }, [open, noteId])

  const loading = open && found?.for !== noteId
  const links = found?.for === noteId ? found.links : []
  const cut = found?.for === noteId && found.cut

  const openNote = (link: Backlink) => {
    useApp.getState().revealItem(link.item.id)
    void useApp.getState().openNote(link.item)
  }

  return (
    <section aria-label={t('Linked from')} className="text-sm">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1 rounded-md py-1 pr-2 text-xs font-medium tracking-wide text-neutral-500 uppercase hover:text-neutral-800 dark:hover:text-neutral-200"
      >
        <ChevronRight size={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        {t('Linked from')}
        {found?.for === noteId && <span className="font-normal normal-case">({links.length}{cut ? '+' : ''})</span>}
        {loading && <Loader2 size={12} className="animate-spin" />}
      </button>
      {open && !loading && links.length === 0 && !cut && <p className="px-2 py-1.5 text-xs text-neutral-500">{t('No notes link here.')}</p>}
      {open && !loading && cut && (
        <p className="px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400">
          Only the first {MAX_TEXT_READS} matching notes were checked, so some notes linking here may not be listed.
        </p>
      )}
      {open && links.length > 0 && (
        <ul className="mt-1 space-y-1">
          {links.map((link) => (
            <li key={link.item.id}>
              <button
                type="button"
                onClick={() => openNote(link)}
                className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <span className="block truncate text-neutral-800 dark:text-neutral-100">
                  {displayName(link.item.name)}
                  {link.path.length > 0 && <span className="ml-2 text-xs text-neutral-500">{link.path.join(' / ')}</span>}
                </span>
                {link.lines.map((line, i) => (
                  <span key={i} className="mt-0.5 block truncate text-xs text-neutral-500">
                    {line}
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

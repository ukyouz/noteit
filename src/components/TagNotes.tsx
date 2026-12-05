import { Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { readNoteIds, splitFrontmatter } from '../notes/frontmatter'
import { pathOf, readNoteCached, useApp } from '../state'
import { tagNotes, tagOfItem } from '../notes/tagTree'
import { pendingFor, useJournal } from '../notes/tagIndex'
import type { DriveItem } from '../backends/types'
import { displayName } from '../editorExtensions/noteMatch'
import { useT } from '../i18n'

/**
 * Under a tag note in view mode: links to the notes with its tag, from the
 * list in its frontmatter (with this device's changes not stored yet), then
 * the notes of its nested tags (project/alpha under project), by tag.
 */
export function TagNotes({ noteId, front }: { noteId: string; front: string }) {
  const t = useT()
  const tag = useApp((s) => tagOfItem(noteId, s))
  const tree = useApp(useShallow((s) => ({ folder: s.folder, children: s.children, parentOf: s.parentOf })))
  const journal = useJournal((s) => s.entries)
  const [childLists, setChildLists] = useState<{ tag: string; ids: string[] }[]>([])

  // Names come from the folder tree, so load all of it.
  useEffect(() => {
    void useApp.getState().loadAllFolders()
  }, [noteId])

  const children = useMemo(
    () => (tag ? tagNotes(tree).filter((t) => t.tag.toLowerCase().startsWith(`${tag.toLowerCase()}/`)) : []),
    [tag, tree],
  )
  const childKey = children.map((c) => `${c.item.id}:${c.tag}`).join('\n')
  useEffect(() => {
    let current = true
    void Promise.all(
      children.map(async (c) => ({
        tag: c.tag,
        ids: readNoteIds(splitFrontmatter((await readNoteCached(c.item).catch(() => null))?.markdown ?? '').front),
      })),
    ).then((lists) => current && setChildLists(lists))
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childKey])

  if (!tag) return null
  const pending = pendingFor(tag, journal)
  const ids = readNoteIds(front).filter((id) => pending.get(id) !== false)
  for (const [id, add] of pending) if (add && !ids.includes(id)) ids.push(id)
  const updating = pending.size > 0 || journal.some((e) => e.kind === 'renameTag' && (e.to === tag || e.from === tag))

  const itemOf = (id: string): DriveItem | undefined => {
    const parent = tree.parentOf[id]
    return parent ? tree.children[parent]?.find((i) => i.id === id) : undefined
  }

  const list = (noteIds: string[]) => {
    const items = noteIds.map(itemOf).filter((i): i is DriveItem => !!i)
    if (!items.length) return <p className="text-neutral-500">{t('No notes yet.')}</p>
    return (
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const path = pathOf(item.id, tree)
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  useApp.getState().revealItem(item.id)
                  void useApp.getState().openNote(item)
                }}
                className="cursor-pointer text-left text-teal-700 hover:underline dark:text-teal-400"
              >
                {displayName(item.name)}
              </button>
              {path.length > 0 && <span className="ml-2 text-xs text-neutral-400">{path.join('/')}</span>}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <section aria-label={t('Notes tagged {tag}', { tag })} className="mt-8 border-t border-neutral-200 pt-4 text-sm dark:border-neutral-800">
      <h3 className="mb-2 flex items-center gap-2 font-medium text-neutral-700 dark:text-neutral-300">
        {t('Notes tagged {tag}', { tag: `#${tag}` })}
        {updating && (
          <span className="flex items-center gap-1 text-xs font-normal text-neutral-400" title={t('Updating this list in the background')}>
            <Loader2 size={12} className="animate-spin" />
            updating…
          </span>
        )}
      </h3>
      {list(ids)}
      {childLists.map((c) => (
        <div key={c.tag} className="mt-4">
          <h4 className="mb-1 text-neutral-500">#{c.tag}</h4>
          {list(c.ids)}
        </div>
      ))}
    </section>
  )
}

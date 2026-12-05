import { type DriveItem, isMarkdownName } from '../storage/types'
import { sameTag } from '../notes/frontmatter'
import { type TreeSnapshot, pathOf } from '../state/tree'

/** The folder at the top of the notes folder that holds tag notes. */
export const TAGS_DIR = 'tags'


/** The tag a tag note stands for (its path under tags/, without .md), or null for any other item. */
export function tagOfItem(id: string, s: TreeSnapshot): string | null {
  const parent = s.parentOf[id]
  const item = parent ? s.children[parent]?.find((i) => i.id === id) : undefined
  if (!item || item.isFolder || !isMarkdownName(item.name)) return null
  const path = pathOf(id, s)
  if (path[0]?.toLowerCase() !== TAGS_DIR) return null
  return [...path.slice(1), item.name.replace(/\.(md|markdown)$/i, '')].join('/')
}


/** Every tag note in the loaded folders, with its tag. */
export function tagNotes(s: TreeSnapshot): { item: DriveItem; tag: string }[] {
  const tagsFolder = s.folder ? s.children[s.folder.id]?.find((i) => i.isFolder && i.name.toLowerCase() === TAGS_DIR) : undefined
  if (!tagsFolder) return []
  const out: { item: DriveItem; tag: string }[] = []
  const walk = (folderId: string, path: string[]) => {
    for (const i of s.children[folderId] ?? []) {
      if (i.isFolder) walk(i.id, [...path, i.name])
      else if (isMarkdownName(i.name)) out.push({ item: i, tag: [...path, i.name.replace(/\.(md|markdown)$/i, '')].join('/') })
    }
  }
  walk(tagsFolder.id, [])
  return out
}


export const findTagNote = (tag: string, s: TreeSnapshot) => tagNotes(s).find((t) => sameTag(t.tag, tag))?.item


/** How tags (src/notes/tagIndex.ts) follow what happens to notes. */
export const tagHooks: {
  /** Note `id` is about to be saved with `after` (it held `before`). */
  saving?: (id: string, before: string | undefined, after: string) => void
  /** Why `id` (a note or folder) can't be deleted, or null when it can. */
  blockDelete?: (id: string) => Promise<string | null>
  /** Note `id` went to the trash; `markdown` is its text when known. */
  trashed?: (id: string, markdown: string | undefined) => void
} = {}


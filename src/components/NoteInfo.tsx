import { useApp } from '../state'
import { formatTime as format } from '../utils/formatTime'
import { useT } from '../i18n'

const WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}][\p{L}\p{N}\p{M}'’_-]*/gu

/** Words in text; each Chinese or Japanese character counts as one, since those scripts don't space words. */
export const countWords = (text: string) => text.match(WORD)?.length ?? 0

const formatSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/** A list of the note's file attributes: when it was created and last modified, its size and word count. */
export function NoteInfo({ noteId, words }: { noteId: string; words: number }) {
  const t = useT()
  // The tree entry has the created time; the open note has the latest modified time.
  const item = useApp((s) => {
    const parent = s.parentOf[noteId]
    return parent ? s.children[parent]?.find((i) => i.id === noteId) : undefined
  })
  // The size of the file as last saved (UTF-8 bytes of its markdown).
  const size = useApp((s) => (s.note?.id === noteId ? new TextEncoder().encode(s.note.markdown).length : undefined))
  const modifiedTime = useApp((s) => (s.note?.id === noteId ? s.note.modifiedTime : undefined)) ?? item?.modifiedTime

  return (
    <section aria-label={t('Note info')} className="pt-3 text-sm">
      <h3 className="py-1 text-xs font-medium tracking-wide text-neutral-500 uppercase">{t('File info')}</h3>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-neutral-500">{t('Created')}</dt>
        <dd className="text-neutral-900 dark:text-neutral-100">{format(item?.createdTime)}</dd>
        <dt className="text-neutral-500">{t('Modified')}</dt>
        <dd className="text-neutral-900 dark:text-neutral-100">{format(modifiedTime)}</dd>
        <dt className="text-neutral-500">{t('Size')}</dt>
        <dd className="text-neutral-900 dark:text-neutral-100">{size === undefined ? '—' : formatSize(size)}</dd>
        <dt className="text-neutral-500">{t('Words')}</dt>
        <dd className="text-neutral-900 dark:text-neutral-100">{words.toLocaleString()}</dd>
      </dl>
    </section>
  )
}

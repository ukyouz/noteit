import { FileText, Folder, RotateCcw, Trash } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../settings'
import { isCloud, providers } from '../cloud'
import { useApp } from '../state'
import type { TrashedItem } from '../storage/types'
import { locale, useT } from '../i18n'

const displayName = (item: TrashedItem) => (item.isFolder ? item.name : item.name.replace(/\.(md|markdown)$/i, ''))

const exact = (time?: string) =>
  time ? new Date(time).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : ''

/** "5 minutes ago" within a week, else the date. */
function deletedAgo(time?: string) {
  if (!time) return '—'
  const seconds = (Date.parse(time) - Date.now()) / 1000
  if (seconds < -7 * 86400) return exact(time)
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' })
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]]
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return 'just now'
}

/**
 * Where `item` was deleted from: its folder's path in the workspace, the
 * workspace's name at the top level, or null when that folder isn't known.
 */
function useOrigin() {
  const folder = useApp((s) => s.folder)
  const children = useApp((s) => s.children)
  const parentOf = useApp((s) => s.parentOf)
  return (item: TrashedItem, trashed: TrashedItem[]): string | null => {
    if (item.parentId === folder?.id) return folder.name
    const inTrash = trashed.find((i) => i.id === item.parentId)
    if (inTrash) return `${inTrash.name} (deleted)`
    const names: string[] = []
    for (let id: string | undefined = item.parentId; id && id !== folder?.id; id = parentOf[id]) {
      const name = children[parentOf[id]]?.find((i) => i.id === id)?.name
      if (!name) return null
      names.unshift(name)
    }
    return names.join(' / ')
  }
}

/** Sidebar button that opens the list of deleted notes and folders, to restore them. */
export function TrashButton() {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('Deleted notes and folders')}
        className="flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-sm text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-900"
      >
        <Trash size={16} className="shrink-0" /> {t('Trash')}
      </button>
      {/* On the body: the sidebar's container query would confine a fixed overlay to it. */}
      {open && createPortal(<TrashDialog onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

function TrashDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const store = useApp((s) => s.store)
  const restoreItem = useApp((s) => s.restoreItem)
  const rootId = useApp((s) => s.folder?.id)
  const trashDays = useSettings((s) => s.trashDays)
  const source = useApp((s) => s.source)
  const origin = useOrigin()
  const [items, setItems] = useState<TrashedItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<Set<string>>(new Set())

  useEffect(() => {
    let live = true
    void (async () => {
      if (!rootId) return
      try {
        const list = await store.listTrash(rootId)
        if (live) setItems(list)
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      live = false
    }
  }, [store, rootId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const restore = async (item: TrashedItem) => {
    setBusy((b) => new Set(b).add(item.id))
    const ok = await restoreItem(item)
    setBusy((b) => {
      const next = new Set(b)
      next.delete(item.id)
      return next
    })
    if (ok) setItems((list) => list?.filter((i) => i.id !== item.id) ?? null)
  }

  const showTime = !!items?.some((i) => i.trashedTime)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trash-title"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="trash-title" className="flex items-center gap-2 text-base font-semibold">
          <Trash size={16} /> {t('Trash')}
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          {source === 'demo'
            ? t('Deleted demo notes stay here until the page reloads.')
            : !trashDays
              ? t("Kept in the workspace's .trash folder; never removed automatically.")
              : source === 'local'
                ? t("Kept in the workspace's .trash folder for {n} days, then deleted for good.", { n: trashDays })
                : t("Kept in the workspace's .trash folder for {n} days, then moved to {trash}.", {
                    n: trashDays,
                    trash: isCloud(source) ? t(providers[source].ownTrash) : t('the trash'),
                  })}
        </p>
        <div className="mt-3 min-h-16 overflow-y-auto">
          {error ? (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : !items ? (
            <p className="text-sm text-neutral-500">{t('Loading…')}</p>
          ) : !items.length ? (
            <p className="text-sm text-neutral-500">{t('Nothing deleted.')}</p>
          ) : (
            <table className="w-full table-fixed border-collapse text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-neutral-500 dark:bg-neutral-900">
                <tr className="border-b border-neutral-200 dark:border-neutral-800">
                  <th className="py-1.5 pl-1 font-medium">{t('Name')}</th>
                  <th className="w-1/3 py-1.5 font-medium">{t('From')}</th>
                  {showTime && <th className="w-36 py-1.5 font-medium">{t('Deleted')}</th>}
                  <th className="w-24 py-1.5">
                    <span className="sr-only">{t('Restore')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const Icon = item.isFolder ? Folder : FileText
                  const from = origin(item, items)
                  return (
                    <tr key={item.id} className="border-b border-neutral-100 last:border-0 hover:bg-neutral-50 dark:border-neutral-800/60 dark:hover:bg-neutral-800/50">
                      <td className="py-1.5 pl-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <Icon size={15} className="shrink-0 text-neutral-400" />
                          <span className="truncate" title={item.name}>{displayName(item)}</span>
                        </div>
                      </td>
                      <td className="truncate py-1.5 text-xs text-neutral-500" title={from ?? 'Its folder isn’t open in the sidebar, or is gone (then Restore puts it at the top level)'}>
                        {from ?? '—'}
                      </td>
                      {showTime && (
                        <td className="truncate py-1.5 text-xs text-neutral-500" title={exact(item.trashedTime)}>
                          {deletedAgo(item.trashedTime)}
                        </td>
                      )}
                      <td className="py-1.5 pr-1 text-right">
                        <button
                          type="button"
                          onClick={() => void restore(item)}
                          disabled={busy.has(item.id)}
                          aria-label={t('Restore {name}', { name: displayName(item) })}
                          className="inline-flex items-center gap-1 rounded-md border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
                        >
                          <RotateCcw size={12} /> {t('Restore')}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {t('Close')}
          </button>
        </div>
      </div>
    </div>
  )
}

import { FileText, Folder, RotateCcw, Trash } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../settings'
import { isCloud, providers } from '../backends/cloud'
import { useApp } from '../state'
import type { TrashedItem } from '../backends/types'
import { locale, useT } from '../i18n'
import { Modal, modalButton, modalPrimaryButton } from './Modal'
import { SelectMark, SelectableTable, rowKeys, selectableRow, td, th } from './SelectableTable'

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
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [restoring, setRestoring] = useState(false)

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

  // Click selects just that row (again: none); ⌘/Ctrl-click, or the mark, adds or removes it.
  const select = (id: string, add: boolean) =>
    setPicked((p) => {
      if (!add) return p.size === 1 && p.has(id) ? new Set() : new Set([id])
      const next = new Set(p)
      if (!next.delete(id)) next.add(id)
      return next
    })

  // One at a time: each restore can change where the next one goes (a folder with its notes).
  const restoreSelected = async () => {
    if (!items) return
    setRestoring(true)
    const done = new Set<string>()
    for (const item of items.filter((i) => picked.has(i.id))) {
      if (await restoreItem(item)) done.add(item.id)
    }
    setRestoring(false)
    setItems((list) => list?.filter((i) => !done.has(i.id)) ?? null)
    setPicked((p) => new Set([...p].filter((id) => !done.has(id))))
  }

  const showTime = !!items?.some((i) => i.trashedTime)

  return (
    <Modal
      onClose={onClose}
      size="lg"
      title={t('Trash')}
      icon={Trash}
      footer={
        <>
          <button type="button" autoFocus onClick={onClose} className={modalButton}>{t('Close')}</button>
          <button type="button" disabled={!picked.size || restoring} onClick={() => void restoreSelected()} className={modalPrimaryButton}>
            <RotateCcw size={14} /> {t('Restore')}{picked.size > 1 ? ` ${picked.size}` : ''}
          </button>
        </>
      }
    >
        <p className="text-xs text-neutral-500">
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
        {error ? (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        ) : !items ? (
          <p className="text-sm text-neutral-500">{t('Loading…')}</p>
        ) : !items.length ? (
          <p className="text-sm text-neutral-500">{t('Nothing deleted.')}</p>
        ) : (
          <SelectableTable
            label={t('Trash')}
            minWidth="min-w-0"
            headers={
              <>
                <th className={`${th} w-full`}>{t('Name')}</th>
                <th className={th}>{t('From')}</th>
                {showTime && <th className={th}>{t('Deleted')}</th>}
              </>
            }
          >
            {items.map((item) => {
              const Icon = item.isFolder ? Folder : FileText
              const from = origin(item, items)
              const on = picked.has(item.id)
              return (
                <tr
                  key={item.id}
                  tabIndex={0}
                  aria-selected={on}
                  onClick={(e) => select(item.id, e.metaKey || e.ctrlKey)}
                  onKeyDown={rowKeys(() => select(item.id, false))}
                  className={selectableRow(on)}
                >
                  <td className={td}>
                    <SelectMark on={on} onToggle={() => select(item.id, true)} />
                  </td>
                  <td className={`${td} max-w-0`} title={item.name}>
                    <span className="flex items-center gap-1.5">
                      <Icon size={15} className="shrink-0 text-neutral-400" />
                      <span className="truncate">{displayName(item)}</span>
                    </span>
                  </td>
                  <td className={`${td} text-xs text-neutral-500`} title={from ?? 'Its folder isn’t open in the sidebar, or is gone (then Restore puts it at the top level)'}>
                    {from ?? '—'}
                  </td>
                  {showTime && (
                    <td className={`${td} text-xs text-neutral-500`} title={exact(item.trashedTime)}>
                      {deletedAgo(item.trashedTime)}
                    </td>
                  )}
                </tr>
              )
            })}
          </SelectableTable>
        )}
    </Modal>
  )
}

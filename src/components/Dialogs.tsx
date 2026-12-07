import { Check, ChevronRight, Folder, FolderOpen, FolderPlus, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isCloud, providers } from '../backends/cloud'
import type { DriveItem } from '../backends/types'
import { useSettings } from '../settings'
import { useApp } from '../state'
import { useT } from '../i18n'
import { APP_VERSION, checkForUpdate } from '../utils/version'
import { Modal, modalButton, modalDangerButton, modalPrimaryButton } from './Modal'

export function ConflictDialog() {
  const conflict = useApp((s) => s.conflict)
  const resolve = useApp((s) => s.resolveConflict)
  const source = useApp((s) => s.source)
  const t = useT()
  if (!conflict) return null
  return (
    <Modal
      title={t('This note changed on another device')}
      size="md"
      footer={
        <>
          <button type="button" className={modalButton} onClick={() => void resolve('theirs')}>{t('Load theirs')}</button>
          <button type="button" className={modalButton} onClick={() => void resolve('copy')}>{t('Save mine as a copy')}</button>
          <button type="button" className={modalPrimaryButton} onClick={() => void resolve('mine')}>{t('Keep mine')}</button>
        </>
      }
    >
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        {isCloud(source)
          ? t('Someone saved a newer version in {service} while you were editing. Choose which version to keep.', { service: providers[source].label })
          : t('Someone saved a newer version of this note while you were editing. Choose which version to keep.')}
      </p>
    </Modal>
  )
}

export function ErrorToast() {
  const error = useApp((s) => s.error)
  const dismiss = useApp((s) => s.dismissError)
  const t = useT()
  if (!error) return null
  return (
    <div className="pointer-events-auto flex max-w-[min(28rem,calc(100vw-2rem))] items-start gap-3 rounded-popup border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-200" role="alert">
      <span className="line-clamp-3 min-w-0 break-words">{error}</span>
      {/* A 32px target, pulled up 6px so the X stays level with the first line. */}
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('Dismiss')}
        className="-my-1.5 -mr-2.5 flex h-8 w-8 shrink-0 items-center justify-center rounded opacity-70 hover:bg-red-100 hover:opacity-100 dark:hover:bg-red-900"
      >
        <X size={14} />
      </button>
    </div>
  )
}

/** All toasts in one corner, bottom right: the first at the bottom, the rest stacked above it. */
export function ToastStack() {
  return (
    <div className="pointer-events-none fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex flex-col-reverse items-end gap-4">
      <ErrorToast />
      <NoticeToast />
      <UpdateToast />
    </div>
  )
}

/** A note for the user (like a name changed to avoid a clash), above any error. Goes after 10 seconds. */
export function NoticeToast() {
  const notice = useApp((s) => s.notice)
  const dismiss = useApp((s) => s.dismissNotice)
  const t = useT()
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(dismiss, 10_000)
    return () => clearTimeout(timer)
  }, [notice, dismiss])
  if (!notice) return null
  return (
    <div
      className="pointer-events-auto flex max-w-[min(28rem,calc(100vw-2rem))] items-start gap-3 rounded-popup border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
      role="status"
    >
      <span className="line-clamp-3 min-w-0 break-words">{notice}</span>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('Dismiss')}
        className="-my-1.5 -mr-2.5 flex h-8 w-8 shrink-0 items-center justify-center rounded opacity-70 hover:bg-amber-100 hover:opacity-100 dark:hover:bg-amber-900"
      >
        <X size={14} />
      </button>
    </div>
  )
}

/** Tells the user a newer version is ready (checked at start, hourly, and when the app returns to view). */
export function UpdateToast() {
  const [ready, setReady] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const t = useT()
  const enabled = useSettings((s) => s.autoUpdateCheck)
  useEffect(() => {
    if (APP_VERSION === 'dev' || !enabled) return
    const check = async () => {
      if (document.visibilityState === 'visible' && (await checkForUpdate()) === 'ready') setReady(true)
    }
    void check()
    const timer = setInterval(() => void check(), 60 * 60 * 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [enabled])
  if (!ready || dismissed) return null
  return (
    <div
      className="pointer-events-auto flex max-w-[min(28rem,calc(100vw-2rem))] items-center gap-3 rounded-popup border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 shadow-lg dark:border-teal-900 dark:bg-teal-950 dark:text-teal-100"
      role="status"
    >
      <span className="min-w-0">{t('A new version of noteit is available.')}</span>
      <button
        type="button"
        onClick={() => location.reload()}
        className="shrink-0 rounded-md bg-teal-600 px-2 py-0.5 text-sm text-white hover:bg-teal-700"
      >
        {t('Update')}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={t('Dismiss')}
        className="-my-1.5 -mr-2.5 flex h-8 w-8 shrink-0 items-center justify-center rounded opacity-70 hover:bg-teal-100 hover:opacity-100 dark:hover:bg-teal-900"
      >
        <X size={14} />
      </button>
    </div>
  )
}

export function UnsavedChangesDialog() {
  const prompt = useApp((s) => s.unsavedPrompt)
  const answer = useApp((s) => s.answerUnsavedPrompt)
  const t = useT()

  if (!prompt) return null
  return (
    <Modal
      role="alertdialog"
      onClose={() => answer('cancel')}
      title={t('Save changes to “{name}”?', { name: prompt.name })}
      describedBy="unsaved-desc"
      footer={
        <>
          <button type="button" className={modalButton} onClick={() => answer('cancel')}>{t('Cancel')}</button>
          <button type="button" className={modalButton} onClick={() => answer('discard')}>{t('Don’t save')}</button>
          <button type="button" autoFocus className={modalPrimaryButton} onClick={() => answer('save')}>{t('Save')}</button>
        </>
      }
    >
      <p id="unsaved-desc" className="text-sm text-neutral-600 dark:text-neutral-400">
        {t('Your changes will be lost if you don’t save them.')}
      </p>
    </Modal>
  )
}

export function DiscardChangesDialog() {
  const prompt = useApp((s) => s.discardPrompt)
  const answer = useApp((s) => s.answerDiscardPrompt)
  const autoSave = useSettings((s) => s.autoSave)
  const t = useT()

  if (!prompt) return null
  return (
    <Modal
      role="alertdialog"
      onClose={() => answer(false)}
      title={t('Discard changes to “{name}”?', { name: prompt.name })}
      describedBy="discard-desc"
      footer={
        <>
          <button type="button" autoFocus className={modalButton} onClick={() => answer(false)}>{t('Keep editing')}</button>
          <button type="button" className={modalDangerButton} onClick={() => answer(true)}>{t('Discard')}</button>
        </>
      }
    >
      <p id="discard-desc" className="text-sm text-neutral-600 dark:text-neutral-400">
        {autoSave
          ? t('Changes since the last auto save will be lost. Changes already saved stay saved.')
          : t('Your unsaved changes will be lost.')}
      </p>
    </Modal>
  )
}

/** Ids of folders shown while storage is still making them. */
const PENDING_PREFIX = 'pending:'

/** Folders the workspace chooser has listed, by parent; undefined while loading. */
type FolderLists = Record<string, DriveItem[] | undefined>

/** Picks the workspace: the cloud's folders as a tree, like Move to…, to open one or start another. */
export function WorkspaceChooser() {
  const choosing = useApp((s) => s.choosingWorkspace)
  const close = useApp((s) => s.closeWorkspaceChooser)
  if (!choosing) return null
  return <WorkspaceChooserBody onClose={close} />
}

function WorkspaceChooserBody({ onClose }: { onClose: () => void }) {
  const store = useApp((s) => s.store)
  const source = useApp((s) => s.source)
  const current = useApp((s) => s.folder)
  const openWorkspace = useApp((s) => s.openWorkspace)
  const [lists, setLists] = useState<FolderLists>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [target, setTarget] = useState<DriveItem | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const t = useT()

  const load = (id: string) =>
    store
      .listChildren(id)
      .then((items) => {
        const folders = items.filter((i) => i.isFolder && !i.name.startsWith('.'))
        // Keep folders still being made: the listing can come back before they exist.
        setLists((l) => ({ ...l, [id]: [...folders, ...(l[id]?.filter((f) => f.id.startsWith(PENDING_PREFIX)) ?? [])] }))
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))

  useEffect(() => {
    void load('root')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store])

  const toggle = (id: string) => {
    if (!(id in lists)) void load(id)
    setOpen((o) => ({ ...o, [id]: !o[id] }))
  }
  const addFolder = async () => {
    const name = naming?.trim()
    if (!name) return
    const parent = target?.id ?? 'root'
    setNaming(null)
    // Show it at once, grayed out, while storage makes it; then swap in the real one.
    const pending: DriveItem = { id: `${PENDING_PREFIX}${crypto.randomUUID()}`, name, isFolder: true }
    const replace = (made: DriveItem | null) =>
      setLists((l) => ({ ...l, [parent]: l[parent]?.flatMap((f) => (f.id !== pending.id ? [f] : made ? [made] : [])) }))
    if (!(parent in lists)) void load(parent)
    setLists((l) => ({ ...l, [parent]: [...(l[parent] ?? []), pending] }))
    if (target) setOpen((o) => ({ ...o, [parent]: true }))
    try {
      const made = await store.createFolder(parent, name)
      replace(made)
      setTarget((t) => (t && t.id !== parent ? t : made))
    } catch (e) {
      replace(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const pick = () => {
    if (!target || target.id === current?.id) return
    void openWorkspace({ id: target.id, name: target.name })
  }
  const row = { lists, open, toggle, target, setTarget, current: current?.id, onOpen: pick }

  return (
    <Modal
      onClose={onClose}
      title={t('Workspaces')}
      footerStart={
        <button type="button" onClick={() => setNaming('')} className={`${modalButton} flex items-center gap-1.5`}>
          <FolderPlus size={14} /> {t('New folder')}
        </button>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={modalButton}>{t('Cancel')}</button>
          <button type="button" disabled={!target || target.id === current?.id} onClick={pick} className={modalPrimaryButton}>{t('Open')}</button>
        </>
      }
    >
      <p className="text-xs text-neutral-500">
        <ServiceLinkText
          text={
            source === 'dropbox'
              ? t('A workspace is simply a folder in your Dropbox, under Apps, that holds your .md files. You can rename it or switch workspaces any time later.')
              : t('A workspace is simply a folder in your {service} that holds your .md files. You can rename it or switch workspaces any time later.', {
                  service: isCloud(source) ? providers[source].label : '',
                })
          }
          label={isCloud(source) ? providers[source].label : ''}
          href={isCloud(source) ? providers[source].webUrl(target?.id) : ''}
        />
      </p>
      {naming !== null && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void addFolder()
          }}
          className="flex items-center gap-2"
        >
          <input
            autoFocus
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                setNaming(null)
              }
            }}
            placeholder={t('New folder')}
            aria-label={t('New folder')}
            className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
          />
          <button type="submit" disabled={!naming.trim()} className={`${modalPrimaryButton} flex shrink-0 items-center gap-1.5`}>
            <Check size={14} /> {t('Create')}
          </button>
        </form>
      )}
      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : !lists.root ? (
        <Loader2 size={16} className="animate-spin text-neutral-400" />
      ) : (
        <ul role="tree" aria-label={t('Folders')} className="text-sm">
          {lists.root.map((f) => (
            <WorkspaceFolderRow key={f.id} folder={f} depth={0} {...row} />
          ))}
        </ul>
      )}
    </Modal>
  )
}

/** `text` with the first `label` in it as a link to `href`, opening in a new tab. */
function ServiceLinkText({ text, label, href }: { text: string; label: string; href: string }) {
  const at = label ? text.indexOf(label) : -1
  if (at < 0 || !href) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <a href={href} target="_blank" rel="noreferrer" className="text-teal-700 hover:underline dark:text-teal-400">
        {label}
      </a>
      {text.slice(at + label.length)}
    </>
  )
}

/** A folder in the workspace chooser, with its subfolders when opened. */
function WorkspaceFolderRow({ folder, depth, lists, open, toggle, target, setTarget, current, onOpen }: {
  folder: DriveItem
  depth: number
  lists: FolderLists
  open: Record<string, boolean>
  toggle: (id: string) => void
  target: DriveItem | null
  setTarget: (folder: DriveItem) => void
  current: string | undefined
  onOpen: () => void
}) {
  const t = useT()
  // The open workspace's own folders are its notes, not other workspaces: no expanding it.
  const isCurrent = folder.id === current
  const isPending = folder.id.startsWith(PENDING_PREFIX)
  const inert = isCurrent || isPending
  const expanded = !isCurrent && !!open[folder.id]
  const subfolders = lists[folder.id]
  const picked = target?.id === folder.id
  return (
    <li role="treeitem" aria-expanded={isCurrent ? undefined : expanded} aria-selected={picked}>
      <div
        style={{ paddingLeft: `${depth * 1}rem` }}
        className={`flex items-center gap-1 rounded-md ${picked ? 'bg-teal-50 text-teal-900 dark:bg-teal-950 dark:text-teal-100' : inert ? '' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
      >
        {inert ? (
          <span className="size-6 shrink-0" />
        ) : (
          <button
            type="button"
            onClick={() => toggle(folder.id)}
            aria-label={expanded ? t('Collapse') : t('Expand')}
            className="flex size-6 shrink-0 items-center justify-center rounded text-neutral-400"
          >
            <ChevronRight size={14} className={`transition-transform ${expanded ? 'rotate-90' : ''}`} />
          </button>
        )}
        <button
          type="button"
          // Already open: picking it (or making a folder inside it) does nothing here.
          disabled={inert}
          onClick={() => setTarget(folder)}
          onDoubleClick={onOpen}
          className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-1 text-left disabled:text-neutral-500 ${isPending ? 'opacity-50' : ''}`}
        >
          {expanded ? <FolderOpen size={14} className="shrink-0" /> : <Folder size={14} className="shrink-0" />}
          <span className="truncate">{folder.name}</span>
          {isCurrent && <span className="relative top-px shrink-0 text-xs text-neutral-500">{t('(current)')}</span>}
        </button>
      </div>
      {expanded &&
        (subfolders ? (
          <ul role="group">
            {subfolders.map((f) => (
              <WorkspaceFolderRow key={f.id} folder={f} depth={depth + 1} {...{ lists, open, toggle, target, setTarget, current, onOpen }} />
            ))}
          </ul>
        ) : (
          <p style={{ paddingLeft: `${(depth + 1) * 1 + 1.75}rem` }} className="py-1 text-xs text-neutral-500">{t('Loading…')}</p>
        ))}
    </li>
  )
}

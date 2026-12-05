import { Folder, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isCloud, providers } from '../backends/cloud'
import type { DriveItem } from '../backends/types'
import { useSettings } from '../settings'
import { useApp } from '../state'
import { NewNotesFolderForm } from './Welcome'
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

/** Dropbox's workspaces: the folders in the app's folder under Apps, to open one or start another. */
export function WorkspaceChooser() {
  const choosing = useApp((s) => s.choosingWorkspace)
  const close = useApp((s) => s.closeWorkspaceChooser)
  const store = useApp((s) => s.store)
  const current = useApp((s) => s.folder)
  const openWorkspace = useApp((s) => s.openWorkspace)
  const [folders, setFolders] = useState<DriveItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const t = useT()

  useEffect(() => {
    if (!choosing) return
    let live = true
    setFolders(null)
    setError(null)
    store
      .listChildren('root')
      .then((items) => live && setFolders(items.filter((i) => i.isFolder && !i.name.startsWith('.'))))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [choosing, store])

  if (!choosing) return null
  return (
    <Modal onClose={close} title={t('Workspaces')}>
      <p className="text-xs text-neutral-500">
        {t('A workspace is simply a folder in your Dropbox, under Apps, that holds your .md files. You can rename it or switch workspaces any time later.')}
      </p>
      <div>
        {error ? (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        ) : !folders ? (
          <Loader2 size={16} className="animate-spin text-neutral-400" />
        ) : (
          folders.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => void openWorkspace({ id: f.id, name: f.name })}
              aria-current={f.id === current?.id || undefined}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-neutral-100 aria-[current]:font-medium aria-[current]:text-teal-700 dark:hover:bg-neutral-800 dark:aria-[current]:text-teal-400"
            >
              <Folder size={15} /> <span className="truncate">{f.name}</span>
            </button>
          ))
        )}
      </div>
      <div className="border-t border-neutral-200 pt-3 dark:border-neutral-800">
        <p className="mb-2 text-sm text-neutral-500">{t('New workspace')}</p>
        <NewNotesFolderForm />
      </div>
    </Modal>
  )
}

import { Folder, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { isCloud, providers } from '../cloud'
import type { DriveItem } from '../storage/types'
import { useSettings } from '../settings'
import { useApp } from '../state'
import { NewNotesFolderForm } from './Welcome'
import { useT } from '../i18n'

export function ConflictDialog() {
  const conflict = useApp((s) => s.conflict)
  const resolve = useApp((s) => s.resolveConflict)
  const source = useApp((s) => s.source)
  const t = useT()
  if (!conflict) return null
  const btn = 'rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="conflict-title" className="text-base font-semibold">{t('This note changed on another device')}</h2>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          {isCloud(source)
            ? t('Someone saved a newer version in {service} while you were editing. Choose which version to keep.', { service: providers[source].label })
            : t('Someone saved a newer version of this note while you were editing. Choose which version to keep.')}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} onClick={() => void resolve('theirs')}>{t('Load theirs')}</button>
          <button type="button" className={btn} onClick={() => void resolve('copy')}>{t('Save mine as a copy')}</button>
          <button
            type="button"
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500"
            onClick={() => void resolve('mine')}
          >
            {t('Keep mine')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function ErrorToast() {
  const error = useApp((s) => s.error)
  const dismiss = useApp((s) => s.dismissError)
  const t = useT()
  if (!error) return null
  return (
    <div className="fixed right-4 bottom-4 z-50 flex max-w-[min(28rem,calc(100vw-2rem))] items-start gap-3 rounded-popup border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-200" role="alert">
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

/** A note for the user (like a name changed to avoid a clash), above any error. Goes after 10 seconds. */
export function NoticeToast() {
  const notice = useApp((s) => s.notice)
  const dismiss = useApp((s) => s.dismissNotice)
  const hasError = useApp((s) => !!s.error)
  const t = useT()
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(dismiss, 10_000)
    return () => clearTimeout(timer)
  }, [notice, dismiss])
  if (!notice) return null
  return (
    <div
      className={`fixed right-4 z-50 flex max-w-[min(28rem,calc(100vw-2rem))] items-start gap-3 rounded-popup border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100 ${hasError ? 'bottom-24' : 'bottom-4'}`}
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

export function UnsavedChangesDialog() {
  const prompt = useApp((s) => s.unsavedPrompt)
  const answer = useApp((s) => s.answerUnsavedPrompt)
  const t = useT()

  useEffect(() => {
    if (!prompt) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') answer('cancel')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [prompt, answer])

  if (!prompt) return null
  const btn = 'rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="unsaved-title"
      aria-describedby="unsaved-desc"
      onMouseDown={(e) => e.target === e.currentTarget && answer('cancel')}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="unsaved-title" className="text-base font-semibold">{t('Save changes to “{name}”?', { name: prompt.name })}</h2>
        <p id="unsaved-desc" className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          {t('Your changes will be lost if you don’t save them.')}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} onClick={() => answer('cancel')}>{t('Cancel')}</button>
          <button type="button" className={btn} onClick={() => answer('discard')}>{t('Don’t save')}</button>
          <button
            type="button"
            autoFocus
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500"
            onClick={() => answer('save')}
          >
            {t('Save')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function DiscardChangesDialog() {
  const prompt = useApp((s) => s.discardPrompt)
  const answer = useApp((s) => s.answerDiscardPrompt)
  const autoSave = useSettings((s) => s.autoSave)
  const t = useT()

  useEffect(() => {
    if (!prompt) return
    const onKey = (e: KeyboardEvent) => {
      // Skip the Esc that opened this dialog: it can still be reaching window listeners.
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      answer(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [prompt, answer])

  if (!prompt) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="discard-title"
      aria-describedby="discard-desc"
      onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="discard-title" className="text-base font-semibold">{t('Discard changes to “{name}”?', { name: prompt.name })}</h2>
        <p id="discard-desc" className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          {autoSave
            ? t('Changes since the last auto save will be lost. Changes already saved stay saved.')
            : t('Your unsaved changes will be lost.')}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            autoFocus
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            onClick={() => answer(false)}
          >
            {t('Keep editing')}
          </button>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700"
            onClick={() => answer(true)}
          >
            {t('Discard')}
          </button>
        </div>
      </div>
    </div>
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
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => {
      live = false
      window.removeEventListener('keydown', onKey)
    }
  }, [choosing, store, close])

  if (!choosing) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspaces-title"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="workspaces-title" className="text-base font-semibold">{t('Workspaces')}</h2>
        <p className="mt-1 text-xs text-neutral-500">
          {t('A workspace is simply a folder in your Dropbox, under Apps, that holds your .md files. You can rename it or switch workspaces any time later.')}
        </p>
        <div className="mt-3 max-h-64 overflow-y-auto">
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
        <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <p className="mb-2 text-sm text-neutral-500">{t('New workspace')}</p>
          <NewNotesFolderForm />
        </div>
      </div>
    </div>
  )
}

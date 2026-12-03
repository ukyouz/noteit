import { X } from 'lucide-react'
import { useEffect } from 'react'
import { isDemoMode } from '../google/config'
import { useSettings } from '../settings'
import { useApp } from '../state'

export function ConflictDialog() {
  const conflict = useApp((s) => s.conflict)
  const resolve = useApp((s) => s.resolveConflict)
  if (!conflict) return null
  const btn = 'rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="conflict-title" className="text-base font-semibold">This note changed on another device</h2>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          Someone saved a newer version in Google Drive while you were editing. Choose which version to keep.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} onClick={() => void resolve('theirs')}>Load theirs</button>
          <button type="button" className={btn} onClick={() => void resolve('copy')}>Save mine as a copy</button>
          <button
            type="button"
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500"
            onClick={() => void resolve('mine')}
          >
            Keep mine
          </button>
        </div>
      </div>
    </div>
  )
}

export function ErrorToast() {
  const error = useApp((s) => s.error)
  const dismiss = useApp((s) => s.dismissError)
  if (!error) return null
  return (
    <div className="fixed right-4 bottom-4 z-50 flex max-w-[min(28rem,calc(100vw-2rem))] items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-200" role="alert">
      <span className="line-clamp-3 min-w-0 break-words">{error}</span>
      {/* A 32px target, pulled up 6px so the X stays level with the first line. */}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="-my-1.5 -mr-2.5 flex h-8 w-8 shrink-0 items-center justify-center rounded opacity-70 hover:bg-red-100 hover:opacity-100 dark:hover:bg-red-900"
      >
        <X size={14} />
      </button>
    </div>
  )
}

export function UnsavedChangesDialog() {
  const prompt = useApp((s) => s.unsavedPrompt)
  const answer = useApp((s) => s.answerUnsavedPrompt)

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="unsaved-title"
      aria-describedby="unsaved-desc"
      onMouseDown={(e) => e.target === e.currentTarget && answer('cancel')}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="unsaved-title" className="text-base font-semibold">Save changes to “{prompt.name}”?</h2>
        <p id="unsaved-desc" className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          Your changes will be lost if you don’t save them.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} onClick={() => answer('cancel')}>Cancel</button>
          <button type="button" className={btn} onClick={() => answer('discard')}>Don’t save</button>
          <button
            type="button"
            autoFocus
            className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500"
            onClick={() => answer('save')}
          >
            Save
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="discard-title"
      aria-describedby="discard-desc"
      onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="discard-title" className="text-base font-semibold">Discard changes to “{prompt.name}”?</h2>
        <p id="discard-desc" className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          {autoSave
            ? 'Changes since the last auto save will be lost. Changes already saved stay saved.'
            : 'Your unsaved changes will be lost.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            autoFocus
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            onClick={() => answer(false)}
          >
            Keep editing
          </button>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700"
            onClick={() => answer(true)}
          >
            Discard
          </button>
        </div>
      </div>
    </div>
  )
}

export function DeleteNoteDialog() {
  const prompt = useApp((s) => s.deletePrompt)
  const answer = useApp((s) => s.answerDeletePrompt)

  useEffect(() => {
    if (!prompt) return
    const onKey = (e: KeyboardEvent) => {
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-title"
      aria-describedby="delete-desc"
      onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
    >
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
        <h2 id="delete-title" className="text-base font-semibold">Delete “{prompt.name}”?</h2>
        <p id="delete-desc" className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          {isDemoMode
            ? 'It moves to Trash, where you can restore it until the page reloads.'
            : 'It moves to Trash (Google Drive’s), where you can restore it for 30 days.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            autoFocus
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            onClick={() => answer(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700"
            onClick={() => answer(true)}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

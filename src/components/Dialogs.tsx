import { X } from 'lucide-react'
import { useEffect } from 'react'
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
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900"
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
    <div className="fixed bottom-4 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-200" role="alert">
      <span className="line-clamp-3 break-words">{error}</span>
      <button type="button" onClick={dismiss} aria-label="Dismiss"><X size={16} /></button>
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
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900"
            onClick={() => answer('save')}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

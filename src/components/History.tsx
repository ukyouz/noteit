import { ChevronLeft, ChevronRight, Columns2, FoldVertical, UnfoldVertical, History as HistoryIcon, Loader2, RotateCcw, Rows2, X } from 'lucide-react'
import { Fragment, useEffect, useMemo } from 'react'
import { useHistory } from '../history'
import { foldUnchanged, lineDiff, sideBySide, type DiffLine } from '../lineDiff'
import { useSettings } from '../settings'
import { useApp } from '../state'
import { formatTime as format } from '../formatTime'

const barButton =
  'flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-amber-900 hover:bg-amber-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-amber-200 dark:hover:bg-amber-900/50'

/** Opens the open note's history; only where the store keeps past versions, and not while editing. */
export function HistoryToggle({ noteId, className }: { noteId: string; className: string }) {
  const supported = useApp((s) => !!s.store.listRevisions)
  const editing = useApp((s) => s.editing)
  const open = useHistory((s) => s.open)
  if (!supported || editing) return null
  return (
    <button type="button" onClick={() => void open(noteId)} title="History" aria-label="History" className={className}>
      <HistoryIcon size={16} />
    </button>
  )
}

/** Replaces the note's header while its history is open: step through versions, restore one, or close. */
export function RevisionBar() {
  const { revisions, index, loading, restoring, step, close, restore, texts } = useHistory()
  const rev = revisions[index]
  const latest = index === revisions.length - 1

  // ← and → step through versions; Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'Escape') close()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, close])

  return (
    <div
      role="toolbar"
      aria-label="Version history"
      className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 dark:border-amber-900 dark:bg-amber-950/40"
    >
      <HistoryIcon size={16} className="shrink-0 text-amber-700 dark:text-amber-400" />
      <div className="flex shrink-0 items-center">
        <button type="button" className={barButton} onClick={() => step(-1)} disabled={index <= 0} title="Older version (←)">
          <ChevronLeft size={16} />
          Prev
        </button>
        <button
          type="button"
          className={barButton}
          onClick={() => step(1)}
          disabled={index >= revisions.length - 1}
          title="Newer version (→)"
        >
          Next
          <ChevronRight size={16} />
        </button>
      </div>
      <span className="min-w-0 truncate text-sm text-neutral-800 dark:text-neutral-200" aria-live="polite">
        {revisions.length === 0 ? (
          loading ? 'Loading versions…' : 'No earlier versions'
        ) : (
          <>
            Version {index + 1} of {revisions.length}
            <span className="text-neutral-500"> · {format(rev?.modifiedTime)}</span>
            {latest && <span className="ml-1.5 rounded bg-teal-600 px-1.5 py-0.5 text-xs text-white">Current</span>}
          </>
        )}
      </span>
      {loading && <Loader2 size={14} className="animate-spin text-neutral-400" />}
      <span className="mr-auto" />
      <UnchangedToggle />
      <LayoutToggle />
      <button
        type="button"
        onClick={() => void restore()}
        disabled={latest || !rev || texts[rev.id] === undefined || restoring}
        title={
          latest
            ? 'This is the current version'
            : `Restore version ${index + 1} (${format(rev?.modifiedTime)}) as the note's current text, saved as a new version`
        }
        className="flex shrink-0 items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-3 py-1 text-sm text-white hover:border-teal-700 hover:bg-teal-700 disabled:opacity-40 disabled:hover:bg-teal-600"
      >
        {restoring ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
        Restore
      </button>
      <button type="button" className={barButton} onClick={close} title="Close history (Esc)" aria-label="Close history">
        <X size={16} />
      </button>
    </div>
  )
}

/** The body while history is open: what the shown version changed from the one before it. */
export function RevisionDiff() {
  const { revisions, index, texts, error } = useHistory()
  const sideBySideDiff = useSettings((s) => s.sideBySideDiff)
  const showUnchanged = useSettings((s) => s.showUnchanged)
  const rev = revisions[index]
  const prev = revisions[index - 1]
  const after = rev ? texts[rev.id] : undefined
  const before = prev ? texts[prev.id] : ''
  const rows = useMemo(
    () => {
      if (after === undefined || before === undefined) return null
      const lines = lineDiff(before, after)
      return showUnchanged ? lines : foldUnchanged(lines)
    },
    [before, after, showUnchanged],
  )
  const counts = useMemo(() => {
    let added = 0
    let removed = 0
    for (const r of rows ?? []) {
      if (r.kind === 'added') added++
      else if (r.kind === 'removed') removed++
    }
    return { added, removed }
  }, [rows])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className={`mx-auto flex min-h-full ${sideBySideDiff ? 'max-w-6xl' : 'max-w-3xl'} flex-col bg-white px-4 py-6 shadow-sm md:px-10 dark:bg-neutral-900`}>
        {error ? (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        ) : !rows ? (
          <div className="space-y-3" role="status" aria-label="Loading version">
            {['60%', '85%', '45%', '75%', '55%'].map((width, i) => (
              <div key={i} style={{ width }} className="skeleton h-3.5 rounded" />
            ))}
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-neutral-500">
              {prev ? `Changes since ${format(prev.modifiedTime)}` : 'The first version kept'}
              {' · '}
              <span className="text-green-700 dark:text-green-400">+{counts.added}</span>{' '}
              <span className="text-red-700 dark:text-red-400">−{counts.removed}</span>
            </p>
            {counts.added + counts.removed === 0 && <p className="text-sm text-neutral-500">No changes to the text.</p>}
            {sideBySideDiff ? (
              <div className="grid grid-cols-2 overflow-clip rounded-md border border-neutral-200 font-mono text-[13px] leading-6 dark:border-neutral-800">
                <ColumnHeader
                  label={prev ? `Version ${index}` : 'Before'}
                  time={prev ? format(prev.modifiedTime) : 'empty'}
                />
                <ColumnHeader
                  label={`Version ${index + 1}`}
                  time={format(rev?.modifiedTime)}
                  className="border-l border-neutral-200 dark:border-neutral-800"
                />
                {sideBySide(rows).map((r, k) =>
                  r.kind === 'fold' ? (
                    <Fold key={k} count={r.count} />
                  ) : (
                    <Fragment key={k}>
                      <Line line={r.left} />
                      <Line line={r.right} className="border-l border-neutral-200 dark:border-neutral-800" />
                    </Fragment>
                  ),
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md border border-neutral-200 font-mono text-[13px] leading-6 dark:border-neutral-800">
                {rows.map((r, k) => (r.kind === 'fold' ? <Fold key={k} count={r.count} /> : <Line key={k} line={r} />))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** Shows every unchanged line, or folds runs of them away from the changes. */
function UnchangedToggle() {
  const on = useSettings((s) => s.showUnchanged)
  const setOn = useSettings((s) => s.setShowUnchanged)
  const label = on ? 'Fold unchanged lines' : 'Show unchanged lines'
  return (
    <button
      type="button"
      className={`${barButton} ${on ? 'bg-amber-200/70 dark:bg-amber-900/70' : ''}`}
      aria-pressed={on}
      onClick={() => setOn(!on)}
      title={label}
      aria-label="Show unchanged lines"
    >
      {on ? <FoldVertical size={16} /> : <UnfoldVertical size={16} />}
    </button>
  )
}

/** Switches the diff between one column and two (before, after). */
function LayoutToggle() {
  const on = useSettings((s) => s.sideBySideDiff)
  const setOn = useSettings((s) => s.setSideBySideDiff)
  const option = (active: boolean) => `${barButton} ${active ? 'bg-amber-200/70 dark:bg-amber-900/70' : ''}`
  return (
    <div role="group" aria-label="Diff layout" className="flex shrink-0 items-center">
      <button type="button" className={option(!on)} aria-pressed={!on} onClick={() => setOn(false)} title="Inline diff">
        <Rows2 size={16} />
      </button>
      <button type="button" className={option(on)} aria-pressed={on} onClick={() => setOn(true)} title="Side-by-side diff">
        <Columns2 size={16} />
      </button>
    </div>
  )
}

/** The top of a side-by-side column: which version it shows, and when it was saved. */
function ColumnHeader({ label, time, className = '' }: { label: string; time: string; className?: string }) {
  return (
    <div
      className={`sticky top-0 truncate border-b border-neutral-200 bg-neutral-100 px-3 py-1 font-sans text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 ${className}`}
    >
      <span className="font-medium text-neutral-800 dark:text-neutral-100">{label}</span>
      <span className="text-neutral-500"> · {time}</span>
    </div>
  )
}

function Fold({ count }: { count: number }) {
  return (
    <div className="col-span-2 bg-neutral-50 px-3 text-xs leading-7 text-neutral-400 dark:bg-neutral-800/50">
      ⋯ {count} unchanged {count === 1 ? 'line' : 'lines'}
    </div>
  )
}

/** One line of the diff; with no line (the other side of a side-by-side change), an empty grey cell. */
function Line({ line, className = '' }: { line?: DiffLine; className?: string }) {
  if (!line) return <div className={`bg-neutral-50 dark:bg-neutral-800/40 ${className}`} />
  const tone =
    line.kind === 'added'
      ? 'bg-green-50 text-green-900 dark:bg-green-950/60 dark:text-green-200'
      : line.kind === 'removed'
        ? 'bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-200'
        : 'text-neutral-700 dark:text-neutral-300'
  return (
    <div className={`flex min-w-0 whitespace-pre-wrap break-words ${tone} ${className}`}>
      <span className="w-6 shrink-0 text-center text-neutral-400 select-none">
        {line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ''}
      </span>
      <span className="min-w-0 flex-1 pr-3">
        {line.parts
          ? line.parts.map((p, k) =>
              p.changed ? (
                <mark key={k} className={`rounded-sm text-inherit ${line.kind === 'added' ? 'bg-green-200 dark:bg-green-800/70' : 'bg-red-200 dark:bg-red-800/70'}`}>
                  {p.text}
                </mark>
              ) : (
                p.text
              ),
            )
          : line.text || ' '}
      </span>
    </div>
  )
}

import { ChevronDown, ChevronLeft, ChevronRight, Check, Columns2, Ellipsis, FoldVertical, UnfoldVertical, History as HistoryIcon, Loader2, RotateCcw, Rows2, X } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useHistory } from '../notes/history'
import { foldUnchanged, lineDiff, sideBySide, type DiffLine } from '../notes/lineDiff'
import { useSettings } from '../settings'
import { useApp } from '../state'
import { formatTime as format } from '../utils/formatTime'
import { useT } from '../i18n'
import { iconButton } from './barStyles'

const barButton =
  'flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-amber-900 hover:bg-amber-100 disabled:opacity-40 disabled:hover:bg-transparent dark:text-amber-200 dark:hover:bg-amber-900/50'

/**
 * Opens the open note's history; only where the store keeps past versions, and not while editing.
 * With labelClassName, it shows its name beside the icon, styled (or hidden) by that class.
 */
export function HistoryToggle({ noteId, className, labelClassName }: { noteId: string; className: string; labelClassName?: string }) {
  const t = useT()
  const supported = useApp((s) => !!s.store.listRevisions)
  const editing = useApp((s) => s.editing)
  const open = useHistory((s) => s.open)
  if (!supported || editing) return null
  return (
    <button type="button" onClick={() => void open(noteId)} title={t('History')} aria-label={t('History')} className={className}>
      <HistoryIcon size={16} />
      {labelClassName !== undefined && <span className={labelClassName}>{t('History')}</span>}
    </button>
  )
}

/** Replaces the note's header while its history is open: step through versions, restore one, or close. */
export function RevisionBar() {
  const t = useT()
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
      aria-label={t('Version history')}
      className="note-bar @container flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 dark:border-amber-900 dark:bg-amber-950"
    >
      <HistoryIcon size={16} className="hidden shrink-0 text-amber-700 @3xl:block dark:text-amber-400" />
      <div className="flex shrink-0 items-center">
        <button type="button" className={barButton} onClick={() => step(-1)} disabled={index <= 0} title={t('Older version (←)')}>
          <ChevronLeft size={16} />
          <span className="hidden @3xl:inline">{t('Prev')}</span>
        </button>
        <button
          type="button"
          className={barButton}
          onClick={() => step(1)}
          disabled={index >= revisions.length - 1}
          title={t('Newer version (→)')}
        >
          <span className="hidden @3xl:inline">{t('Next')}</span>
          <ChevronRight size={16} />
        </button>
      </div>
      {revisions.length === 0 ? (
        <span className="min-w-0 truncate text-sm text-neutral-800 dark:text-neutral-200">
          {loading ? t('Loading versions…') : t('No earlier versions')}
        </span>
      ) : (
        <div className="flex min-w-0 items-center gap-1 text-sm text-neutral-800 dark:text-neutral-200">
          <VersionPicker />
          <span className="hidden shrink-0 @3xl:inline">{t('of {total}', { total: revisions.length })}</span>
          {latest && <span className="ml-1 shrink-0 rounded bg-teal-600 px-1.5 py-0.5 text-xs text-white">{t('Current')}</span>}
        </div>
      )}
      {loading && <Loader2 size={14} className="animate-spin text-neutral-400" />}
      <span className="mr-auto" />
      <div className="hidden shrink-0 items-center @3xl:flex">
        <UnchangedToggle />
        <LayoutToggle />
      </div>
      <DiffOptionsMenu />
      <button
        type="button"
        onClick={() => void restore()}
        disabled={latest || !rev || texts[rev.id] === undefined || restoring}
        title={
          latest
            ? t('This is the current version')
            : t("Restore version {n} ({time}) as the note's current text, saved as a new version", { n: index + 1, time: format(rev?.modifiedTime) })
        }
        className="flex shrink-0 items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-3 py-1 text-sm text-white hover:border-teal-700 hover:bg-teal-700 disabled:opacity-40 disabled:hover:bg-teal-600"
      >
        {restoring ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
        <span className="hidden @3xl:inline">{t('Restore')}</span>
      </button>
      <button type="button" className={`${iconButton} text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900/50`} onClick={close} title={t('Close history (Esc)')} aria-label={t('Close history')}>
        <X size={16} />
      </button>
    </div>
  )
}

/** The body while history is open: what the shown version changed from the one before it. */
export function RevisionDiff() {
  const t = useT()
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
    <div className="note-scroller min-h-0 flex-1 overflow-y-auto bg-neutral-50 dark:bg-neutral-950">
      <div className={`mx-auto flex min-h-full ${sideBySideDiff ? 'max-w-6xl' : 'max-w-3xl'} flex-col bg-white px-4 pt-6 pb-[calc(1.5rem+var(--safe-bot,0px))] shadow-sm max-[400px]:px-3 md:px-10 dark:bg-neutral-900`}>
        {error ? (
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        ) : !rows ? (
          <div className="space-y-3" role="status" aria-label={t('Loading version')}>
            {['60%', '85%', '45%', '75%', '55%'].map((width, i) => (
              <div key={i} style={{ width }} className="skeleton h-3.5 rounded" />
            ))}
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-neutral-500">
              {t('Current: Version {n}', { n: index + 1 })}
              {' · '}
              <span className="text-green-700 dark:text-green-400">+{counts.added}</span>{' '}
              <span className="text-red-700 dark:text-red-400">−{counts.removed}</span>
            </p>
            {counts.added + counts.removed === 0 && <p className="text-sm text-neutral-500">{t('No changes to the text.')}</p>}
            {sideBySideDiff ? (
              <div className="grid grid-cols-2 overflow-clip rounded-md border border-neutral-200 font-mono text-[13px] leading-6 dark:border-neutral-800">
                <ColumnHeader
                  label={prev ? t('Version {n}', { n: index }) : t('Before')}
                  time={prev ? format(prev.modifiedTime) : t('empty')}
                />
                <ColumnHeader
                  label={t('Version {n}', { n: index + 1 })}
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

/** "Version N" as a button: opens a list of every version (newest first) to jump to one. */
function VersionPicker() {
  const t = useT()
  const revisions = useHistory((s) => s.revisions)
  const index = useHistory((s) => s.index)
  const goTo = useHistory((s) => s.goTo)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)

  // Close on a click elsewhere; on opening, focus the version shown.
  useEffect(() => {
    if (!open) return
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])

  const pick = (k: number) => {
    goTo(k)
    setOpen(false)
    root.current?.querySelector<HTMLElement>('button')?.focus()
  }
  // Inside the list, ↑/↓ move between versions and Esc closes it (not the history).
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...(list.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
      const at = items.indexOf(document.activeElement as HTMLElement)
      items[Math.min(items.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
    } else if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <div ref={root} className="relative shrink-0" onKeyDown={open ? onKey : undefined}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={t('Jump to a version')}
        className="flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-0.5 font-medium hover:bg-amber-100 dark:border-amber-800 dark:bg-neutral-900 dark:hover:bg-amber-900/50"
      >
        Version {index + 1}
        <ChevronDown size={14} className="text-neutral-500" />
      </button>
      {open && (
        <ul
          ref={list}
          role="listbox"
          aria-label={t('Versions')}
          className="absolute top-full left-0 z-30 mt-1 max-h-80 w-max max-w-[calc(100vw-2rem)] min-w-56 overflow-y-auto rounded-popup border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
        >
          {revisions
            .map((r, k) => ({ r, k }))
            .reverse()
            .map(({ r, k }) => (
              <li
                key={r.id}
                role="option"
                aria-selected={k === index}
                tabIndex={-1}
                onClick={() => pick(k)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    pick(k)
                  }
                }}
                className={`flex cursor-pointer items-baseline gap-2 px-3 py-1 text-sm outline-none hover:bg-amber-50 focus:bg-amber-100 dark:hover:bg-amber-950/40 dark:focus:bg-amber-900/50 ${k === index ? 'font-medium text-amber-900 dark:text-amber-200' : 'text-neutral-800 dark:text-neutral-200'}`}
              >
                <span className="w-20 shrink-0 whitespace-nowrap">Version {k + 1}</span>
                <span className="text-xs whitespace-nowrap text-neutral-500">{format(r.modifiedTime)}</span>
                {k === revisions.length - 1 && <span className="ml-auto shrink-0 pl-2 text-xs text-teal-700 dark:text-teal-400">{t('Current')}</span>}
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}

/** On a narrow bar, the diff options (unchanged lines, layout) in a menu instead of the toggles. */
function DiffOptionsMenu() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const showUnchanged = useSettings((s) => s.showUnchanged)
  const setShowUnchanged = useSettings((s) => s.setShowUnchanged)
  const sideBySideDiff = useSettings((s) => s.sideBySideDiff)
  const setSideBySideDiff = useSettings((s) => s.setSideBySideDiff)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])

  const item = (checked: boolean, label: string, toggle: () => void) => (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={toggle}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm whitespace-nowrap text-neutral-800 hover:bg-amber-50 dark:text-neutral-200 dark:hover:bg-amber-950/40"
    >
      <Check size={14} className={checked ? 'text-amber-700 dark:text-amber-400' : 'invisible'} />
      {label}
    </button>
  )

  return (
    <div
      ref={root}
      className="relative shrink-0 @3xl:hidden"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <button
        type="button"
        className={barButton}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={t('Diff options')}
        aria-label={t('Diff options')}
      >
        <Ellipsis size={16} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-30 mt-1 rounded-popup border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
        >
          {item(showUnchanged, t('Show unchanged lines'), () => setShowUnchanged(!showUnchanged))}
          {item(sideBySideDiff, t('Side-by-side diff'), () => setSideBySideDiff(!sideBySideDiff))}
        </div>
      )}
    </div>
  )
}

/** Shows every unchanged line, or folds runs of them away from the changes. */
function UnchangedToggle() {
  const t = useT()
  const on = useSettings((s) => s.showUnchanged)
  const setOn = useSettings((s) => s.setShowUnchanged)
  const label = on ? t('Fold unchanged lines') : t('Show unchanged lines')
  return (
    <button
      type="button"
      className={`${barButton} ${on ? 'bg-amber-200/70 dark:bg-amber-900/70' : ''}`}
      aria-pressed={on}
      onClick={() => setOn(!on)}
      title={label}
      aria-label={t('Show unchanged lines')}
    >
      {on ? <FoldVertical size={16} /> : <UnfoldVertical size={16} />}
    </button>
  )
}

/** Switches the diff between one column and two (before, after). */
function LayoutToggle() {
  const t = useT()
  const on = useSettings((s) => s.sideBySideDiff)
  const setOn = useSettings((s) => s.setSideBySideDiff)
  const option = (active: boolean) => `${barButton} ${active ? 'bg-amber-200/70 dark:bg-amber-900/70' : ''}`
  return (
    <div role="group" aria-label={t('Diff layout')} className="flex shrink-0 items-center">
      <button type="button" className={option(!on)} aria-pressed={!on} onClick={() => setOn(false)} title={t('Inline diff')}>
        <Rows2 size={16} />
      </button>
      <button type="button" className={option(on)} aria-pressed={on} onClick={() => setOn(true)} title={t('Side-by-side diff')}>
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

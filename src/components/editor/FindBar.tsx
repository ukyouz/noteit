import { useEditorState, type Editor } from '@tiptap/react'
import { CaseSensitive, ChevronDown, ChevronRight, ChevronUp, Regex, ReplaceAll, Replace, WholeWord, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { replaceAll, replaceCurrent, reveal, searchState, setSearch, step, type SearchOptions } from '../../editorExtensions/searchReplace'
import { useT } from '../../i18n'

/** Find (and, while editing, replace) in the note: floats at the top right of the editor. */
export function FindBar({
  editor,
  editing,
  withReplace,
  focusAt,
  onClose,
}: {
  editor: Editor
  editing: boolean
  withReplace: boolean
  /** Changes each time the shortcut is pressed, to focus the find box again. */
  focusAt: number
  onClose: () => void
}) {
  const t = useT()
  const [options, setOptions] = useState<SearchOptions>(() => {
    // Start from the selected text, if it's on one line.
    const { from, to, empty } = editor.state.selection
    const text = empty ? '' : editor.state.doc.textBetween(from, to, '\n')
    return { query: text.includes('\n') ? '' : text, caseSensitive: false, regex: false, wholeWord: false }
  })
  const [replace, setReplace] = useState('')
  const [showReplace, setShowReplace] = useState(withReplace && editing)
  const find = useRef<HTMLInputElement>(null)
  const { count, current, error } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const s = searchState(editor.state)
      return { count: s.matches.length, current: s.current, error: s.error }
    },
  })

  useEffect(() => {
    find.current?.focus()
    find.current?.select()
  }, [focusAt])

  // Search as you type; clear the highlights when closing.
  useEffect(() => {
    setSearch(editor.view, options)
  }, [editor, options])
  useEffect(() => () => setSearch(editor.view, { query: '', caseSensitive: false, regex: false, wholeWord: false }), [editor])

  const close = () => {
    onClose()
    if (editing) editor.view.focus()
  }

  const onFindKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      step(editor.view, e.shiftKey ? -1 : 1)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }
  const onReplaceKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (e.metaKey || e.ctrlKey) replaceAll(editor.view, replace)
      else replaceCurrent(editor.view, replace)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  const toggle = (key: 'caseSensitive' | 'regex' | 'wholeWord') => setOptions((o) => ({ ...o, [key]: !o[key] }))
  const canReplace = editing && count > 0

  return (
    <div
      role="search"
      aria-label={t('Find in note')}
      className="find-bar absolute top-2 right-4 z-30 flex items-center gap-1 rounded-popup border border-neutral-200 bg-white p-1.5 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {editing && (
        <IconButton
          icon={showReplace ? ChevronDown : ChevronRight}
          label={showReplace ? t('Hide replace') : t('Show replace')}
          onClick={() => setShowReplace(!showReplace)}
        />
      )}
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <div
            className={`flex items-center rounded-md border bg-white pr-0.5 dark:bg-neutral-950 ${error ? 'border-red-400' : 'border-neutral-300 focus-within:border-neutral-500 dark:border-neutral-700'}`}
          >
            <input
              ref={find}
              aria-label={t('Find')}
              placeholder={t('Find')}
              value={options.query}
              onChange={(e) => setOptions((o) => ({ ...o, query: e.target.value }))}
              onKeyDown={onFindKey}
              spellCheck={false}
              className="w-44 bg-transparent px-2 py-1 text-sm outline-none"
            />
            <IconButton icon={CaseSensitive} label={t('Match case')} pressed={options.caseSensitive} onClick={() => toggle('caseSensitive')} />
            <IconButton icon={WholeWord} label={t('Whole word')} pressed={options.wholeWord} onClick={() => toggle('wholeWord')} />
            <IconButton icon={Regex} label={t('Regular expression')} pressed={options.regex} onClick={() => toggle('regex')} />
          </div>
          <span className="w-16 shrink-0 text-center text-xs text-neutral-500 tabular-nums" aria-live="polite">
            {!options.query ? '' : error ? t('Bad regex') : count ? t('{n} of {total}', { n: current + 1, total: count }) : t('No results')}
          </span>
          <IconButton icon={ChevronUp} label={t('Previous match (Shift+Enter)')} disabled={!count} onClick={() => step(editor.view, -1)} />
          <IconButton icon={ChevronDown} label={t('Next match (Enter)')} disabled={!count} onClick={() => step(editor.view, 1)} />
          <IconButton icon={X} label={t('Close (Esc)')} onClick={close} />
        </div>
        {editing && showReplace && (
          <div className="flex items-center gap-1">
            <input
              aria-label={t('Replace')}
              placeholder={t('Replace')}
              value={replace}
              onChange={(e) => setReplace(e.target.value)}
              onKeyDown={onReplaceKey}
              onFocus={() => reveal(editor.view)}
              spellCheck={false}
              className="w-[15.5rem] rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-950"
            />
            <IconButton icon={Replace} label={t('Replace (Enter)')} disabled={!canReplace} onClick={() => replaceCurrent(editor.view, replace)} />
            <IconButton icon={ReplaceAll} label={t('Replace all (Cmd/Ctrl+Enter)')} disabled={!canReplace} onClick={() => replaceAll(editor.view, replace)} />
          </div>
        )}
      </div>
    </div>
  )
}

function IconButton({
  icon: Icon,
  label,
  pressed,
  disabled,
  onClick,
  className = '',
}: {
  icon: LucideIcon
  label: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      // Keep focus in the find box.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`shrink-0 rounded p-1 disabled:opacity-30 disabled:hover:bg-transparent ${pressed ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'} ${className}`}
    >
      <Icon size={16} />
    </button>
  )
}

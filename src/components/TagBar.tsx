import { Hash, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import {
  readAttributes,
  readEntries,
  readFields,
  readTags,
  sameTag,
  setEntries,
  tagNameProblem,
  type FieldKind,
  type Fields,
} from '../notes/frontmatter'
import { useApp } from '../state'
import { tagNotes, tagOfItem } from '../notes/tagTree'
import { addField, fieldsOf, openTag, removeField, renameField } from '../notes/tagIndex'
import type { DriveItem } from '../backends/types'
import { useT } from '../i18n'

const chip =
  'inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-sm text-teal-800 dark:bg-teal-900/40 dark:text-teal-200'
const input =
  'h-7 rounded border border-neutral-300 bg-transparent px-2 text-sm outline-none focus:border-teal-600 dark:border-neutral-700'

/**
 * Above the note: its tags and the values of their fields. In edit mode they
 * can be changed (an edit to the frontmatter, saved with the note); on a tag
 * note in view mode, the tag's fields can be added, renamed or removed.
 */
export function TagBar({
  noteId,
  front,
  editing,
  onChange,
  side = false,
  visible = true,
}: {
  noteId: string
  front: string
  editing: boolean
  onChange: (front: string) => void
  /** In the column beside the note: names above values, no box. */
  side?: boolean
  /** False while it's mounted but hidden (the closed side panel): its tags' fields aren't read then. */
  visible?: boolean
}) {
  const t = useT()
  // Names in a column left of their values; beside the note, spaced like its Info section.
  const pairs = side ? 'grid grid-cols-[auto_1fr] gap-x-3 gap-y-1' : 'grid grid-cols-[max-content_1fr] gap-x-4 gap-y-0.5'
  const tags = useMemo(() => readTags(front), [front])
  const entries = useMemo(() => readEntries(front), [front])
  const tagNote = useApp((s) => (tagOfItem(noteId, s) === null ? undefined : itemIn(s, noteId)))
  const knownTags = useApp(useShallow((s) => tagNotes(s).map((t) => t.tag)))
  const [fields, setFields] = useState<Record<string, Fields>>({})
  const tagsKey = tags.join('\n')

  // Each tag's fields, from its tag note (read again when editing starts).
  useEffect(() => {
    if (!visible) return
    let current = true
    void fieldsOf(tagsKey ? tagsKey.split('\n') : []).then((f) => current && setFields(f))
    return () => {
      current = false
    }
  }, [tagsKey, editing, knownTags.length, visible])

  // Fields of all the note's tags; a name two tags share shows once.
  const allFields: Fields = []
  for (const t of tags) for (const f of fields[t] ?? []) if (!allFields.some(([n]) => n === f[0])) allFields.push(f)
  const fieldNames = new Set(allFields.map(([n]) => n))
  const others = readAttributes(front).filter(([k]) => !fieldNames.has(k))

  const setTags = (next: string[]) => onChange(setEntries(front, { tags: next, tag: null }))
  const setValue = (name: string, value: string) => onChange(setEntries(front, { [name]: value.trim() ? value : null }))

  if (!editing) {
    const values = allFields
      .map(([n]) => [n, entries.get(n)] as const)
      .filter(([, v]) => typeof v === 'string' && v)
      .map(([n, v]) => [n, v as string] as [string, string])
    const shown = [...values, ...others]
    if (!tags.length && !shown.length && !tagNote) return null
    return (
      <div data-tagbar className={`flex flex-col gap-2 text-sm ${side ? '' : 'mb-6'}`}>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <button key={tag} type="button" onClick={() => void openTag(tag)} title={t('Open the tag “{name}”', { name: tag })} className={`${chip} hover:bg-teal-100 dark:hover:bg-teal-900/70`}>
                <Hash size={13} />
                {tag}
              </button>
            ))}
          </div>
        )}
        {shown.length > 0 && (
          <dl className={`${pairs} text-neutral-900 dark:text-neutral-100`}>
            {shown.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-neutral-500">{k}</dt>
                <dd className="min-w-0 break-words">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {tagNote && <FieldsEditor tagNote={tagNote} front={front} />}
      </div>
    )
  }

  return (
    <div data-tagbar className={`flex flex-col gap-3 text-sm ${side ? '' : 'mb-6 rounded-md border border-neutral-200 p-3 dark:border-neutral-800'}`}>
      <TagInput tags={tags} known={knownTags} onChange={setTags} />
      {allFields.length > 0 && (
        <div className={side ? 'flex flex-col gap-1 [&_select]:mb-1.5 [&_input]:mb-1.5' : 'grid grid-cols-[max-content_1fr] items-center gap-x-3 gap-y-1.5'}>
          {allFields.map(([name, kind]) => {
            const v = entries.get(name)
            const value = typeof v === 'string' ? v : ''
            return (
              <label key={name} className="contents">
                <span className="text-neutral-500">{name}</span>
                <FieldInput kind={kind} value={value} onChange={(x) => setValue(name, x)} />
              </label>
            )
          })}
        </div>
      )}
      {others.length > 0 && (
        <dl className={`${pairs} text-neutral-500`}>
          {others.map(([k, v]) => (
            <div key={k} className="contents" title={t('Change it in plaintext mode')}>
              <dt className="text-neutral-400">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

function itemIn(s: { parentOf: Record<string, string>; children: Record<string, DriveItem[]> }, id: string) {
  const parent = s.parentOf[id]
  return parent ? s.children[parent]?.find((i) => i.id === id) : undefined
}

function FieldInput({ kind, value, onChange }: { kind: FieldKind; value: string; onChange: (v: string) => void }) {
  if (Array.isArray(kind)) {
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${input} dark:bg-neutral-900`}>
        <option value="">—</option>
        {/* A value no longer among the options still shows. */}
        {value && !kind.includes(value) && <option value={value}>{value}</option>}
        {kind.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  }
  return (
    <input
      type={kind === 'date' ? 'date' : kind === 'number' ? 'number' : 'text'}
      step={kind === 'number' ? 'any' : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${input} min-w-0`}
    />
  )
}

/** The note's tags as chips, and a box to add one (Enter or comma). */
function TagInput({ tags, known, onChange }: { tags: string[]; known: string[]; onChange: (tags: string[]) => void }) {
  const t = useT()
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  // Known tags not on the note yet, those containing what's typed first.
  const q = draft.trim().replace(/^#/, '').toLowerCase()
  const suggestions = known
    .filter((k) => !tags.some((t) => sameTag(t, k)) && k.toLowerCase().includes(q))
    .sort((a, b) => Number(!a.toLowerCase().startsWith(q)) - Number(!b.toLowerCase().startsWith(q)) || a.localeCompare(b))
    .slice(0, 8)
  const showMenu = open && suggestions.length > 0

  const add = (picked?: string) => {
    const t = (picked ?? draft).trim().replace(/^#/, '')
    if (!t) return
    const p = tagNameProblem(t)
    if (p) {
      setProblem(p)
      return
    }
    // Typed in another case: use the tag as it's already named.
    const name = known.find((k) => sameTag(k, t)) ?? t
    if (!tags.some((x) => sameTag(x, name))) onChange([...tags, name])
    setDraft('')
    setProblem(null)
    setActive(0)
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (showMenu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      const n = suggestions.length
      setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    } else if (showMenu && e.key === 'Escape') {
      // Close the menu only, not edit mode.
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Enter' && showMenu) {
      e.preventDefault()
      add(suggestions[Math.min(active, suggestions.length - 1)])
    } else if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !draft && tags.length) {
      onChange(tags.slice(0, -1))
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => (
          <span key={tag} className={chip}>
            <Hash size={13} />
            {tag}
            <button type="button" onClick={() => onChange(tags.filter((x) => x !== tag))} aria-label={t('Remove the tag {name}', { name: tag })} className="ml-0.5 rounded-full p-0.5 hover:bg-teal-200 dark:hover:bg-teal-800">
              <X size={10} />
            </button>
          </span>
        ))}
        <div className="relative min-w-24 flex-1">
          <input
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              setProblem(null)
              setOpen(true)
              setActive(0)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            onBlur={() => {
              setOpen(false)
              add()
            }}
            placeholder={tags.length ? t('Add tag') : t('Add a tag')}
            aria-label={t('Add a tag')}
            role="combobox"
            aria-expanded={showMenu}
            aria-controls="noteit-tag-suggestions"
            autoComplete="off"
            className="w-full bg-transparent px-1 py-0.5 text-sm outline-none"
          />
          {showMenu && (
            <div
              id="noteit-tag-suggestions"
              role="listbox"
              aria-label={t('Tags')}
              // Keep focus in the box while picking.
              onMouseDown={(e) => e.preventDefault()}
              className="absolute top-full left-0 z-50 mt-1 max-h-72 w-56 overflow-y-auto rounded-popup border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
            >
              {suggestions.map((k, i) => (
                <button
                  key={k}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => add(k)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${i === active ? 'bg-neutral-100 dark:bg-neutral-800' : ''}`}
                >
                  <Hash size={14} className="shrink-0 text-neutral-400" />
                  {k}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {problem && <p className="text-xs text-red-600 dark:text-red-400">{problem}</p>}
    </div>
  )
}

const kindLabel = (k: FieldKind) => (Array.isArray(k) ? `choice: ${k.join(', ')}` : k)

/** On a tag note: its fields, which every note with the tag gets. Changes save at once. */
function FieldsEditor({ tagNote, front }: { tagNote: DriveItem; front: string }) {
  const t = useT()
  const fields = useMemo(() => readFields(front), [front])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'text' | 'number' | 'date' | 'choice'>('text')
  const [options, setOptions] = useState('')

  const act = async (job: () => Promise<string | null | void>) => {
    setBusy(true)
    setProblem(null)
    try {
      const p = await job()
      if (p) setProblem(p)
      return !p
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const onAdd = async (e: FormEvent) => {
    e.preventDefault()
    const k: FieldKind = kind === 'choice' ? options.split(',').map((o) => o.trim()).filter(Boolean) : kind
    if (await act(() => addField(tagNote, name, k))) {
      setName('')
      setOptions('')
    }
  }

  return (
    <section aria-label={t('Fields')} className="mt-2 rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
      <h3 className="mb-2 text-xs font-medium tracking-wide text-neutral-500 uppercase">{t('Fields of notes with this tag')}</h3>
      {fields.length === 0 && <p className="mb-2 text-neutral-500">{t('No fields yet.')}</p>}
      <ul className="mb-2 flex flex-col gap-1">
        {fields.map(([n, k]) => (
          <li key={n} className="flex flex-wrap items-center gap-2">
            {renaming?.from === n ? (
              <form
                className="flex min-w-0 flex-wrap items-center gap-1"
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (await act(() => renameField(tagNote, n, renaming.to))) setRenaming(null)
                }}
              >
                <input autoFocus value={renaming.to} onChange={(e) => setRenaming({ from: n, to: e.target.value })} className={`${input} w-32 min-w-0 flex-1`} aria-label={t('New field name')} />
                <button type="submit" disabled={busy} className="rounded px-2 py-1 text-teal-700 hover:bg-neutral-100 dark:text-teal-400 dark:hover:bg-neutral-800">
                  {t('Rename')}
                </button>
                <button type="button" onClick={() => setRenaming(null)} className="rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  {t('Cancel')}
                </button>
              </form>
            ) : (
              <>
                <span className="font-medium">{n}</span>
                <span className="text-neutral-500">{kindLabel(k)}</span>
                <button type="button" onClick={() => setRenaming({ from: n, to: n })} title={t('Rename (renames it in every note with this tag)')} aria-label={t('Rename {name}', { name: n })} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800">
                  <Pencil size={12} />
                </button>
                <button type="button" onClick={() => setRemoving(n)} title={t('Remove')} aria-label={t('Remove {name}', { name: n })} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800">
                  <Trash2 size={12} />
                </button>
              </>
            )}
            {removing === n && (
              <span className="flex flex-wrap items-center gap-1 text-xs">
                Remove “{n}”:
                <button type="button" disabled={busy} onClick={() => void act(() => removeField(tagNote, n, false)).then(() => setRemoving(null))} className="rounded px-2 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  {t('Keep values in notes')}
                </button>
                <button type="button" disabled={busy} onClick={() => void act(() => removeField(tagNote, n, true)).then(() => setRemoving(null))} className="rounded px-2 py-0.5 text-red-600 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  {t('Delete values too')}
                </button>
                <button type="button" onClick={() => setRemoving(null)} className="rounded px-2 py-0.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  {t('Cancel')}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void onAdd(e)} className="flex flex-wrap items-center gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('New field')} aria-label={t('New field name')} className={`${input} w-32`} />
        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label={t('Field kind')} className={`${input} dark:bg-neutral-900`}>
          <option value="text">{t('Text')}</option>
          <option value="number">{t('Number')}</option>
          <option value="date">{t('Date')}</option>
          <option value="choice">{t('Choice')}</option>
        </select>
        {kind === 'choice' && (
          <input value={options} onChange={(e) => setOptions(e.target.value)} placeholder={t('Options, comma-separated')} aria-label={t('Choice options')} className={`${input} w-full min-w-0`} />
        )}
        <button type="submit" disabled={busy || !name.trim()} className="flex items-center gap-1 rounded px-2 py-1 text-teal-700 hover:bg-neutral-100 disabled:opacity-50 dark:text-teal-400 dark:hover:bg-neutral-800">
          <Plus size={13} />
          {t('Add field')}
        </button>
      </form>
      {problem && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{problem}</p>}
    </section>
  )
}

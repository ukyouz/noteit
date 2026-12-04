import type { Editor } from '@tiptap/core'
import { Check, File as FileIcon, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { attachmentUrl, listAttachments, type Attachment } from '../attachments'
import { insertAttachments, useAttachmentBrowser as useBrowser } from './attachments'
import { useT } from '../i18n'

/* Pick files already in the attachments folder and put them in the note. */

const close = () => useBrowser.setState({ editor: null })

export function AttachmentBrowser() {
  const editor = useBrowser((s) => s.editor)
  if (!editor) return null
  return <BrowserDialog editor={editor} />
}

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; items: Attachment[] }

function BrowserDialog({ editor }: { editor: Editor }) {
  const t = useT()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])

  useEffect(() => {
    let live = true
    listAttachments().then(
      (items) => live && setLoad({ state: 'ready', items }),
      (e: unknown) => live && setLoad({ state: 'error', message: e instanceof Error ? e.message : String(e) }),
    )
    return () => {
      live = false
    }
  }, [])

  const shown = useMemo(() => {
    if (load.state !== 'ready') return []
    const q = query.trim().toLowerCase()
    return q ? load.items.filter((a) => `${a.folder}/${a.name}`.toLowerCase().includes(q)) : load.items
  }, [load, query])

  const insert = (hrefs: string[]) => {
    if (load.state !== 'ready' || !hrefs.length) return
    const byHref = new Map(load.items.map((a) => [a.href, a]))
    close()
    insertAttachments(editor, hrefs.map((h) => byHref.get(h)).filter((a) => a !== undefined))
  }

  const toggle = (href: string) =>
    setPicked((p) => (p.includes(href) ? p.filter((h) => h !== href) : [...p, href]))

  const cancel = () => {
    close()
    editor.commands.focus()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancel()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attachments-title"
      onMouseDown={(e) => e.target === e.currentTarget && cancel()}
    >
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <h2 id="attachments-title" className="text-base font-semibold">{t('Insert from attachments')}</h2>
          <button
            type="button"
            onClick={cancel}
            aria-label={t('Close')}
            className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-4 pt-3">
          <label className="flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-1.5 focus-within:border-teal-500 dark:border-neutral-700">
            <Search size={15} className="shrink-0 text-neutral-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') insert(picked.length ? picked : shown.slice(0, 1).map((a) => a.href))
              }}
              placeholder={t('Filter by name or month')}
              aria-label={t('Filter attachments')}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
        </div>
        <div className="min-h-48 flex-1 overflow-y-auto p-4">
          {load.state === 'loading' && <p className="text-sm text-neutral-500">{t('Loading attachments…')}</p>}
          {load.state === 'error' && (
            <p className="text-sm text-red-600 dark:text-red-400">Couldn't load attachments: {load.message}</p>
          )}
          {load.state === 'ready' && load.items.length === 0 && (
            <p className="text-sm text-neutral-500">
              {t('No uploads yet. Paste or drop an image into a note, or use the paperclip, to add one.')}
            </p>
          )}
          {load.state === 'ready' && load.items.length > 0 && shown.length === 0 && (
            <p className="text-sm text-neutral-500">Nothing matches “{query}”.</p>
          )}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" aria-label={t('Attachments')}>
            {shown.map((a) => (
              <Tile
                key={a.href}
                item={a}
                picked={picked.includes(a.href)}
                onToggle={() => toggle(a.href)}
                onInsert={() => insert([a.href])}
              />
            ))}
          </ul>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-4 py-3 dark:border-neutral-800">
          <p className="text-xs text-neutral-500">
            {picked.length ? t('{n} selected', { n: picked.length }) : t('Click to select, double-click to insert one.')}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={cancel}
              className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              {t('Cancel')}
            </button>
            <button
              type="button"
              disabled={!picked.length}
              onClick={() => insert(picked)}
              className="rounded-md bg-teal-600 px-3 py-1.5 text-sm text-white hover:bg-teal-700 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Insert{picked.length > 1 ? ` ${picked.length}` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Tile(props: { item: Attachment; picked: boolean; onToggle: () => void; onInsert: () => void }) {
  const { item, picked, onToggle, onInsert } = props
  return (
    <li>
      <button
        type="button"
        aria-pressed={picked}
        title={`${item.folder ? `${item.folder}/` : ''}${item.name}`}
        onClick={onToggle}
        onDoubleClick={onInsert}
        className={`relative flex w-full flex-col overflow-hidden rounded-lg border text-left ${picked ? 'border-teal-500 ring-2 ring-teal-500/40' : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500'}`}
      >
        <span className="flex aspect-[4/3] items-center justify-center bg-neutral-100 dark:bg-neutral-800">
          {item.isImage ? <Thumb href={item.href} /> : <FileIcon size={28} className="text-neutral-400" />}
        </span>
        <span className="px-2 py-1.5">
          <span className="block truncate text-xs font-medium">{item.name}</span>
          <span className="block truncate text-[11px] text-neutral-500">
            {[item.folder, item.size !== undefined && formatSize(item.size)].filter(Boolean).join(' · ') || ' '}
          </span>
        </span>
        {picked && (
          <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-teal-600 text-white">
            <Check size={13} />
          </span>
        )}
      </button>
    </li>
  )
}

/** An image preview, loaded only once its tile scrolls into view. */
function Thumb({ href }: { href: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let live = true
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      seen.disconnect()
      attachmentUrl(href).then(
        (u) => live && setUrl(u),
        () => live && setFailed(true),
      )
    })
    seen.observe(el)
    return () => {
      live = false
      seen.disconnect()
    }
  }, [href])

  return (
    <span ref={ref} className="flex size-full items-center justify-center">
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <FileIcon size={28} className={failed ? 'text-red-400' : 'text-neutral-300 dark:text-neutral-600'} />
      )}
    </span>
  )
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

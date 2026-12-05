import type { Editor } from '@tiptap/core'
import { Check, File as FileIcon, Search, Upload, X } from 'lucide-react'
import { closeButton } from './barStyles'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { attachmentUrl, listAttachments, openAttachment, uploadAttachment, type Attachment } from '../attachments'
import { insertAttachments, pickFiles, useAttachmentBrowser as useBrowser } from './attachments'
import { useT } from '../i18n'

/*
 * Files in the attachments folder: pick some to put in the note, or (opened
 * from the sidebar, with no note to insert into) open them. Both can upload.
 */

const close = () => useBrowser.setState({ open: false, editor: null })

export function AttachmentBrowser() {
  const open = useBrowser((s) => s.open)
  const editor = useBrowser((s) => s.editor)
  if (!open) return null
  return <BrowserDialog editor={editor && !editor.isDestroyed ? editor : null} />
}

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; items: Attachment[] }

function BrowserDialog({ editor }: { editor: Editor | null }) {
  const t = useT()
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [uploading, setUploading] = useState(0)
  const [dragOver, setDragOver] = useState(false)
  const downOnBackdrop = useRef(false)
  const live = useRef(true)

  const reload = useCallback(
    () =>
      listAttachments().then(
        (items) => live.current && setLoad({ state: 'ready', items }),
        (e: unknown) => live.current && setLoad({ state: 'error', message: e instanceof Error ? e.message : String(e) }),
      ),
    [],
  )

  useEffect(() => {
    live.current = true
    void reload()
    return () => {
      live.current = false
    }
  }, [reload])

  const upload = (files: File[]) => {
    if (!files.length) return
    setUploading((n) => n + files.length)
    const hrefs: string[] = []
    const done = files.map((file) => {
      const { href, done } = uploadAttachment(file)
      hrefs.push(href)
      // A failed upload already shows an error; just stop counting it.
      return done.catch(() => {}).finally(() => live.current && setUploading((n) => n - 1))
    })
    void Promise.all(done).then(() => {
      if (!live.current) return
      void reload()
      // Ready to insert what was just uploaded.
      if (editor) setPicked((p) => [...p, ...hrefs.filter((h) => !p.includes(h))])
    })
  }

  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setDragOver(false)
    upload([...e.dataTransfer.files])
  }

  const shown = useMemo(() => {
    if (load.state !== 'ready') return []
    const q = query.trim().toLowerCase()
    return q ? load.items.filter((a) => `${a.folder}/${a.name}`.toLowerCase().includes(q)) : load.items
  }, [load, query])

  const insert = (hrefs: string[]) => {
    if (!editor || load.state !== 'ready' || !hrefs.length) return
    const byHref = new Map(load.items.map((a) => [a.href, a]))
    close()
    insertAttachments(editor, hrefs.map((h) => byHref.get(h)).filter((a) => a !== undefined))
  }

  const toggle = (href: string) =>
    setPicked((p) => (p.includes(href) ? p.filter((h) => h !== href) : [...p, href]))

  const cancel = () => {
    close()
    editor?.commands.focus()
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm backdrop-in p-4 max-[400px]:p-1.5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attachments-title"
      // Closed on click, not mousedown, so a click on the sidebar's paperclip
      // (under this backdrop) ends here and doesn't reopen the browser.
      onMouseDown={(e) => (downOnBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => downOnBackdrop.current && e.target === e.currentTarget && cancel()}
    >
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragOver(false)}
        onDrop={onDrop}
        className={`flex max-h-[80vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl dark:bg-neutral-900 ${dragOver ? 'ring-2 ring-teal-500' : ''}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-neutral-200 px-4 py-3 max-[400px]:px-2.5 dark:border-neutral-800">
          <h2 id="attachments-title" className="truncate text-base font-semibold">{editor ? t('Insert from attachments') : t('Attachments')}</h2>
          <button type="button" onClick={cancel} aria-label={t('Close')} title={t('Close')} className={`-my-1 -mr-2 shrink-0 ${closeButton}`}>
            <X size={16} />
          </button>
        </div>
        <div className="px-4 pt-3 max-[400px]:px-2.5">
          <label className="flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-1.5 focus-within:border-teal-500 dark:border-neutral-700">
            <Search size={15} className="shrink-0 text-neutral-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                if (editor) insert(picked.length ? picked : shown.slice(0, 1).map((a) => a.href))
                else if (shown[0]) openAttachment(shown[0].href)
              }}
              placeholder={t('Filter by name or month')}
              aria-label={t('Filter attachments')}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
        </div>
        <div className="min-h-48 flex-1 overflow-y-auto p-4 max-[400px]:p-2.5">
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
          <ul className="grid grid-cols-2 gap-3 max-[400px]:gap-2 sm:grid-cols-3 md:grid-cols-4" aria-label={t('Attachments')}>
            {shown.map((a) => (
              <Tile
                key={a.href}
                item={a}
                picked={picked.includes(a.href)}
                onToggle={() => (editor ? toggle(a.href) : openAttachment(a.href))}
                onInsert={() => editor && insert([a.href])}
              />
            ))}
          </ul>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-4 py-3 max-[400px]:px-2.5 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              disabled={load.state === 'loading'}
              onClick={() => void pickFiles().then(upload)}
              title={t('Upload files to the attachments folder')}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              <Upload size={15} /> {t('Upload')}
            </button>
            <p className="truncate text-xs text-neutral-500">
              {uploading
                ? t('Uploading {n}…', { n: uploading })
                : picked.length
                  ? t('{n} selected', { n: picked.length })
                  : editor
                    ? t('Click to select, double-click to insert one.')
                    : t('Click a file to open it, or drop files here to upload.')}
            </p>
          </div>
          {editor && <div className="flex shrink-0 gap-2">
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
          </div>}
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

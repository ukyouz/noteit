import type { Editor } from '@tiptap/core'
import { Check, ChevronRight, ExternalLink, File as FileIcon, Images, Link, FileUp, Folder, FolderTree, LayoutGrid, Search, Table2, TextCursorInput, Trash2, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { attachmentUrl, deleteAttachments, listAttachments, openAttachment, renameAttachment, uploadAttachment, type Attachment } from '../notes/attachments'
import { insertAttachments, insertImageUrl, pickFiles, useAttachmentBrowser as useBrowser } from '../editorExtensions/imageExtension'
import { SegmentedGroup } from './SegmentedGroup'
import { useT } from '../i18n'
import { useSettings } from '../settings'
import { formatTime } from '../utils/formatTime'
import { Modal, modalButton, modalDangerButton, modalDangerIconButton, modalIconButton, modalPrimaryButton } from './Modal'
import { isCloud, providers } from '../backends/cloud'
import { useApp } from '../state'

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
  const [url, setUrl] = useState('')
  const [tab, setTab] = useState<'library' | 'url'>('library')
  // The tabs are for inserting into a note; from the sidebar it's only the library.
  const byUrl = !!editor && tab === 'url'
  const urlInput = useRef<HTMLInputElement>(null)
  // Clicking a tab takes the focus; give it to the field that appeared.
  useEffect(() => {
    if (byUrl) requestAnimationFrame(() => urlInput.current?.focus())
  }, [byUrl])
  const view = useSettings((s) => s.attachmentView)
  const setView = useSettings((s) => s.setAttachmentView)
  const folders = useSettings((s) => s.attachmentFolders)
  const setFolders = useSettings((s) => s.setAttachmentFolders)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [confirm, setConfirm] = useState<'rename' | 'delete' | null>(null)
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
      if (editor) setTab('library')
      if (editor) setPicked((p) => [...p, ...hrefs.filter((h) => !p.includes(h))])
    })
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

  const insertUrl = () => {
    const href = url.trim()
    if (!editor || !href) return
    close()
    insertImageUrl(editor, href)
  }

  // Click selects just that one (again: none), ⌘/Ctrl-click adds or removes it;
  // the selection is to insert, open, rename or delete. Double-click inserts or opens that one.
  const open = (a: Attachment, add: boolean) =>
    add ? toggle(a.href) : setPicked((p) => (p.length === 1 && p[0] === a.href ? [] : [a.href]))
  const insertOne = (a: Attachment) => (editor ? insert([a.href]) : openAttachment(a.href))
  const pickedItems = load.state === 'ready' ? load.items.filter((a) => picked.includes(a.href)) : []
  const afterChange = () => {
    setConfirm(null)
    setPicked([])
    void reload()
  }
  const toggleFolder = (path: string) => setCollapsed((c) => (c.includes(path) ? c.filter((p) => p !== path) : [...c, path]))
  const forceOpen = query.trim() !== ''

  const renderItems = (items: Attachment[], showFolder: boolean) => (
    <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6" aria-label={t('Attachments')}>
      {items.map((a) => (
        <Tile
          showFolder={showFolder}
          key={a.href}
          item={a}
          picked={picked.includes(a.href)}
          onToggle={(add) => open(a, add)}
          onInsert={() => insertOne(a)}
        />
      ))}
    </ul>
  )

  const toggle = (href: string) =>
    setPicked((p) => (p.includes(href) ? p.filter((h) => h !== href) : [...p, href]))

  const cancel = () => {
    close()
    editor?.commands.focus()
  }

  return (
    <>
    <Modal
      onClose={cancel}
      size="full"
      title={editor ? t('Insert image or file') : t('Attachments')}
      onDropFiles={upload}
      actions={
        <>
            <button
              type="button"
              aria-pressed={folders}
              aria-label={t('Show folders')}
              title={t('Show folders')}
              onClick={() => setFolders(!folders)}
              className={`flex size-8 items-center justify-center rounded-md border ${folders ? 'border-neutral-300 bg-neutral-200 text-neutral-900 dark:border-neutral-700 dark:bg-neutral-700 dark:text-neutral-100' : 'border-neutral-300 text-neutral-500 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'}`}
            >
              <FolderTree size={18} />
            </button>
            <div role="group" aria-label={t('View')} className="flex shrink-0 rounded-md border border-neutral-300 p-0.5 dark:border-neutral-700">
              {([
                ['grid', LayoutGrid, t('Thumbnail view')],
                ['table', Table2, t('Table view')],
              ] as const).map(([v, Icon, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  aria-label={label}
                  title={label}
                  onClick={() => setView(v)}
                  className={`rounded p-1 ${view === v ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
        </>
      }
      toolbar={
        <div className="flex flex-col gap-2">
          {editor && (
            <SegmentedGroup
              ariaLabel={t('Source')}
              className="self-start"
              options={[
                { value: 'library', label: 'Media library', icon: Images, showLabel: true },
                { value: 'url', label: 'From a link', icon: Link, showLabel: true },
              ]}
              value={tab}
              onChange={setTab}
            />
          )}
          {byUrl ? (
            <label className="flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-1.5 focus-within:border-teal-500 dark:border-neutral-700">
              <Link size={15} className="shrink-0 text-neutral-400" />
              <input
                ref={urlInput}
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    insertUrl()
                  }
                }}
                placeholder={t('Paste an image link')}
                aria-label={t('Image URL')}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          ) : (
            <label className="flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-1.5 focus-within:border-teal-500 dark:border-neutral-700">
              <Search size={15} className="shrink-0 text-neutral-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  if (editor) insert(picked.length ? picked : shown.slice(0, 1).map((a) => a.href))
                  else (picked.length ? picked : shown.slice(0, 1).map((a) => a.href)).forEach(openAttachment)
                }}
                placeholder={t('Filter by name or month')}
                aria-label={t('Filter attachments')}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          )}
        </div>
      }
      footerStart={
        <>
            <button
              type="button"
              disabled={load.state === 'loading'}
              onClick={() => void pickFiles().then(upload)}
              title={t('Upload files to the attachments folder')}
              aria-label={t('Upload')}
              className={`shrink-0 ${modalButton} flex items-center gap-1.5`}
            >
              <FileUp size={16} />
              <span className="max-sm:hidden">{t('Upload')}</span>
            </button>
            <p className="truncate text-xs text-neutral-500">
              {uploading
                ? t('Uploading {n}…', { n: uploading })
                : picked.length
                  ? t('{n} selected', { n: picked.length })
                  : null}
            </p>
        </>
      }
      footer={
        <>
          {picked.length > 0 && !byUrl && (
            <>
              <button
                type="button"
                disabled={picked.length !== 1}
                onClick={() => setConfirm('rename')}
                title={t('Rename')}
                aria-label={t('Rename')}
                className={modalIconButton}
              >
                <TextCursorInput size={16} />
              </button>
              <button type="button" onClick={() => setConfirm('delete')} title={t('Delete')} aria-label={t('Delete')} className={modalDangerIconButton}>
                <Trash2 size={16} />
              </button>
            </>
          )}
          {!editor && (
            <button type="button" disabled={!picked.length} onClick={() => picked.forEach(openAttachment)} className={modalPrimaryButton}>
              <ExternalLink size={14} /> {t('Open')}
            </button>
          )}
          {editor && (
          <>
            <button type="button" onClick={cancel} className={modalButton}>
              {t('Cancel')}
            </button>
            <button
              type="button"
              disabled={byUrl ? !url.trim() : !picked.length}
              onClick={() => (byUrl ? insertUrl() : insert(picked))}
              className={modalPrimaryButton}
            >
              Insert{!byUrl && picked.length > 1 ? ` ${picked.length}` : ''}
            </button>
          </>
          )}
        </>
      }
    >
          {byUrl && <UrlPreview url={url.trim()} />}
          {!byUrl && load.state === 'loading' && <p className="text-sm text-neutral-500">{t('Loading attachments…')}</p>}
          {!byUrl && load.state === 'error' && (
            <p className="text-sm text-red-600 dark:text-red-400">Couldn't load attachments: {load.message}</p>
          )}
          {!byUrl && load.state === 'ready' && load.items.length === 0 && (
            <p className="text-sm text-neutral-500">
              {t('No uploads yet. Paste or drop an image into a note, or use the paperclip, to add one.')}
            </p>
          )}
          {!byUrl && load.state === 'ready' && load.items.length > 0 && shown.length === 0 && (
            <p className="text-sm text-neutral-500">Nothing matches “{query}”.</p>
          )}
          {!byUrl && shown.length > 0 &&
            (view === 'table' ? (
              <AttachmentTable
                rows={folders ? treeRows(buildTree(shown), collapsed, forceOpen) : shown.map((item) => ({ kind: 'file', item, depth: 0 }))}
                showFolder={!folders}
                picked={picked}
                onToggle={open}
                onInsert={insertOne}
                onToggleFolder={toggleFolder}
              />
            ) : folders ? (
              <FolderTreeView node={buildTree(shown)} renderItems={renderItems} collapsed={collapsed} onToggle={toggleFolder} forceOpen={forceOpen} />
            ) : (
              renderItems(shown, true)
            ))}
    </Modal>
    {confirm === 'rename' && pickedItems.length === 1 && (
      <RenameDialog item={pickedItems[0]} onCancel={() => setConfirm(null)} onDone={afterChange} />
    )}
    {confirm === 'delete' && pickedItems.length > 0 && (
      <DeleteDialog items={pickedItems} onCancel={() => setConfirm(null)} onDone={afterChange} />
    )}
    </>
  )
}

/** Links in notes keep pointing at the old path: say so before the change. */
function BrokenLinksWarning() {
  const t = useT()
  return (
    <p className="flex gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
      <TriangleAlert size={16} className="mt-0.5 shrink-0" />
      <span>{t('Notes that link to these files aren’t updated, so their links and images may break.')}</span>
    </p>
  )
}

function RenameDialog({ item, onCancel, onDone }: { item: Attachment; onCancel: () => void; onDone: () => void }) {
  const t = useT()
  const [name, setName] = useState(item.name)
  const [busy, setBusy] = useState(false)
  const trimmed = name.trim()
  const valid = !!trimmed && trimmed !== item.name && !/[/\\]/.test(trimmed)
  const submit = () => {
    if (!valid || busy) return
    setBusy(true)
    void renameAttachment(item.href, trimmed).then((ok) => (ok ? onDone() : setBusy(false)))
  }
  return (
    <Modal
      title={t('Rename attachment')}
      onClose={onCancel}
      onSubmit={submit}
      footer={
        <>
          <button type="button" onClick={onCancel} className={modalButton}>{t('Cancel')}</button>
          <button type="submit" disabled={!valid || busy} className={modalPrimaryButton}>{t('Rename')}</button>
        </>
      }
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        // The name without its extension, ready to type over.
        onFocus={(e) => {
          const dot = item.name.lastIndexOf('.')
          e.currentTarget.setSelectionRange(0, dot > 0 ? dot : item.name.length)
        }}
        aria-label={t('New name')}
        className="w-full rounded-md border border-neutral-300 bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
      />
      <BrokenLinksWarning />
    </Modal>
  )
}

function DeleteDialog({ items, onCancel, onDone }: { items: Attachment[]; onCancel: () => void; onDone: () => void }) {
  const t = useT()
  const source = useApp((s) => s.source)
  const [busy, setBusy] = useState(false)
  const listed = items.slice(0, 5)
  return (
    <Modal
      role="alertdialog"
      title={items.length === 1 ? t('Delete “{name}”?', { name: items[0].name }) : t('Delete {n} attachments?', { n: items.length })}
      onClose={onCancel}
      footer={
        <>
          <button type="button" autoFocus onClick={onCancel} className={modalButton}>{t('Cancel')}</button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void deleteAttachments(items.map((a) => a.href)).then(onDone)
            }}
            className={modalDangerButton}
          >
            {t('Delete')}
          </button>
        </>
      }
    >
      {items.length > 1 && (
        <ul className="text-sm">
          {listed.map((a) => (
            <li key={a.href} className="truncate">{a.folder ? `${a.folder}/` : ''}{a.name}</li>
          ))}
          {items.length > listed.length && <li className="text-neutral-500">{t('and {n} more', { n: items.length - listed.length })}</li>}
        </ul>
      )}
      <BrokenLinksWarning />
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        {isCloud(source) ? t('They go to {trash}, where you can restore them.', { trash: t(providers[source].ownTrash) }) : t('This can’t be undone.')}
      </p>
    </Modal>
  )
}

function Tile(props: { item: Attachment; showFolder: boolean; picked: boolean; onToggle: (add: boolean) => void; onInsert: () => void }) {
  const { item, showFolder, picked, onToggle, onInsert } = props
  const detail = [showFolder && item.folder, item.size !== undefined && formatSize(item.size)].filter(Boolean).join(' · ')
  return (
    <li>
      <button
        type="button"
        aria-pressed={picked}
        title={`${item.folder ? `${item.folder}/` : ''}${item.name}`}
        onClick={(e) => onToggle(e.metaKey || e.ctrlKey)}
        onDoubleClick={onInsert}
        className={`relative flex w-full cursor-pointer flex-col overflow-hidden rounded-lg border text-left ${picked ? 'border-teal-500 ring-2 ring-teal-500/40' : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-700 dark:hover:border-neutral-500'}`}
      >
        <span className="flex aspect-[4/3] items-center justify-center bg-neutral-100 dark:bg-neutral-800">
          {item.isImage ? <Thumb href={item.href} /> : <FileIcon size={22} className="text-neutral-400" />}
        </span>
        <span className="px-1.5 py-1">
          <span className="block truncate text-xs font-medium">{item.name}</span>
          <span className="block truncate text-[11px] text-neutral-500">
            {detail || ' '}
          </span>
        </span>
        {picked && (
          <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-teal-600 text-white">
            <Check size={11} />
          </span>
        )}
      </button>
    </li>
  )
}

type TreeNode = { name: string; path: string; folders: TreeNode[]; items: Attachment[] }

/** Attachments arranged in their folders (newest folder first, like "2026/12" before "2026/11"). */
function buildTree(items: Attachment[]): TreeNode {
  const root: TreeNode = { name: '', path: '', folders: [], items: [] }
  for (const item of items) {
    let node = root
    for (const part of item.folder ? item.folder.split('/') : []) {
      const path = node.path ? `${node.path}/${part}` : part
      let child = node.folders.find((f) => f.name === part)
      if (!child) node.folders.push((child = { name: part, path, folders: [], items: [] }))
      node = child
    }
    node.items.push(item)
  }
  const sort = (node: TreeNode) => {
    node.folders.sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))
    node.folders.forEach(sort)
  }
  sort(root)
  return root
}

const countItems = (node: TreeNode): number => node.items.length + node.folders.reduce((n, f) => n + countItems(f), 0)

function FolderTreeView(props: {
  node: TreeNode
  renderItems: (items: Attachment[], showFolder: boolean) => React.ReactNode
  collapsed: string[]
  onToggle: (path: string) => void
  forceOpen: boolean
}) {
  const { node, renderItems, collapsed, onToggle, forceOpen } = props
  return (
    <div className="flex flex-col gap-1">
      {node.folders.map((f) => {
        const open = forceOpen || !collapsed.includes(f.path)
        return (
          <section key={f.path}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onToggle(f.path)}
              className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-left text-sm font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <ChevronRight size={14} className={`shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-90' : ''}`} />
              <Folder size={15} className="shrink-0 text-neutral-500" />
              <span className="min-w-0 truncate">{f.name}</span>
              <span className="text-xs font-normal text-neutral-500">{countItems(f)}</span>
            </button>
            {open && (
              <div className="mt-1 pl-5">
                <FolderTreeView {...props} node={f} />
              </div>
            )}
          </section>
        )
      })}
      {node.items.length > 0 && <div className={node.folders.length ? 'mt-1' : ''}>{renderItems(node.items, false)}</div>}
    </div>
  )
}

const fileType = (name: string) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : '—'
}

type Row = { kind: 'folder'; node: TreeNode; open: boolean; depth: number } | { kind: 'file'; item: Attachment; depth: number }

/** The folder tree as table rows: each folder, then (when open) its subfolders and files, indented. */
function treeRows(node: TreeNode, collapsed: string[], forceOpen: boolean, depth = 0): Row[] {
  const rows: Row[] = []
  for (const f of node.folders) {
    const open = forceOpen || !collapsed.includes(f.path)
    rows.push({ kind: 'folder', node: f, open, depth })
    if (open) rows.push(...treeRows(f, collapsed, forceOpen, depth + 1))
  }
  for (const item of node.items) rows.push({ kind: 'file', item, depth })
  return rows
}

/** Attachments as rows (name, type, size, modified, folder), folders among them in the folder view.
 * It fills the dialog's height and scrolls both ways, its header staying on top. */
function AttachmentTable(props: {
  rows: Row[]
  showFolder: boolean
  picked: string[]
  onToggle: (item: Attachment, add: boolean) => void
  onInsert: (item: Attachment) => void
  onToggleFolder: (path: string) => void
}) {
  const { rows, showFolder, picked, onToggle, onInsert, onToggleFolder } = props
  const t = useT()
  const th = 'sticky top-0 z-10 border-b border-neutral-200 bg-white px-1.5 py-1 font-medium dark:border-neutral-800 dark:bg-neutral-900'
  const td = 'px-1.5 py-1'
  const indent = (depth: number) => ({ paddingLeft: `calc(${depth * 1.25}rem + 0.375rem)` })
  const keys = (act: () => void) => (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    act()
  }
  const cols = showFolder ? 6 : 5
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-160 border-collapse text-sm whitespace-nowrap" aria-label={t('Attachments')}>
        <thead className="text-left text-xs text-neutral-500">
          <tr>
            <th className={`${th} w-6`}>
              <span className="sr-only">{t('Selected')}</span>
            </th>
            <th className={`${th} w-full`}>{t('Name')}</th>
            <th className={th}>{t('Type')}</th>
            <th className={`${th} text-right`}>{t('Size')}</th>
            <th className={th}>{t('Modified')}</th>
            {showFolder && <th className={th}>{t('Folder')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            if (row.kind === 'folder') {
              const { node, open, depth } = row
              return (
                <tr
                  key={`folder:${node.path}`}
                  tabIndex={0}
                  aria-expanded={open}
                  onClick={() => onToggleFolder(node.path)}
                  onKeyDown={keys(() => onToggleFolder(node.path))}
                  className="cursor-pointer border-b border-neutral-100 hover:bg-neutral-50 dark:border-neutral-800/60 dark:hover:bg-neutral-800/50"
                >
                  <td className={td} />
                  <td className={`${td} font-medium`} style={indent(depth)} colSpan={cols - 1}>
                    <span className="flex items-center gap-1.5">
                      <ChevronRight size={14} className={`shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-90' : ''}`} />
                      <Folder size={15} className="shrink-0 text-neutral-500" />
                      <span className="truncate">{node.name}</span>
                      <span className="text-xs font-normal text-neutral-500">{countItems(node)}</span>
                    </span>
                  </td>
                </tr>
              )
            }
            const { item, depth } = row
            const on = picked.includes(item.href)
            return (
              <tr
                key={item.href}
                tabIndex={0}
                aria-selected={on}
                title={`${item.folder ? `${item.folder}/` : ''}${item.name}`}
                onClick={(e) => onToggle(item, e.metaKey || e.ctrlKey)}
                onDoubleClick={() => onInsert(item)}
                onKeyDown={keys(() => onToggle(item, false))}
                className={`cursor-pointer border-b border-neutral-100 dark:border-neutral-800/60 ${on ? 'bg-teal-50 dark:bg-teal-950/40' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'}`}
              >
                <td className={td}>
                  <span
                    className={`flex size-4 items-center justify-center rounded-full border ${on ? 'border-teal-600 bg-teal-600 text-white' : 'border-neutral-300 text-transparent dark:border-neutral-600'}`}
                  >
                    <Check size={11} />
                  </span>
                </td>
                {/* Under a folder, lined up past its chevron. */}
                <td className={td} style={depth ? indent(depth) : undefined}>
                  <span className="flex items-center gap-1.5">
                    <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-100 dark:bg-neutral-800">
                      {item.isImage ? <Thumb href={item.href} size={14} /> : <FileIcon size={14} className="text-neutral-400" />}
                    </span>
                    <span className="truncate">{item.name}</span>
                  </span>
                </td>
                <td className={`${td} text-xs text-neutral-500`}>{fileType(item.name)}</td>
                <td className={`${td} text-right text-xs text-neutral-500 tabular-nums`}>{item.size !== undefined ? formatSize(item.size) : '—'}</td>
                <td className={`${td} text-xs text-neutral-500`}>{formatTime(item.modifiedTime)}</td>
                {showFolder && <td className={`${td} text-xs text-neutral-500`}>{item.folder || '—'}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** An image preview, loaded only once its tile scrolls into view. */
function Thumb({ href, size = 22 }: { href: string; size?: number }) {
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
        <FileIcon size={size} className={failed ? 'text-red-400' : 'text-neutral-300 dark:text-neutral-600'} />
      )}
    </span>
  )
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The image a pasted link points to, so it can be checked before it goes in the note. */
function UrlPreview({ url }: { url: string }) {
  const t = useT()
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')
  // A new address starts over.
  useEffect(() => setState('loading'), [url])
  if (!/^https?:\/\//i.test(url)) return <p className="text-sm text-neutral-500">{t('The image will show here.')}</p>
  return (
    <div className="relative flex min-h-40 items-center justify-center rounded-md border border-dashed border-neutral-300 bg-neutral-50 p-3 dark:border-neutral-700 dark:bg-neutral-950">
      {state === 'loading' && <p className="absolute text-sm text-neutral-500">{t('Loading…')}</p>}
      {state === 'error' ? (
        <p className="text-sm text-red-600 dark:text-red-400">{t("Couldn't load an image from this link.")}</p>
      ) : (
        <img
          key={url}
          src={url}
          alt=""
          onLoad={() => setState('ok')}
          onError={() => setState('error')}
          className={`max-h-80 max-w-full object-contain ${state === 'ok' ? '' : 'invisible'}`}
        />
      )}
    </div>
  )
}

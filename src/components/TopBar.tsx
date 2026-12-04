import {
  Cloud,
  CloudAlert,
  CloudCheck,
  CloudOff,
  CloudUpload,
  FolderPlus,
  FolderSync,
  HardDrive,
  LogOut,
  Menu,
  LayoutList,
  Monitor,
  PanelTop,
  Moon,
  NotebookPen,
  PenLine,
  Settings,
  Sun,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Account } from '../account'
import { cloudSources, isCloud, isDemoMode, providers } from '../cloud'
import { ServiceIcon } from './ServiceIcons'
import { supportsLocalFolders } from '../localFolder'
import { TRASH_DAYS_CHOICES, useSettings, type EditorStyle, type TrashDays } from '../settings'
import { useApp } from '../state'
import { SearchBox } from './SearchBox'
import { useTheme, type Theme } from '../theme'

const saveKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘S' : 'Ctrl+S'

/** Close a popup menu on an outside click or Esc. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const onEvent = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) {
        close()
      }
    }
    document.addEventListener('mousedown', onEvent)
    document.addEventListener('keydown', onEvent)
    return () => {
      document.removeEventListener('mousedown', onEvent)
      document.removeEventListener('keydown', onEvent)
    }
  }, [ref, open, close])
}

const popup =
  'absolute right-0 z-20 mt-2 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-800 dark:bg-neutral-900'

type Sync = 'saved' | 'unsaved' | 'saving' | 'offline' | 'error'

const syncLook: Record<Sync, { icon: LucideIcon; label: string; title: string; className: string }> = {
  saved: { icon: CloudCheck, label: 'Saved', title: 'All changes saved', className: 'text-neutral-500' },
  unsaved: { icon: Cloud, label: 'Unsaved changes', title: 'Your latest edits aren’t saved yet', className: 'text-amber-600 dark:text-amber-400' },
  saving: { icon: CloudUpload, label: 'Saving…', title: 'Saving your changes', className: 'text-teal-700 dark:text-teal-400 animate-pulse' },
  offline: { icon: CloudOff, label: 'Saved on this device', title: 'You’re offline. Your changes are kept on this device and upload when you’re back online', className: 'text-amber-600 dark:text-amber-400' },
  error: { icon: CloudAlert, label: 'Not saved', title: 'Your latest changes couldn’t be saved', className: 'text-red-600 dark:text-red-400' },
}

function SyncStatus() {
  const sync = useApp((s): Sync => {
    if (s.saveStatus === 'error' || s.conflict) return 'error'
    if (s.pendingWrites > 0 || s.saveStatus === 'saving') return 'saving'
    if (s.saveStatus === 'unsaved') return 'unsaved'
    if (s.saveStatus === 'offline' || s.offlineWrites > 0) return 'offline'
    return 'saved'
  })
  const autoSave = useSettings((s) => s.autoSave)
  const { icon: Icon, label, className } = syncLook[sync]
  const source = useApp((s) => s.source)
  const where = isCloud(source) ? `to ${providers[source].label}` : source === 'local' ? 'to this computer' : 'in this demo'
  let title = syncLook[sync].title
  if (sync === 'saved') title = `${title} ${where}`
  else if (sync === 'unsaved') title = autoSave ? `${title}. They’ll save in a moment.` : `${title}. Press ${saveKey} or click Save.`

  // Warn before closing the tab while anything isn't in storage yet.
  useEffect(() => {
    if (sync === 'saved') return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [sync])

  return (
    <span
      className={`flex items-center gap-1 text-xs ${className}`}
      title={title}
      role="status"
      aria-live="polite"
    >
      <Icon size={15} />
      <span className="hidden sm:inline">{label}</span>
    </span>
  )
}

const themes: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

const editorStyles: { value: EditorStyle; label: string; icon: LucideIcon; desc: string }[] = [
  { value: 'toolbar', label: 'Toolbar', icon: PanelTop, desc: 'Formatting buttons above the note.' },
  { value: 'blocks', label: 'Blocks', icon: LayoutList, desc: 'A Notion-like editor.' },
]

function SettingsMenu() {
  const editorStyle = useSettings((s) => s.editorStyle)
  const setEditorStyle = useSettings((s) => s.setEditorStyle)
  const theme = useTheme((s) => s.theme)
  const setTheme = useTheme((s) => s.setTheme)
  const autoSave = useSettings((s) => s.autoSave)
  const setAutoSave = useSettings((s) => s.setAutoSave)
  const attachmentsByMonth = useSettings((s) => s.attachmentsByMonth)
  const setAttachmentsByMonth = useSettings((s) => s.setAttachmentsByMonth)
  const fullWidth = useSettings((s) => s.fullWidth)
  const setFullWidth = useSettings((s) => s.setFullWidth)
  const trashDays = useSettings((s) => s.trashDays)
  const source = useApp((s) => s.source)
  const setTrashDays = useSettings((s) => s.setTrashDays)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        aria-label="Settings"
        aria-expanded={open}
        title="Settings"
      >
        <Settings size={17} />
      </button>
      {open && (
        <div className={`${popup} w-64 p-3`}>
          <span
            aria-hidden
            className="absolute -top-1.5 right-2 size-3 rotate-45 border-t border-l border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
          />
          <p id="theme-label" className="mb-2 text-sm font-medium">
            Color theme
          </p>
          <div
            role="radiogroup"
            aria-labelledby="theme-label"
            className="grid grid-cols-3 gap-1 rounded-md bg-neutral-100 p-1 dark:bg-neutral-800"
          >
            {themes.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => setTheme(value)}
                className={`flex items-center justify-center gap-1.5 rounded px-2 py-1 text-[11px] ${theme === value ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
          <p id="editor-style-label" className="mt-3 mb-2 border-t border-neutral-200 pt-3 text-sm font-medium dark:border-neutral-800">
            Editor style
          </p>
          <div
            role="radiogroup"
            aria-labelledby="editor-style-label"
            aria-describedby="editor-style-desc"
            className="grid grid-cols-2 gap-1 rounded-md bg-neutral-100 p-1 dark:bg-neutral-800"
          >
            {editorStyles.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={editorStyle === value}
                onClick={() => setEditorStyle(value)}
                className={`flex items-center justify-center gap-1.5 rounded px-2 py-1 text-[11px] ${editorStyle === value ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
          <p id="editor-style-desc" className="mt-1.5 text-xs text-neutral-500">
            {editorStyles.find((s) => s.value === editorStyle)?.desc}
          </p>
          <SettingSwitch
            id="full-width"
            label="Full-width notes"
            desc={fullWidth ? 'Notes use all the room beside the sidebar.' : 'Notes stay in a column sized for easy reading.'}
            on={fullWidth}
            onChange={setFullWidth}
          />
          <SettingSwitch
            id="autosave"
            label="Auto save"
            desc={autoSave ? 'Saves while you type.' : `Saves when you press ${saveKey}, click Save, or leave the note.`}
            on={autoSave}
            onChange={setAutoSave}
          />
          <SettingSwitch
            id="attachments-by-month"
            label="Tidy uploads by month"
            desc={
              attachmentsByMonth
                ? `New images and files go in attachments/${thisMonth()}/.`
                : 'New images and files go straight in attachments/.'
            }
            on={attachmentsByMonth}
            onChange={setAttachmentsByMonth}
          />
          {/* The label and its menu on one line, the description below at full width. */}
          <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="trash-days" className="text-sm font-medium">Keep deleted notes</label>
              <select
                id="trash-days"
                value={trashDays}
                onChange={(e) => setTrashDays(Number(e.target.value) as TrashDays)}
                aria-describedby="trash-days-desc"
                className="shrink-0 rounded-md border border-neutral-300 bg-transparent px-1.5 py-0.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700 dark:bg-neutral-900"
              >
                {TRASH_DAYS_CHOICES.map((d) => (
                  <option key={d} value={d}>
                    {d ? `${d} days` : 'Always'}
                  </option>
                ))}
              </select>
            </div>
            <p id="trash-days-desc" className="mt-0.5 text-xs text-neutral-500">
              {!trashDays
                ? "In the workspace's .trash folder, never removed automatically."
                : source === 'local'
                  ? "In the workspace's .trash folder, then deleted for good. Checked when the workspace opens."
                  : `In the workspace's .trash folder, then to ${isCloud(source) ? providers[source].ownTrash : 'the trash'}. Checked when the workspace opens.`}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

const thisMonth = () => {
  const now = new Date()
  return `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`
}

function SettingSwitch(props: { id: string; label: string; desc: string; on: boolean; onChange: (on: boolean) => void }) {
  const { id, label, desc, on, onChange } = props
  return (
    // The label and its switch on one line, the description below at full width.
    <div className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-label`} className="text-sm font-medium">{label}</p>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-desc`}
          onClick={() => onChange(!on)}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? 'bg-teal-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`}
          />
        </button>
      </div>
      <p id={`${id}-desc`} className="mt-0.5 text-xs text-neutral-500">{desc}</p>
    </div>
  )
}

export function Avatar({ account, size = 28 }: { account: Account | null; size?: number }) {
  const [broken, setBroken] = useState(false)
  const initial = (account?.name || account?.email || 'G').trim().charAt(0).toUpperCase()
  if (account?.photoUrl && !broken) {
    return (
      <img
        src={account.photoUrl}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        style={{ width: size, height: size }}
        className="rounded-full"
      />
    )
  }
  return (
    <span
      style={{ width: size, height: size }}
      className="flex items-center justify-center rounded-full bg-teal-100 text-xs font-medium text-teal-700 dark:bg-teal-950 dark:text-teal-300"
    >
      {initial}
    </span>
  )
}

function AccountMenu() {
  const source = useApp((s) => s.source)
  const folder = useApp((s) => s.folder)
  const openLocalFolder = useApp((s) => s.openLocalFolder)
  const closeLocalFolder = useApp((s) => s.closeLocalFolder)
  const account = useApp((s) => s.account)
  const chooseFolder = useApp((s) => s.chooseFolder)
  const switchAccount = useApp((s) => s.switchAccount)
  const switchCloud = useApp((s) => s.switchCloud)
  const renameWorkspace = useApp((s) => s.renameWorkspace)
  const newWorkspace = useApp((s) => s.newWorkspace)
  const signOut = useApp((s) => s.signOut)
  const [open, setOpen] = useState(false)
  /** An inline form in the menu: the open workspace's new name. */
  const [form, setForm] = useState<'rename' | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  const item = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800'
  const run = (action: () => Promise<void>) => () => {
    setOpen(false)
    void action()
  }
  const cloud = isCloud(source)

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          setOpen(!open)
          setForm(null)
        }}
        className="flex rounded-full"
        aria-label={cloud ? 'Account menu' : 'Workspace menu'}
        aria-expanded={open}
        title={cloud ? account?.email : folder?.name}
      >
        {cloud ? (
          <Avatar account={account} />
        ) : (
          <span className="flex size-7 items-center justify-center rounded-full bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
            <HardDrive size={15} />
          </span>
        )}
      </button>
      {open && !cloud && (
        <div className={`${popup} w-64`}>
          {source === 'local' && (
            <div className="border-b border-neutral-200 px-2 pt-1.5 pb-2.5 dark:border-neutral-800">
              <p className="truncate font-medium">{folder?.name}</p>
              <p className="text-xs text-neutral-500">Folder on this computer</p>
            </div>
          )}
          <div className="pt-1">
            {supportsLocalFolders && (
              <button type="button" className={item} onClick={run(openLocalFolder)}>
                <FolderSync size={15} /> {source === 'local' ? 'Open another folder' : 'Open a folder on this computer'}
              </button>
            )}
            {source === 'local' &&
              (isDemoMode ? (
                <button type="button" className={item} onClick={run(closeLocalFolder)}>
                  <LogOut size={15} /> Back to the demo
                </button>
              ) : (
                cloudSources.map((c) => (
                  <button key={c} type="button" className={item} onClick={run(() => switchCloud(c))}>
                    <ServiceIcon source={c} size={15} /> Use {providers[c].label}
                  </button>
                ))
              ))}
          </div>
        </div>
      )}
      {open && cloud && (
        <div className={`${popup} w-64`}>
          {account && (
            <div className="flex items-center gap-2.5 px-2 pt-1.5 pb-1.5">
              <Avatar account={account} size={32} />
              <div className="min-w-0">
                <p className="truncate font-medium">{account.name}</p>
                <p className="flex items-center gap-1 truncate text-xs text-neutral-500">
                  <ServiceIcon source={source} size={11} /> {account.email}
                </p>
              </div>
            </div>
          )}
          <div className="border-b border-neutral-200 py-1 dark:border-neutral-800">
            <button type="button" className={item} onClick={run(switchAccount)}>
              <UserRoundCog size={15} /> Switch account
            </button>
            <button type="button" className={item} onClick={run(signOut)}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
          <div className="pt-1">
            {form === 'rename' && folder ? (
              <div className="px-2 py-1">
                <RenameWorkspaceForm
                  current={folder.name}
                  onDone={(name) => {
                    setOpen(false)
                    if (name) void renameWorkspace(name)
                  }}
                />
              </div>
            ) : (
              folder && (
                <button type="button" className={item} onClick={() => setForm('rename')}>
                  <PenLine size={15} /> Rename workspace
                </button>
              )
            )}
            <button type="button" className={item} onClick={run(chooseFolder)}>
              <FolderSync size={15} /> Change workspace
            </button>
            <button type="button" className={item} onClick={run(newWorkspace)}>
              <FolderPlus size={15} /> New workspace
            </button>
            {supportsLocalFolders && (
              <button type="button" className={item} onClick={run(openLocalFolder)}>
                <HardDrive size={15} /> Open a folder on this computer
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** The open workspace's name, to edit; Escape or an unchanged name leaves it. */
function RenameWorkspaceForm({ current, onDone }: { current: string; onDone: (name: string | null) => void }) {
  const [name, setName] = useState(current)
  const trimmed = name.trim()
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onDone(trimmed && trimmed !== current ? trimmed : null)
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onDone(null)}
        onFocus={(e) => e.target.select()}
        autoFocus
        aria-label="Workspace name"
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
      />
      <button
        type="submit"
        disabled={!trimmed}
        className="shrink-0 rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        Rename
      </button>
    </form>
  )
}

export function TopBar() {
  const source = useApp((s) => s.source)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)

  return (
    <header className="flex items-center gap-3 border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
      <button
        type="button"
        className="rounded-md p-1 hover:bg-neutral-100 md:hidden dark:hover:bg-neutral-800"
        onClick={() => setSidebarOpen(!sidebarOpen)}
        aria-label="Toggle sidebar"
      >
        <Menu size={18} />
      </button>
      {/* The brand, in the accent color (teal), like the tab icon. */}
      <div className="flex items-center gap-2 font-semibold text-teal-700 dark:text-teal-400">
        <NotebookPen size={18} />
        <span>noteit</span>
      </div>
      <SearchBox />
      <div className="ml-auto flex items-center gap-2">
        {source === 'demo' && (
          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            Demo mode
          </span>
        )}
        <SyncStatus />
        {(source !== 'demo' || supportsLocalFolders) && <AccountMenu />}
        <SettingsMenu />
      </div>
    </header>
  )
}

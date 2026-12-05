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
  PanelLeft,
  LayoutList,
  Monitor,
  PanelBottom,
  PanelTop,
  PanelTopDashed,
  Moon,
  NotebookPen,
  PenLine,
  Settings,
  Sun,
  UserRoundCog,
  X,
  type LucideIcon,
} from 'lucide-react'
import { atBarEnd, atBarStart, barPadding, iconButton } from './barStyles'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Account } from '../account'
import { cloudSources, isCloud, isDemoMode, providers } from '../cloud'
import { ServiceIcon } from './ServiceIcons'
import { supportsLocalFolders } from '../localFolder'
import { TOC_DEPTH_CHOICES, TRASH_DAYS_CHOICES, useSettings, type EditorStyle, type NavPosition, type TocDepth, type TrashDays } from '../settings'
import { NavAtBottom, menuSide, useNavAtBottom } from './navPlacement'
import { useApp } from '../state'
import { SearchBox } from './SearchBox'
import { useTheme, type Theme } from '../theme'
import { languages, useLang, useT, type LangChoice } from '../i18n'
import { APP_RELEASE, APP_VERSION, BUILD_TIME, checkForUpdate, type UpdateCheck } from '../version'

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

/**
 * On screens narrower than the Settings menu (23rem, plus a margin), a navbar
 * menu is a dialog with an even 0.75rem margin from the screen's edges, over a
 * dimmed page.
 */
const dialogOnSmall =
  'max-[24rem]:fixed max-[24rem]:inset-x-3 max-[24rem]:top-3 max-[24rem]:bottom-auto max-[24rem]:z-50 max-[24rem]:m-0 max-[24rem]:w-auto max-[24rem]:max-w-none'

/** The dimmed page behind a menu shown as a dialog; a tap on it closes the menu. */
function SmallScreenBackdrop({ onClose }: { onClose: () => void }) {
  return <div className="fixed inset-0 z-40 bg-black/30 min-[24rem]:hidden" onClick={onClose} />
}

/** A menu's title and close button, shown only while it is a dialog (see dialogOnSmall). */
function SmallScreenHeader({ title, onClose, className = '' }: { title: string; onClose: () => void; className?: string }) {
  const t = useT()
  return (
    <div className={`flex items-center justify-between border-b border-neutral-200 px-3 py-2 min-[24rem]:hidden dark:border-neutral-800 ${className}`}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('Close')}
        className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <X size={17} />
      </button>
    </div>
  )
}

const popup =
  'absolute right-0 z-20 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-800 dark:bg-neutral-900'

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
  const t = useT()
  const { icon: Icon, label, className } = syncLook[sync]
  const source = useApp((s) => s.source)
  let title = t(syncLook[sync].title)
  if (sync === 'saved')
    title = isCloud(source)
      ? t('All changes saved to {service}', { service: providers[source].label })
      : source === 'local'
        ? t('All changes saved to this computer')
        : t('All changes saved in this demo')
  else if (sync === 'unsaved')
    title = autoSave
      ? t('Your latest edits aren’t saved yet. They’ll save in a moment.')
      : t('Your latest edits aren’t saved yet. Press {key} or click Save.', { key: saveKey })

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
      <span className="hidden sm:inline">{t(label)}</span>
    </span>
  )
}

const themes: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

const navPositions: { value: NavPosition; label: string; icon: LucideIcon; desc: string }[] = [
  { value: 'top', label: 'Top', icon: PanelTopDashed, desc: 'At the top, scrolling away with the note.' },
  { value: 'fixedTop', label: 'Fixed top', icon: PanelTop, desc: 'Always at the top.' },
  { value: 'bottom', label: 'Bottom', icon: PanelBottom, desc: 'Always at the bottom.' },
]

const editorStyles: { value: EditorStyle; label: string; icon: LucideIcon; desc: string }[] = [
  { value: 'toolbar', label: 'Toolbar', icon: PanelTop, desc: 'Formatting buttons above the note.' },
  { value: 'blocks', label: 'Blocks', icon: LayoutList, desc: 'A Notion-like editor.' },
]

/** The small triangle on a menu's top edge, pointing up at the button (aligned for a ~28px button at the right). */
/**
 * Points at the menu's button from the menu's right edge. `right` centres it under
 * the button: right-2 for the 28px avatar; right-[9px] for the 32px settings
 * button (its middle, 16px in, less the menu's 1px border and half the 12px pointer).
 */
function MenuPointer({ right = 'right-2' }: { right?: string }) {
  const atBottom = useNavAtBottom()
  return (
    <span
      aria-hidden
      className={`absolute ${right} size-3 rotate-45 border-neutral-200 max-[24rem]:hidden bg-white dark:border-neutral-800 dark:bg-neutral-900 ${atBottom ? '-bottom-1.5 border-r border-b' : '-top-1.5 border-t border-l'}`}
    />
  )
}

function SettingsMenu() {
  const atBottom = useNavAtBottom()
  const navPosition = useSettings((s) => s.navPosition)
  const setNavPosition = useSettings((s) => s.setNavPosition)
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
  const tocDepth = useSettings((s) => s.tocDepth)
  const setTocDepth = useSettings((s) => s.setTocDepth)
  const source = useApp((s) => s.source)
  const setTrashDays = useSettings((s) => s.setTrashDays)
  const langChoice = useLang((s) => s.choice)
  const setLangChoice = useLang((s) => s.setChoice)
  const t = useT()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  return (
    // Pulled right like the sidebar toggle is pulled left, so the gear sits as far
    // from the bar's right edge as the menu icon from its left.
    <div className={`relative ${atBarEnd}`} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        // A 32px target, like the sidebar toggle and the note bar's buttons.
        className={`${iconButton} text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800`}
        aria-label={t('Settings')}
        aria-expanded={open}
        title={t('Settings')}
      >
        <Settings size={17} />
      </button>
      {open && (
        <>
        {/* Screens narrower than this menu: a dialog over a dimmed page instead of a dropdown. */}
        <SmallScreenBackdrop onClose={() => setOpen(false)} />
        <div
          role="dialog"
          aria-label={t('Settings')}
          className={`${popup} ${menuSide(atBottom, 'icon')} w-[23rem] max-w-[calc(100vw-1rem)] p-0! ${dialogOnSmall}`}
        >
          <MenuPointer right="right-[9px]" />
          {/* Scrolls when the window is too short for it; the pointer stays outside. */}
          <div className="max-h-[calc(100dvh-4.5rem)] overflow-y-auto rounded-lg p-3 max-[24rem]:max-h-[calc(100dvh-1.5rem)]">
          <SmallScreenHeader title={t('Settings')} onClose={() => setOpen(false)} className="-mx-3 -mt-3 mb-3" />
          <p className="mb-2 text-xs font-semibold text-neutral-500">{t('Interface')}</p>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="ui-lang" className="text-sm font-medium">{t('Language')}</label>
            <select
              id="ui-lang"
              value={langChoice}
              onChange={(e) => setLangChoice(e.target.value as LangChoice)}
              className="shrink-0 rounded-md border border-neutral-300 bg-transparent px-1.5 py-0.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700 dark:bg-neutral-900"
            >
              <option value="system">{t('System')}</option>
              {languages.map((l) => (
                <option key={l.value} value={l.value}>{l.label}</option>
              ))}
            </select>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p id="theme-label" className="text-sm font-medium">
              {t('Color theme')}
            </p>
            <div
              role="radiogroup"
              aria-labelledby="theme-label"
              className="flex shrink-0 gap-1 rounded-md bg-neutral-100 p-1 dark:bg-neutral-800"
            >
              {themes.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className={`flex items-center justify-center gap-1.5 rounded px-1 py-1 text-[11px] ${theme === value ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
                >
                  <Icon size={16} />
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p id="nav-position-label" className="text-sm font-medium">
              {t('Navigation bar')}
            </p>
            <div
              role="radiogroup"
              aria-labelledby="nav-position-label"
              aria-describedby="nav-position-desc"
              className="flex shrink-0 gap-1 rounded-md bg-neutral-100 p-1 dark:bg-neutral-800"
            >
              {navPositions.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={navPosition === value}
                  onClick={() => setNavPosition(value)}
                  className={`flex items-center justify-center gap-1 rounded px-1 py-1 text-[11px] ${navPosition === value ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
                >
                  <Icon size={16} />
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <p id="nav-position-desc" className="mt-1.5 text-xs text-neutral-500">
            {t(navPositions.find((p) => p.value === navPosition)?.desc ?? '')}
          </p>
          <div className="-mx-3 my-3 border-t border-neutral-200 dark:border-neutral-800" />
          <p className="mb-2 text-xs font-semibold text-neutral-500">{t('Notes')}</p>
          <div className="flex items-center justify-between gap-3">
            <p id="editor-style-label" className="text-sm font-medium">
              {t('Editor style')}
            </p>
            <div
              role="radiogroup"
              aria-labelledby="editor-style-label"
              aria-describedby="editor-style-desc"
              className="flex shrink-0 gap-1 rounded-md bg-neutral-100 p-1 dark:bg-neutral-800"
            >
              {editorStyles.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={editorStyle === value}
                  onClick={() => setEditorStyle(value)}
                  className={`flex items-center justify-center gap-1.5 rounded px-1 py-1 text-[11px] ${editorStyle === value ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
                >
                  <Icon size={16} />
                  {t(label)}
                </button>
              ))}
            </div>
          </div>
          <p id="editor-style-desc" className="mt-1.5 text-xs text-neutral-500">
            {t(editorStyles.find((s) => s.value === editorStyle)?.desc ?? '')}
          </p>
          <SettingSwitch
            id="full-width"
            label={t('Full-width notes')}
            desc={fullWidth ? t('Notes use all the room beside the sidebar.') : t('Notes stay in a column sized for easy reading.')}
            on={fullWidth}
            onChange={setFullWidth}
          />
          <div className="mt-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="toc-depth" className="text-sm font-medium">{t('Contents depth')}</label>
              <select
                id="toc-depth"
                value={tocDepth}
                onChange={(e) => setTocDepth(Number(e.target.value) as TocDepth)}
                aria-describedby="toc-depth-desc"
                className="shrink-0 rounded-md border border-neutral-300 bg-transparent px-1.5 py-0.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700 dark:bg-neutral-900"
              >
                {TOC_DEPTH_CHOICES.map((d) => (
                  <option key={d} value={d}>{`H${d}`}</option>
                ))}
              </select>
            </div>
            <p id="toc-depth-desc" className="mt-0.5 text-xs text-neutral-500">
              {tocDepth === 1 ? t('The table of contents lists H1 headings only.') : t('The table of contents lists headings from H1 to H{n}.', { n: tocDepth })}
            </p>
          </div>
          <SettingSwitch
            id="autosave"
            label={t('Auto save')}
            desc={autoSave ? t('Saves while you type.') : t('Saves when you press {key}, click Save, or leave the note.', { key: saveKey })}
            on={autoSave}
            onChange={setAutoSave}
          />
          <SettingSwitch
            id="attachments-by-month"
            label={t('Tidy uploads by month')}
            desc={
              attachmentsByMonth
                ? t('New images and files go in {path}.', { path: `attachments/${thisMonth()}/` })
                : t('New images and files go straight in attachments/.')
            }
            on={attachmentsByMonth}
            onChange={setAttachmentsByMonth}
          />
          {/* The label and its menu on one line, the description below at full width. */}
          <div className="mt-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="trash-days" className="text-sm font-medium">{t('Keep deleted notes')}</label>
              <select
                id="trash-days"
                value={trashDays}
                onChange={(e) => setTrashDays(Number(e.target.value) as TrashDays)}
                aria-describedby="trash-days-desc"
                className="shrink-0 rounded-md border border-neutral-300 bg-transparent px-1.5 py-0.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700 dark:bg-neutral-900"
              >
                {TRASH_DAYS_CHOICES.map((d) => (
                  <option key={d} value={d}>
                    {d ? t('{n} days', { n: d }) : t('Always')}
                  </option>
                ))}
              </select>
            </div>
            <p id="trash-days-desc" className="mt-0.5 text-xs text-neutral-500">
              {!trashDays
                ? t("In the workspace's .trash folder, never removed automatically.")
                : source === 'local'
                  ? t("In the workspace's .trash folder, then deleted for good. Checked when the workspace opens.")
                  : t("In the workspace's .trash folder, then to {trash}. Checked when the workspace opens.", {
                      trash: isCloud(source) ? t(providers[source].ownTrash) : t('the trash'),
                    })}
            </p>
          </div>
          <AppVersion />
          </div>
        </div>
        </>
      )}
    </div>
  )
}

/** Which build is running, and a way to fetch the newest one. */
function AppVersion() {
  const t = useT()
  const [check, setCheck] = useState<UpdateCheck | 'checking' | null>(null)
  const built = BUILD_TIME ? new Date(BUILD_TIME).toLocaleDateString() : ''
  return (
    <div className="-mx-3 mt-3 -mb-3 rounded-b-[7px] border-t border-neutral-200 bg-neutral-50 px-3 pt-3 pb-3 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{t('Version')}</span>
        <span className="text-xs text-neutral-500" title={built ? `${APP_VERSION} · ${built}` : APP_VERSION}>
          {APP_RELEASE}
        </span>
      </div>
      {APP_VERSION !== 'dev' && (
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className="text-xs text-neutral-500" aria-live="polite">
            {check === 'checking'
              ? t('Checking…')
              : check === 'latest'
                ? t('You have the latest version.')
                : check === 'ready'
                  ? t('A new version is ready.')
                  : check === 'offline'
                    ? t("Couldn't check for updates.")
                    : ''}
          </p>
          {check === 'ready' ? (
            <button
              type="button"
              onClick={() => location.reload()}
              className="shrink-0 rounded-md bg-teal-600 px-2 py-0.5 text-sm text-white hover:bg-teal-700"
            >
              {t('Reload')}
            </button>
          ) : (
            <button
              type="button"
              disabled={check === 'checking'}
              onClick={async () => {
                setCheck('checking')
                setCheck(await checkForUpdate())
              }}
              className="shrink-0 rounded-md border border-neutral-300 px-2 py-0.5 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              {t('Check for updates')}
            </button>
          )}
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
    <div className="mt-3">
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
  const atBottom = useNavAtBottom()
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
  const t = useT()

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
        aria-label={cloud ? t('Account menu') : t('Workspace menu')}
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
        <>
        <SmallScreenBackdrop onClose={() => setOpen(false)} />
        <div role="dialog" aria-label={t('Workspace')} className={`${popup} ${menuSide(atBottom, 'avatar')} w-64 ${dialogOnSmall}`}>
          <MenuPointer />
          <SmallScreenHeader title={t('Workspace')} onClose={() => setOpen(false)} className="-mx-1 -mt-1 mb-1" />
          {source === 'local' && (
            <div className="border-b border-neutral-200 px-2 pt-1.5 pb-2.5 dark:border-neutral-800">
              <p className="truncate font-medium">{folder?.name}</p>
              <p className="text-xs text-neutral-500">{t('Folder on this computer')}</p>
            </div>
          )}
          <div className="pt-1">
            {supportsLocalFolders && (
              <button type="button" className={item} onClick={run(openLocalFolder)}>
                <FolderSync size={15} /> {source === 'local' ? t('Open another folder') : t('Open a folder on this computer')}
              </button>
            )}
            {source === 'local' &&
              (isDemoMode ? (
                <button type="button" className={item} onClick={run(closeLocalFolder)}>
                  <LogOut size={15} /> {t('Back to the demo')}
                </button>
              ) : (
                cloudSources.map((c) => (
                  <button key={c} type="button" className={item} onClick={run(() => switchCloud(c))}>
                    <ServiceIcon source={c} size={15} /> {t('Use {service}', { service: providers[c].label })}
                  </button>
                ))
              ))}
          </div>
        </div>
        </>
      )}
      {open && cloud && (
        <>
        <SmallScreenBackdrop onClose={() => setOpen(false)} />
        <div role="dialog" aria-label={t('Account')} className={`${popup} ${menuSide(atBottom, 'avatar')} w-64 ${dialogOnSmall}`}>
          <MenuPointer />
          <SmallScreenHeader title={t('Account')} onClose={() => setOpen(false)} className="-mx-1 -mt-1 mb-1" />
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
              <UserRoundCog size={15} /> {t('Switch account')}
            </button>
            <button type="button" className={item} onClick={run(signOut)}>
              <LogOut size={15} /> {t('Sign out')}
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
                  <PenLine size={15} /> {t('Rename workspace')}
                </button>
              )
            )}
            <button type="button" className={item} onClick={run(chooseFolder)}>
              <FolderSync size={15} /> {t('Change workspace')}
            </button>
            <button type="button" className={item} onClick={run(newWorkspace)}>
              <FolderPlus size={15} /> {t('New workspace')}
            </button>
            {supportsLocalFolders && (
              <button type="button" className={item} onClick={run(openLocalFolder)}>
                <HardDrive size={15} /> {t('Open a folder on this computer')}
              </button>
            )}
          </div>
        </div>
        </>
      )}
    </div>
  )
}

/** The open workspace's name, to edit; Escape or an unchanged name leaves it. */
function RenameWorkspaceForm({ current, onDone }: { current: string; onDone: (name: string | null) => void }) {
  const [name, setName] = useState(current)
  const t = useT()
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
        aria-label={t('Workspace name')}
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
      />
      <button
        type="submit"
        disabled={!trimmed}
        className="shrink-0 rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        {t('Rename')}
      </button>
    </form>
  )
}

/** The site header. `minimal` (the sign-in screen) keeps only the brand and Settings. */
export function TopBar({ minimal = false }: { minimal?: boolean }) {
  const atBottom = useSettings((s) => s.navPosition === 'bottom') && !minimal
  const source = useApp((s) => s.source)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)
  const sidebarHidden = useSettings((s) => s.sidebarHidden)
  const setSidebarHidden = useSettings((s) => s.setSidebarHidden)
  const t = useT()
  // Wide windows (md and up) show the sidebar beside the note, hidden only by
  // choice (kept between visits); narrow ones slide it over the note.
  const toggleSidebar = () => {
    if (window.matchMedia('(min-width: 48rem)').matches) setSidebarHidden(!sidebarHidden)
    else setSidebarOpen(!sidebarOpen)
  }

  return (
    <NavAtBottom.Provider value={atBottom}>
    <header
      className={`relative flex h-(--nav-h) shrink-0 items-center gap-3 border-neutral-200 bg-white ${barPadding} dark:border-neutral-800 dark:bg-neutral-950 ${atBottom ? 'border-t' : 'border-b'}`}
    >
      {!minimal && (
        <button
          type="button"
          // A 32px target like the note bar's buttons; pulled left so the icon stays where it was.
          className={`${atBarStart} ${iconButton} text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800`}
          onClick={toggleSidebar}
          aria-label={t('Toggle sidebar')}
        >
          <PanelLeft size={18} />
        </button>
      )}
      {/* The brand, in the accent color (teal), like the tab icon. Beside the sidebar
          toggle, 8px after it rather than the bar's 12px gap. */}
      <div className={`flex items-center gap-2 font-semibold text-teal-700 dark:text-teal-400 ${minimal ? '' : '-ml-1'}`}>
        <NotebookPen size={18} />
        <span>noteit</span>
      </div>
      {!minimal && <SearchBox />}
      <div className="ml-auto flex items-center gap-2">
        {!minimal && source === 'demo' && (
          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            {t('Demo mode')}
          </span>
        )}
        {!minimal && <SyncStatus />}
        {!minimal && (source !== 'demo' || supportsLocalFolders) && <AccountMenu />}
        <SettingsMenu />
      </div>
    </header>
    </NavAtBottom.Provider>
  )
}

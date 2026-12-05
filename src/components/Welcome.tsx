import { Download, FolderOpen, FolderPlus, HardDrive, Loader2 } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { cloudSources, isCloud, isDemoMode, lastCloud, providers } from '../backends/cloud'
import { ServiceIcon } from './ServiceIcons'
import { supportsLocalFolders } from '../backends/local/localFolder'
import { useApp } from '../state'
import { useT } from '../i18n'
import { Logo } from './Logo'

/** The app's screens before a workspace is open, under the logo. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <Logo size={30} className="text-teal-700 dark:text-teal-400" />
      {children}
    </div>
  )
}

/** Outlined, on the page's own background: the quieter choice beside a primary one. */
const secondaryLook = 'border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'

const primary = 'rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500'

/** A name field and button that create a new notes folder (in My Drive, or Dropbox's app folder) and open it. */
export function NewNotesFolderForm({ onDone, autoFocus, primary: isPrimary }: { onDone?: () => void; autoFocus?: boolean; primary?: boolean }) {
  const createNotesFolder = useApp((s) => s.createNotesFolder)
  const source = useApp((s) => s.source)
  const [name, setName] = useState(isCloud(source) ? providers[source].defaultWorkspace : 'Notes')
  const [busy, setBusy] = useState(false)
  const t = useT()
  const trimmed = name.trim()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!trimmed || busy) return
    setBusy(true)
    try {
      await createNotesFolder(trimmed)
    } finally {
      setBusy(false)
    }
    onDone?.()
  }

  return (
    <form className="flex items-center gap-2" onSubmit={(e) => void submit(e)}>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus={autoFocus}
        onFocus={(e) => e.target.select()}
        aria-label={t('New workspace name')}
        placeholder={t('Folder name')}
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
      />
      <button
        type="submit"
        disabled={!trimmed || busy}
        className={`flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${isPrimary ? 'border-teal-600 bg-teal-600 text-white hover:bg-teal-700 dark:hover:bg-teal-500' : secondaryLook}`}
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <FolderPlus size={15} />} {t('Create')}
      </button>
    </form>
  )
}

const link = 'text-sm text-teal-700 hover:underline dark:text-teal-400'

/** A link that opens a folder on this computer as the workspace; nothing where the browser can't. */
export function LocalFolderLink() {
  const openLocalFolder = useApp((s) => s.openLocalFolder)
  const t = useT()
  if (!supportsLocalFolders) return null
  return (
    <button type="button" className={`${link} flex items-center gap-1.5`} onClick={() => void openLocalFolder()}>
      <HardDrive size={15} /> {t('Open a folder on this computer')}
    </button>
  )
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
}

// Chrome fires this once, early, usually before any screen mounts: keep it for the button.
let deferredPrompt: InstallPromptEvent | null = null
let appInstalled = false
const promptListeners = new Set<() => void>()
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredPrompt = e as InstallPromptEvent
  promptListeners.forEach((fn) => fn())
})
window.addEventListener('appinstalled', () => {
  deferredPrompt = null
  appInstalled = true
  promptListeners.forEach((fn) => fn())
})

// iOS Safari can add a PWA to the Home Screen but has no install prompt to trigger.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isMobile = isIOS || /Android/.test(navigator.userAgent)

/** Offers to install the app as a PWA (works fully offline); disabled with a browser tip where install isn't offered, hidden once installed. */
export function InstallAppButton() {
  const [evt, setEvt] = useState<InstallPromptEvent | null>(deferredPrompt)
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
  )
  const [showSteps, setShowSteps] = useState(false)
  const t = useT()
  useEffect(() => {
    const sync = () => {
      setEvt(deferredPrompt)
      if (appInstalled) setInstalled(true)
    }
    sync()
    promptListeners.add(sync)
    return () => void promptListeners.delete(sync)
  }, [])
  if (installed) return null
  const noFolders = !supportsLocalFolders && !isMobile
  const note = !evt && !isIOS ? (noFolders ? 'This browser can’t open local folders or install as a PWA.\nChrome or Edge is recommended.' : 'This browser can’t install as a PWA.\nChrome or Edge is recommended.') : noFolders ? 'This browser can’t open local folders.' : null
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        disabled={!evt && !isIOS}
        className={`${link} flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline`}
        title={t('Install noteit as an app: it works offline and still connects to your cloud storage.')}
        onClick={() => (evt ? void evt.prompt() : setShowSteps((v) => !v))}
      >
        <Download size={15} /> {t('Install as an app')}
      </button>
      {!evt && isIOS && showSteps && <p className="max-w-xs text-xs text-neutral-500">{t('In Safari, tap the Share button, then “Add to Home Screen”.')}</p>}
      {note && <p className="max-w-xs whitespace-pre-line text-xs text-neutral-500">{t(note)}</p>}
    </div>
  )
}

export function ReconnectScreen() {
  const name = useApp((s) => s.reconnectName)
  const reopen = useApp((s) => s.reopenLocalFolder)
  const openLocalFolder = useApp((s) => s.openLocalFolder)
  const close = useApp((s) => s.closeLocalFolder)
  const cloud = lastCloud()
  const t = useT()
  return (
    <Screen>
      <div>
        <h1 className="text-xl font-semibold">{t('Open “{name}” again?', { name: name ?? '' })}</h1>
        <p className="mt-1 max-w-sm text-neutral-500">{t('Your browser asks before noteit can use a folder on this computer again.')}</p>
      </div>
      <button type="button" className={`${primary} flex items-center gap-2`} onClick={() => void reopen()}>
        <HardDrive size={16} /> {t('Open “{name}”', { name: name ?? '' })}
      </button>
      <div className="flex gap-4">
        <button type="button" className={link} onClick={() => void openLocalFolder()}>
          {t('Choose another folder')}
        </button>
        <button type="button" className={link} onClick={() => void close()}>
          {isDemoMode || !cloud ? t('Use the demo instead') : t('Use {service} instead', { service: providers[cloud].label })}
        </button>
      </div>
    </Screen>
  )
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-full items-center justify-center">
      <Loader2 className="animate-spin text-neutral-400" />
    </div>
  )
}

export function SignInScreen() {
  const signIn = useApp((s) => s.signIn)
  const openLocalFolder = useApp((s) => s.openLocalFolder)
  const t = useT()
  return (
    <Screen>
      <div>
        <p className="mb-4 text-neutral-500">{t('Markdown notes, kept in your own cloud storage.')}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {cloudSources.map((source) => (
          <button
            key={source}
            type="button"
            onClick={() => void signIn(source)}
            className="flex w-36 flex-col items-center gap-2 rounded-lg border border-neutral-300 px-4 py-4 text-sm font-medium hover:border-teal-500 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            <ServiceIcon source={source} size={32} />
            {providers[source].label}
          </button>
        ))}
        {(supportsLocalFolders || !isMobile) && (
          <button
            type="button"
            disabled={!supportsLocalFolders}
            onClick={() => void openLocalFolder()}
            className="flex w-36 flex-col items-center gap-2 rounded-lg border border-neutral-300 px-4 py-4 text-sm font-medium hover:border-teal-500 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-neutral-300 disabled:hover:bg-transparent dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            <HardDrive size={32} strokeWidth={1.5} />
            {t('Local folder')}
          </button>
        )}
      </div>
      <div className="mt-2 flex w-full max-w-md flex-col items-center border-t border-neutral-200 pt-4 dark:border-neutral-800">
        <InstallAppButton />
      </div>
    </Screen>
  )
}

export function ChooseFolderScreen() {
  const chooseFolder = useApp((s) => s.chooseFolder)
  const switchAccount = useApp((s) => s.switchAccount)
  const account = useApp((s) => s.account)
  const source = useApp((s) => s.source)
  const folder = useApp((s) => s.folder)
  const back = useApp((s) => s.backToWorkspace)
  const label = isCloud(source) ? providers[source].label : 'Google Drive'
  const t = useT()
  return (
    <Screen>
      <div>
        <h1 className="text-xl font-semibold">{t('Create a note workspace')}</h1>
        <p className="mt-1 max-w-sm text-neutral-500">
          {source === 'dropbox'
            ? t('A workspace is simply a folder in your Dropbox, under Apps, that holds your .md files. You can rename it or switch workspaces any time later.')
            : t('A workspace is simply a folder in your {service} that holds your .md files. You can rename it or switch workspaces any time later.', { service: label })}
        </p>
      </div>
      {/* Most people arrive with no notes yet, so starting a folder comes first. */}
      <div className="w-full max-w-xs">
        <p className="mb-1.5 text-left text-xs font-semibold text-neutral-500">
          {t('New folder name')}
        </p>
        <NewNotesFolderForm autoFocus primary />
      </div>
      <div className="mt-2 flex w-full max-w-md flex-col items-center gap-2 border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <p className="text-sm text-neutral-500">{t('or use a folder you already have')}</p>
        <button
          type="button"
          className={`rounded-md border bg-white px-4 py-2 text-sm font-medium dark:bg-neutral-900 ${secondaryLook} flex items-center gap-2`}
          onClick={() => void chooseFolder()}
        >
          <FolderOpen size={16} /> {t('Choose folder')}
        </button>
      </div>
      <LocalFolderLink />
      {folder && (
        <button type="button" className={link} onClick={back}>
          {t('Back to “{name}”', { name: folder.name })}
        </button>
      )}
      {account && (
        <p className="text-sm text-neutral-500">
          {t('Signed in as {email}.', { email: account.email })}{' '}
          <button type="button" className="text-teal-700 hover:underline dark:text-teal-400" onClick={() => void switchAccount()}>
            {t('Use another account')}
          </button>
        </p>
      )}
    </Screen>
  )
}

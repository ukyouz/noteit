import { FolderOpen, FolderPlus, HardDrive, Loader2, NotebookPen } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { supportsLocalFolders } from '../localFolder'
import { useApp } from '../state'

function Screen({ children, iconClassName }: { children: ReactNode; iconClassName?: string }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <NotebookPen size={36} strokeWidth={1.5} className={iconClassName} />
      {children}
    </div>
  )
}

const primary = 'rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 dark:bg-teal-600 dark:hover:bg-teal-500'

/** A name field and button that create a new notes folder in My Drive and open it. */
export function NewNotesFolderForm({ onDone, autoFocus }: { onDone?: () => void; autoFocus?: boolean }) {
  const createNotesFolder = useApp((s) => s.createNotesFolder)
  const [name, setName] = useState('Notes')
  const [busy, setBusy] = useState(false)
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
        aria-label="New workspace name"
        placeholder="Folder name"
        className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-teal-500 dark:border-neutral-700"
      />
      <button
        type="submit"
        disabled={!trimmed || busy}
        className="flex shrink-0 items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <FolderPlus size={15} />} Create
      </button>
    </form>
  )
}

const link = 'text-sm text-teal-700 hover:underline dark:text-teal-400'

/** A link that opens a folder on this computer as the workspace; nothing where the browser can't. */
export function LocalFolderLink() {
  const openLocalFolder = useApp((s) => s.openLocalFolder)
  if (!supportsLocalFolders) return null
  return (
    <button type="button" className={`${link} flex items-center gap-1.5`} onClick={() => void openLocalFolder()}>
      <HardDrive size={15} /> Open a folder on this computer
    </button>
  )
}

export function ReconnectScreen() {
  const name = useApp((s) => s.reconnectName)
  const reopen = useApp((s) => s.reopenLocalFolder)
  const openLocalFolder = useApp((s) => s.openLocalFolder)
  const close = useApp((s) => s.closeLocalFolder)
  return (
    <Screen iconClassName="text-teal-700 dark:text-teal-400">
      <div>
        <h1 className="text-xl font-semibold">Open “{name}” again?</h1>
        <p className="mt-1 max-w-sm text-neutral-500">Your browser asks before noteit can use a folder on this computer again.</p>
      </div>
      <button type="button" className={`${primary} flex items-center gap-2`} onClick={() => void reopen()}>
        <HardDrive size={16} /> Open “{name}”
      </button>
      <div className="flex gap-4">
        <button type="button" className={link} onClick={() => void openLocalFolder()}>
          Choose another folder
        </button>
        <button type="button" className={link} onClick={() => void close()}>
          Use Google Drive instead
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
  return (
    <Screen iconClassName="text-teal-700 dark:text-teal-400">
      <div>
        <h1 className="text-2xl font-semibold text-teal-700 dark:text-teal-400">noteit</h1>
        <p className="mt-1 text-neutral-500">Markdown notes, kept in your Google Drive.</p>
      </div>
      <button type="button" className={primary} onClick={() => void signIn()}>
        Sign in with Google
      </button>
      <LocalFolderLink />
    </Screen>
  )
}

export function ChooseFolderScreen() {
  const chooseFolder = useApp((s) => s.chooseFolder)
  const switchAccount = useApp((s) => s.switchAccount)
  const account = useApp((s) => s.account)
  return (
    <Screen>
      <div>
        <h1 className="text-xl font-semibold">Choose your notes folder</h1>
        <p className="mt-1 max-w-sm text-neutral-500">
          Pick the Google Drive folder that holds your <code>.md</code> files, or create a new one. You can change it later.
        </p>
      </div>
      <button type="button" className={`${primary} flex items-center gap-2`} onClick={() => void chooseFolder()}>
        <FolderOpen size={16} /> Choose folder
      </button>
      <div className="w-full max-w-xs">
        <p className="mb-2 text-sm text-neutral-500">or start a new folder in My Drive</p>
        <NewNotesFolderForm />
      </div>
      <LocalFolderLink />
      {account && (
        <p className="text-sm text-neutral-500">
          Signed in as {account.email}.{' '}
          <button type="button" className="text-teal-700 hover:underline dark:text-teal-400" onClick={() => void switchAccount()}>
            Use another account
          </button>
        </p>
      )}
    </Screen>
  )
}

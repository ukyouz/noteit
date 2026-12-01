import { FolderOpen, Loader2, NotebookPen } from 'lucide-react'
import type { ReactNode } from 'react'
import { useApp } from '../state'

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <NotebookPen size={36} strokeWidth={1.5} />
      {children}
    </div>
  )
}

const primary = 'rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-300'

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
    <Screen>
      <div>
        <h1 className="text-2xl font-semibold">noteit</h1>
        <p className="mt-1 text-neutral-500">Markdown notes, kept in your Google Drive.</p>
      </div>
      <button type="button" className={primary} onClick={() => void signIn()}>
        Sign in with Google
      </button>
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
          Pick the Google Drive folder that holds your <code>.md</code> files. You can change it later.
        </p>
      </div>
      <button type="button" className={`${primary} flex items-center gap-2`} onClick={() => void chooseFolder()}>
        <FolderOpen size={16} /> Choose folder
      </button>
      {account && (
        <p className="text-sm text-neutral-500">
          Signed in as {account.email}.{' '}
          <button type="button" className="text-blue-600 hover:underline dark:text-blue-400" onClick={() => void switchAccount()}>
            Use another account
          </button>
        </p>
      )}
    </Screen>
  )
}

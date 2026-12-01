import {
  CloudCheck,
  FolderSync,
  LogOut,
  Menu,
  Monitor,
  Moon,
  NotebookPen,
  Search,
  Settings,
  Sun,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Account } from '../google/account'
import { isDemoMode } from '../google/config'
import { useApp } from '../state'
import { useTheme, type Theme } from '../theme'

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

const themes: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

function SettingsMenu() {
  const theme = useTheme((s) => s.theme)
  const setTheme = useTheme((s) => s.setTheme)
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
        <div className={`${popup} w-60 p-3`}>
          <p id="theme-label" className="mb-2 text-xs font-medium text-neutral-500">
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
                className={`flex flex-col items-center gap-1 rounded px-2 py-1.5 text-xs ${theme === value ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-950 dark:text-white' : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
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
      className="flex items-center justify-center rounded-full bg-blue-100 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300"
    >
      {initial}
    </span>
  )
}

function AccountMenu() {
  const account = useApp((s) => s.account)
  const chooseFolder = useApp((s) => s.chooseFolder)
  const switchAccount = useApp((s) => s.switchAccount)
  const signOut = useApp((s) => s.signOut)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))

  const item = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800'
  const run = (action: () => Promise<void>) => () => {
    setOpen(false)
    void action()
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex rounded-full"
        aria-label="Account menu"
        aria-expanded={open}
        title={account?.email}
      >
        <Avatar account={account} />
      </button>
      {open && (
        <div className={`${popup} w-64`}>
          {account && (
            <div className="flex items-center gap-2.5 border-b border-neutral-200 px-2 pt-1.5 pb-2.5 dark:border-neutral-800">
              <Avatar account={account} size={32} />
              <div className="min-w-0">
                <p className="truncate font-medium">{account.name}</p>
                <p className="truncate text-xs text-neutral-500">{account.email}</p>
              </div>
            </div>
          )}
          <div className="pt-1">
            <button type="button" className={item} onClick={run(switchAccount)}>
              <UserRoundCog size={15} /> Switch account
            </button>
            <button type="button" className={item} onClick={run(chooseFolder)}>
              <FolderSync size={15} /> Change folder
            </button>
            <button type="button" className={item} onClick={run(signOut)}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function TopBar() {
  const query = useApp((s) => s.query)
  const setQuery = useApp((s) => s.setQuery)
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
      <div className="flex items-center gap-2 font-semibold">
        <NotebookPen size={18} />
        <span>noteit</span>
      </div>
      <label className="ml-2 flex max-w-md flex-1 items-center gap-2 rounded-md bg-neutral-100 px-2.5 py-1 text-sm dark:bg-neutral-900">
        <Search size={15} className="text-neutral-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notes"
          aria-label="Search notes"
          className="w-full bg-transparent outline-none placeholder:text-neutral-400"
        />
      </label>
      <div className="ml-auto flex items-center gap-2">
        {isDemoMode ? (
          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            Demo mode
          </span>
        ) : (
          <span className="hidden items-center gap-1 text-xs text-neutral-500 sm:flex">
            <CloudCheck size={14} /> Google Drive
          </span>
        )}
        {!isDemoMode && <AccountMenu />}
        <SettingsMenu />
      </div>
    </header>
  )
}

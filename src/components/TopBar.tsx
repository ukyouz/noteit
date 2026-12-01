import { CloudCheck, FolderSync, LogOut, Menu, NotebookPen, Search } from 'lucide-react'
import { useState } from 'react'
import { isDemoMode } from '../google/config'
import { useApp } from '../state'

export function TopBar() {
  const query = useApp((s) => s.query)
  const setQuery = useApp((s) => s.setQuery)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)
  const chooseFolder = useApp((s) => s.chooseFolder)
  const signOut = useApp((s) => s.signOut)
  const [menuOpen, setMenuOpen] = useState(false)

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
      <div className="ml-auto flex items-center gap-3">
        {isDemoMode ? (
          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            Demo mode
          </span>
        ) : (
          <span className="hidden items-center gap-1 text-xs text-neutral-500 sm:flex">
            <CloudCheck size={14} /> Google Drive
          </span>
        )}
        {!isDemoMode && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="flex size-7 items-center justify-center rounded-full bg-blue-100 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300"
              aria-label="Account menu"
              aria-expanded={menuOpen}
            >
              G
            </button>
            {menuOpen && (
              <div className="absolute right-0 z-20 mt-2 w-48 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  onClick={() => {
                    setMenuOpen(false)
                    void chooseFolder()
                  }}
                >
                  <FolderSync size={15} /> Change folder
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  onClick={() => {
                    setMenuOpen(false)
                    signOut()
                  }}
                >
                  <LogOut size={15} /> Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}

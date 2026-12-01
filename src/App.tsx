import { useEffect } from 'react'
import { ConflictDialog, ErrorToast } from './components/Dialogs'
import { NotePane } from './components/NotePane'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { ChooseFolderScreen, LoadingScreen, SignInScreen } from './components/Welcome'
import { useApp } from './state'

function MainLayout() {
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)
  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <div className="relative flex min-h-0 flex-1">
        {/* Sidebar: fixed column on desktop, slide-over drawer on narrow screens. */}
        {sidebarOpen && (
          <div className="absolute inset-0 z-10 bg-black/30 md:hidden" onClick={() => setSidebarOpen(false)} />
        )}
        <aside
          className={`absolute inset-y-0 left-0 z-20 w-64 border-r border-neutral-200 bg-neutral-50 transition-transform md:static md:translate-x-0 dark:border-neutral-800 dark:bg-neutral-950 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <Sidebar />
        </aside>
        <main className="flex min-w-0 flex-1">
          <NotePane />
        </main>
      </div>
    </div>
  )
}

export default function App() {
  const mode = useApp((s) => s.mode)
  const boot = useApp((s) => s.boot)

  useEffect(() => {
    void boot()
  }, [boot])

  return (
    <>
      {mode === 'loading' && <LoadingScreen />}
      {mode === 'signedOut' && <SignInScreen />}
      {mode === 'needsFolder' && <ChooseFolderScreen />}
      {mode === 'ready' && <MainLayout />}
      <ConflictDialog />
      <ErrorToast />
    </>
  )
}

import { useEffect, type CSSProperties } from 'react'
import { ConflictDialog, DiscardChangesDialog, ErrorToast, NoticeToast, UnsavedChangesDialog, WorkspaceChooser } from './components/Dialogs'
import { NotePane } from './components/NotePane'
import { Sidebar } from './components/Sidebar'
import { SidebarResizeHandle } from './components/SidebarResizeHandle'
import { useSettings } from './settings'
import { TopBar } from './components/TopBar'
import { ChooseFolderScreen, LoadingScreen, ReconnectScreen, SignInScreen } from './components/Welcome'
import { isModKey } from './shortcuts'
import { startNoteLinks } from './noteLinking'
import { startTags } from './tagIndex'
import { startNoteUrl } from './noteUrl'
import { useApp } from './state'

function MainLayout() {
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)
  const sidebarWidth = useSettings((s) => s.sidebarWidth)
  return (
    <div className="flex h-full flex-col">
      <TopBar />
      <div className="relative flex min-h-0 flex-1">
        {/* Sidebar: fixed column on desktop, slide-over drawer on narrow screens. */}
        {sidebarOpen && (
          <div className="absolute inset-0 z-10 bg-black/30 md:hidden" onClick={() => setSidebarOpen(false)} />
        )}
        <aside
          style={{ '--sidebar-w': `${sidebarWidth}px` } as CSSProperties}
          className={`absolute inset-y-0 left-0 z-20 w-64 shrink-0 border-r border-neutral-200 bg-neutral-50 transition-transform md:relative md:w-(--sidebar-w) md:translate-x-0 dark:border-neutral-800 dark:bg-neutral-950 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <Sidebar />
          <SidebarResizeHandle />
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
    // Before booting, so it sees the notes folder load and opens the note in the address.
    startNoteUrl()
    startNoteLinks()
    startTags()
    void boot()
  }, [boot])

  // Cmd/Ctrl+S is the app's save key (handled by the open note's editor) and
  // Cmd/Ctrl+P focuses the search box. Block the browser's "Save page" and
  // print dialogs everywhere, even when no note is open.
  useEffect(() => {
    const block = (e: KeyboardEvent) => {
      if (isModKey(e, 's') || isModKey(e, 'p')) e.preventDefault()
    }
    window.addEventListener('keydown', block)
    return () => window.removeEventListener('keydown', block)
  }, [])

  return (
    <>
      {mode === 'loading' && <LoadingScreen />}
      {mode === 'signedOut' && (
        <div className="flex h-full flex-col">
          <TopBar minimal />
          <div className="min-h-0 flex-1 overflow-auto">
            <SignInScreen />
          </div>
        </div>
      )}
      {mode === 'needsFolder' && <ChooseFolderScreen />}
      {mode === 'reconnect' && <ReconnectScreen />}
      {mode === 'ready' && <MainLayout />}
      <ConflictDialog />
      <WorkspaceChooser />
      <UnsavedChangesDialog />
      <DiscardChangesDialog />
      <ErrorToast />
      <NoticeToast />
    </>
  )
}

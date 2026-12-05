import { useEffect, type CSSProperties } from 'react'
import { ConflictDialog, DiscardChangesDialog, ToastStack, UnsavedChangesDialog, WorkspaceChooser } from './components/Dialogs'
import { NotePane } from './components/NotePane'
import { AttachmentBrowser } from './components/AttachmentBrowser'
import { Sidebar } from './components/Sidebar'
import { SidebarResizeHandle } from './components/SidebarResizeHandle'
import { useSettings } from './settings'
import { TopBar } from './components/TopBar'
import { ChooseFolderScreen, LoadingScreen, ReconnectScreen, SignInScreen } from './components/Welcome'
import { isModKey } from './utils/shortcuts'
import { startNoteLinks } from './notes/noteLinking'
import { startTags } from './notes/tagIndex'
import { startNoteUrl } from './notes/noteUrl'
import { useApp } from './state'

function MainLayout() {
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)
  const sidebarWidth = useSettings((s) => s.sidebarWidth)
  const sidebarHidden = useSettings((s) => s.sidebarHidden)
  const navPosition = useSettings((s) => s.navPosition)
  // Top and fixed top: the document itself scrolls, so the browser's native
  // behavior works (tap the status bar to go to the top, address bar collapsing,
  // overscroll). The navbar scrolls away, or sticks (see .nav-top in index.css).
  const pageScroll = navPosition !== 'bottom'
  return (
    <div className={`flex flex-col ${pageScroll ? 'min-h-dvh' : 'h-full'} ${pageScroll ? `nav-top ${navPosition === 'fixedTop' ? 'nav-fixed' : ''}` : 'overflow-hidden'}`}>
      {/* Always rendered here, moved to the bottom by flex order, so changing the
          position keeps the navbar (and an open Settings menu) in place in the tree. */}
      <div className={`z-30 shrink-0 ${navPosition === 'fixedTop' ? 'sticky top-0' : 'relative'} ${navPosition === 'bottom' ? 'order-last' : ''}`}>
        <TopBar />
      </div>
      <div className={`relative flex ${pageScroll ? 'shrink-0 flex-1' : 'min-h-0 flex-1'}`}>
        {/* Always there, so it fades out as well as in, in step with the sidebar's slide. */}
        <div
          aria-hidden
          className={`app-sidebar-backdrop absolute inset-0 z-10 bg-black/30 transition-[opacity,visibility] duration-250 ease-out max-[400px]:bg-black/60 max-[400px]:backdrop-blur-sm motion-reduce:transition-none md:hidden ${sidebarOpen ? 'opacity-100' : 'invisible opacity-0'}`}
          onClick={() => setSidebarOpen(false)}
        />
        <aside
          style={{ '--sidebar-w': `${sidebarWidth}px` } as CSSProperties}
          className={`app-sidebar absolute inset-y-0 left-0 z-20 w-64 max-[400px]:w-[calc(100%-3rem)] shrink-0 border-r border-neutral-200 bg-neutral-50 transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none md:relative md:w-(--sidebar-w) md:translate-x-0 dark:border-neutral-800 dark:bg-neutral-950 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarHidden ? 'md:hidden' : ''}`}
        >
          <Sidebar />
          <SidebarResizeHandle />
        </aside>
        <main className="relative z-0 flex min-w-0 flex-1">
          <NotePane />
        </main>
        <AttachmentBrowser />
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
      <ToastStack />
    </>
  )
}

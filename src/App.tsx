import { useEffect, useRef, useState, type CSSProperties, type UIEvent } from 'react'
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

/**
 * Floating navbar: hide it while a note scrolls down, bring it back on any
 * scroll up or at the top. Its height is pulled up out of view, so the note's
 * name bar (outside the note's scroller) becomes the top line.
 */
function useFloatingNav(on: boolean) {
  const [hidden, setHidden] = useState(false)
  const last = useRef(new WeakMap<EventTarget, number>())
  useEffect(() => {
    if (!on) setHidden(false)
  }, [on])
  const onScroll = (e: UIEvent) => {
    if (!on || !(e.target instanceof HTMLElement)) return
    const top = e.target.scrollTop
    const before = last.current.get(e.target) ?? 0
    last.current.set(e.target, top)
    if (top < 8) setHidden(false)
    else if (top - before > 4) setHidden(true)
    else if (before - top > 4) setHidden(false)
  }
  return { hidden: on && hidden, onScroll }
}

function MainLayout() {
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const setSidebarOpen = useApp((s) => s.setSidebarOpen)
  const sidebarWidth = useSettings((s) => s.sidebarWidth)
  const navPosition = useSettings((s) => s.navPosition)
  const nav = useFloatingNav(navPosition === 'floating')
  const navRef = useRef<HTMLDivElement>(null)
  return (
    <div className="flex h-full flex-col overflow-hidden">
      {navPosition !== 'bottom' && (
        <div
          ref={navRef}
          className="relative z-30 transition-[margin] duration-200"
          style={{ marginTop: nav.hidden ? -(navRef.current?.offsetHeight ?? 0) : 0 }}
          inert={nav.hidden}
        >
          <TopBar />
        </div>
      )}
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
        <main className="flex min-w-0 flex-1" onScrollCapture={nav.onScroll}>
          <NotePane />
        </main>
      </div>
      {navPosition === 'bottom' && (
        <div className="relative z-30">
          <TopBar />
        </div>
      )}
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

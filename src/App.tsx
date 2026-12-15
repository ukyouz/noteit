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
  // The document itself scrolls in every mode, so the browser's native behavior
  // works (tap the status bar to go to the top, address bar collapsing,
  // overscroll). The navbar scrolls away, or sticks (see .nav-top in index.css).
  // Phones: a swipe right from the screen's left edge pulls the explorer open, and a swipe left closes it, following the finger.
  useEffect(() => {
    let start: { x: number; y: number; closing: boolean } | null = null
    let dragging = false
    let progress = 0
    /** Finger speed in px/ms (+ right), from the last moves. */
    let speed = 0
    let last = { x: 0, t: 0 }
    const small = () => !window.matchMedia('(min-width: 48rem)').matches
    const els = () => [document.querySelector<HTMLElement>('.app-sidebar'), document.querySelector<HTMLElement>('.app-sidebar-backdrop')] as const
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      dragging = false
      const closing = useApp.getState().sidebarOpen && !!(e.target as Element).closest?.('.app-sidebar')
      // Closed: from the left edge. Open: from within the explorer.
      start = e.touches.length === 1 && small() && (closing || (!useApp.getState().sidebarOpen && t.clientX <= 24)) ? { x: t.clientX, y: t.clientY, closing } : null
    }
    const onMove = (e: TouchEvent) => {
      if (!start) return
      const [bar, back] = els()
      if (!bar || !back) return
      const dx = e.touches[0].clientX - start.x
      const dy = e.touches[0].clientY - start.y
      if (!dragging) {
        if (Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) return void (start = null)
        if ((start.closing ? -dx : dx) < 3) return
        dragging = true
        speed = 0
        last = { x: e.touches[0].clientX, t: e.timeStamp }
        bar.style.transition = back.style.transition = 'none'
        back.style.visibility = 'visible'
      }
      e.preventDefault()
      const now = e.timeStamp
      const x = e.touches[0].clientX
      if (now > last.t) speed = 0.6 * speed + 0.4 * ((x - last.x) / (now - last.t))
      last = { x, t: now }
      const w = bar.offsetWidth
      progress = Math.max(0, Math.min(1, (start.closing ? w + dx : dx) / w))
      bar.style.translate = `${(progress - 1) * 100}% 0`
      back.style.opacity = String(progress)
    }
    const onEnd = () => {
      const was = dragging
      start = null
      dragging = false
      if (!was) return
      const [bar, back] = els()
      if (!bar || !back) return
      // Back on the stylesheet's transition, from where the finger let go.
      bar.style.transition = back.style.transition = ''
      void bar.offsetWidth
      bar.style.translate = back.style.opacity = back.style.visibility = ''
      // A flick decides; otherwise it stays open only when pulled past halfway.
      setSidebarOpen(Math.abs(speed) > 0.4 ? speed > 0 : progress > 0.5)
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    return () => {
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [setSidebarOpen])
  // With the on-screen keyboard open (iOS, and Android by default), the page's
  // layout viewport keeps its size and the visible area scrolls inside it, so
  // bars stuck to the page's top (or fixed) go off screen. Track that offset so the toolbar
  // sticks to the top of what's visible instead (see .kb-open in index.css).
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const html = document.documentElement
    // The browser scrolls the visible area on its own, ahead of any script, so a
    // bar moved after it can only catch up a frame late and jitters. So while the
    // keyboard is open, follow it on every frame, and slide the toolbar out while
    // the visible area moves, back in once it has stopped for a moment.
    let top = -1
    let frame = 0
    let settle = 0
    const still = () => html.classList.remove('kb-moving')
    const follow = () => {
      // The keyboard takes a good part of the screen; pinch zoom alone doesn't count.
      const open = html.clientHeight - vv.height * vv.scale > 150
      const next = open ? Math.max(0, Math.round(vv.offsetTop)) : 0
      html.classList.toggle('kb-open', open)
      if (next !== top) {
        if (open && top >= 0) {
          html.classList.add('kb-moving')
          clearTimeout(settle)
          settle = window.setTimeout(still, 200)
        }
        html.style.setProperty('--kb-top', `${(top = next)}px`)
      }
      if (!open) {
        clearTimeout(settle)
        still()
      }
      frame = open ? requestAnimationFrame(follow) : 0
    }
    const update = () => {
      if (!frame) follow()
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
      html.classList.remove('kb-moving')
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      html.classList.remove('kb-open')
      html.style.removeProperty('--kb-top')
    }
  }, [])
  const navClass = navPosition === 'fixedTop' ? 'nav-fixed' : navPosition === 'bottom' ? 'nav-bottom' : ''
  return (
    <div className={`nav-top flex min-h-dvh flex-col ${navClass}`}>
      {/* Always rendered here, moved to the bottom by flex order, so changing the
          position keeps the navbar (and an open Settings menu) in place in the tree. */}
      <div className={`z-30 shrink-0 ${navPosition === 'fixedTop' ? 'app-nav-sticky sticky top-0' : navPosition === 'bottom' ? 'sticky bottom-0 order-last' : 'relative'}`}>
        <TopBar />
      </div>
      <div className={`relative flex ${'shrink-0 flex-1'}`}>
        {/* Always there, so it fades out as well as in, in step with the sidebar's slide. */}
        <div
          aria-hidden
          className={`app-sidebar-backdrop absolute inset-0 z-10 bg-black/30 transition-[opacity,visibility] duration-250 ease-out max-[400px]:bg-black/60 max-[400px]:backdrop-blur-sm motion-reduce:transition-none md:hidden ${sidebarOpen ? 'opacity-100' : 'invisible opacity-0'}`}
          onClick={() => setSidebarOpen(false)}
        />
        <aside
          style={{ '--sidebar-w': `${sidebarWidth}px` } as CSSProperties}
          className={`app-sidebar select-none [-webkit-touch-callout:none] [&_input]:select-text touch-pan-y absolute inset-y-0 left-0 z-20 w-64 max-[400px]:w-[calc(100%-3rem)] shrink-0 border-r border-neutral-200 bg-neutral-50 transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none md:relative md:w-(--sidebar-w) md:translate-x-0 dark:border-neutral-800 dark:bg-neutral-950 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarHidden ? 'md:hidden' : ''}`}
        >
          <Sidebar />
          <SidebarResizeHandle />
        </aside>
        {/* With the explorer open on a phone, a long press on it must not select the note under it. */}
        <main className={`relative z-0 flex min-w-0 flex-1 ${sidebarOpen ? 'max-md:select-none max-md:[-webkit-touch-callout:none]' : ''}`}>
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

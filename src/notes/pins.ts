// Notes and folders pinned to the top of the sidebar. They're kept in the
// notes folder as .noteit/pins.json, so every device shows the same pins,
// with a copy in this browser so they show at once and survive going
// offline. Each pin keeps a copy of the item, so it shows before its folder
// has loaded. The last device to change the pins wins.

import { create } from 'zustand'
import { useApp } from '../state'
import type { DriveItem } from '../backends/types'

/** A pinned item and the folder it was in when pinned. */
export type PinnedItem = DriveItem & { parentId?: string }

const PINS_PATH = ['.noteit', 'pins.json']
const localKey = (rootId: string) => `noteit.pins:${rootId}`
/** Set while this browser has a change Drive hasn't got yet. */
const pendingKey = (rootId: string) => `noteit.pins.pending:${rootId}`

function loadLocal(rootId: string): PinnedItem[] {
  try {
    return JSON.parse(localStorage.getItem(localKey(rootId)) ?? '[]') as PinnedItem[]
  } catch {
    return []
  }
}

function saveLocal(rootId: string, pins: PinnedItem[]) {
  if (pins.length) localStorage.setItem(localKey(rootId), JSON.stringify(pins))
  else localStorage.removeItem(localKey(rootId))
}

const clean = (pins: unknown): PinnedItem[] =>
  Array.isArray(pins)
    ? pins
        .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
        .map(({ id, name, isFolder, parentId }) => ({
          id,
          name,
          isFolder: !!isFolder,
          ...(typeof parentId === 'string' ? { parentId } : {}),
        }))
    : []

type Pins = {
  rootId: string | null
  pins: PinnedItem[]
  /** Show the pins of a workspace, then bring them up to date with Drive. */
  useRoot: (rootId: string) => void
  /** Get the pins from Drive (or send this browser's change, if Drive hasn't got it yet). */
  sync: () => Promise<void>
  /** Pin an item before the pin `beforeId` (at the end if null), or move it there if pinned. */
  place: (item: DriveItem, parentId: string | undefined, beforeId: string | null) => void
  unpin: (id: string) => void
}

let uploadTimer: number | undefined

/** The open workspace's root folder. */
const currentRoot = () => useApp.getState().folder?.id ?? null

export const usePins = create<Pins>((set, get) => {
  async function upload() {
    const { pins } = get()
    const rootId = currentRoot()
    if (!rootId) return
    try {
      const blob = new Blob([JSON.stringify(pins)], { type: 'application/json' })
      await useApp.getState().store.putFile(rootId, PINS_PATH, blob)
      if (currentRoot() === rootId) localStorage.removeItem(pendingKey(rootId))
    } catch {
      // Still pending: sent on the next sync.
    }
  }

  function change(pins: PinnedItem[]) {
    const rootId = currentRoot()
    if (!rootId) return
    if (get().rootId !== rootId) set({ rootId })
    saveLocal(rootId, pins)
    localStorage.setItem(pendingKey(rootId), '1')
    set({ pins })
    window.clearTimeout(uploadTimer)
    uploadTimer = window.setTimeout(() => void upload(), 300)
  }

  return {
    rootId: null,
    pins: [],
    useRoot(rootId) {
      if (get().rootId === rootId) return
      set({ rootId, pins: loadLocal(rootId) })
      void get().sync()
    },
    async sync() {
      const rootId = currentRoot()
      if (!rootId) return
      if (localStorage.getItem(pendingKey(rootId))) return upload()
      let pins: PinnedItem[]
      try {
        const blob = await useApp.getState().store.readAttachment(rootId, PINS_PATH)
        pins = clean(JSON.parse(await blob.text()))
      } catch {
        return // No pins file yet, or offline: keep what's shown.
      }
      // Skip if the workspace changed or a pin changed while reading.
      if (currentRoot() !== rootId || localStorage.getItem(pendingKey(rootId))) return
      saveLocal(rootId, pins)
      set({ rootId, pins })
    },
    place(item, parentId, beforeId) {
      const { pins } = get()
      const { id, name, isFolder } = item
      if (id === beforeId) return
      const old = pins.find((p) => p.id === id)
      const rest = pins.filter((p) => p.id !== id)
      const at = beforeId ? rest.findIndex((p) => p.id === beforeId) : -1
      const entry = { id, name, isFolder, parentId: parentId ?? old?.parentId }
      const next = at < 0 ? [...rest, entry] : [...rest.slice(0, at), entry, ...rest.slice(at)]
      if (next.some((p, i) => p.id !== pins[i]?.id) || next.length !== pins.length) change(next)
    },
    unpin(id) {
      const { pins } = get()
      if (pins.some((p) => p.id === id)) change(pins.filter((p) => p.id !== id))
    },
  }
})

// Pick up pins changed on another device when coming back to the app.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void usePins.getState().sync()
})
window.addEventListener('online', () => void usePins.getState().sync())

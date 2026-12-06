// What's kept on this device so notes can be read and saved while offline:
// notes and folder lists last seen, and an outbox of saves that couldn't
// reach storage yet. One small IndexedDB key-value store.

import { SignInNeeded } from './backends/google/auth'
import { ConflictError, LocalFileError, type DriveItem, type LoadedNote } from './backends/types'

const DB = 'noteit'
const STORE = 'kv'

let db: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return db
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open()
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// Storage on this device is a fallback: failing to use it never stops the app.
const quietly = <T>(p: Promise<T>, fallback: T) => p.catch(() => fallback)

const get = <T>(key: string) => quietly(run<T | undefined>('readonly', (s) => s.get(key)), undefined)
const put = (key: string, value: unknown) => quietly(run('readwrite', (s) => s.put(value, key)).then(() => {}), undefined)
const del = (key: string) => quietly(run('readwrite', (s) => s.delete(key)).then(() => {}), undefined)
const allWith = <T>(prefix: string) =>
  quietly(run<T[]>('readonly', (s) => s.getAll(IDBKeyRange.bound(prefix, `${prefix}￿`))), [] as T[])

export const keepNote = (note: LoadedNote) => put(`note:${note.id}`, note)
export const keptNote = (id: string) => get<LoadedNote>(`note:${id}`)
export const keepFolder = (id: string, items: DriveItem[]) => put(`folder:${id}`, items)
export const keptFolder = (id: string) => get<DriveItem[]>(`folder:${id}`)

export type OutboxEntry = { id: string; name: string; markdown: string; baseVersion: string; at: number }

export const toOutbox = (root: string, e: OutboxEntry) => put(`outbox:${root}:${e.id}`, e)
export const outbox = (root: string) => allWith<OutboxEntry>(`outbox:${root}:`)
export const fromOutbox = (root: string, id: string) => del(`outbox:${root}:${id}`)

/** A request that failed because there's no connection, or no sign-in to use it with (rather than an answer from storage). */
export const isOffline = (e: unknown) =>
  !(e instanceof ConflictError || e instanceof LocalFileError) && (!navigator.onLine || e instanceof TypeError || e instanceof SignInNeeded)

/** A folder on this computer opened as the workspace, kept so it opens again next time. */
export type KeptLocalFolder = { handle: FileSystemDirectoryHandle }
export const keepLocalFolder = (f: KeptLocalFolder) => put('localFolder', f)
export const keptLocalFolder = () => get<KeptLocalFolder>('localFolder')
export const forgetLocalFolder = () => del('localFolder')

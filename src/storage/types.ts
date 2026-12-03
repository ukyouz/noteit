// The app talks to storage only through this interface. Google Drive implements
// it today; a Firebase-backed metadata layer can wrap it later.

export type DriveItem = {
  id: string
  name: string
  isFolder: boolean
  createdTime?: string
  modifiedTime?: string
}

/** A note or folder in the trash; `parentId` is the folder it was deleted from. */
export type TrashedItem = DriveItem & { parentId: string; trashedTime?: string }

export type LoadedNote = {
  id: string
  name: string
  markdown: string
  /** Identifies the content revision (Drive's head revision ID), used to detect conflicts. */
  version: string
  modifiedTime?: string
}

/** A file in the attachments folder, by its path from the root folder. */
export type AttachmentFile = { path: string[]; modifiedTime?: string; size?: number }

export type SaveResult = { version: string; modifiedTime?: string }

export type CreatedNote = { item: DriveItem; version: string }

export class ConflictError extends Error {
  remoteModifiedTime?: string
  constructor(remoteModifiedTime?: string) {
    super('This note changed on another device.')
    this.name = 'ConflictError'
    this.remoteModifiedTime = remoteModifiedTime
  }
}

export interface NoteStore {
  /** Folders and markdown files directly inside a folder. */
  listChildren(folderId: string): Promise<DriveItem[]>
  readNote(file: DriveItem): Promise<LoadedNote>
  /**
   * Overwrite a note. Throws ConflictError if the remote version is no longer
   * `baseVersion`, unless `force` is set.
   */
  saveNote(id: string, markdown: string, baseVersion: string, force?: boolean): Promise<SaveResult>
  /** Create a note; returns it with its content revision, ready for saves. */
  createNote(folderId: string, name: string, markdown: string): Promise<CreatedNote>
  createFolder(parentId: string, name: string): Promise<DriveItem>
  /** Move a note to the trash (Drive's, where it can be restored; the demo just drops it). */
  trashItem(id: string): Promise<void>
  /** Notes and folders deleted on their own (not just inside a deleted folder), newest first. */
  listTrash(): Promise<TrashedItem[]>
  /** Bring an item back from the trash, into the folder it was deleted from. */
  restoreItem(id: string): Promise<void>
  /**
   * Optional: when each item was last moved to the trash, by id, for items
   * listTrash gave no time. Missing ids are unknown.
   */
  trashTimes?(ids: string[]): Promise<Record<string, string>>
  /** Give a note or folder a new name, in the same folder. */
  renameItem(id: string, name: string): Promise<void>
  /** Move a note or folder from one folder to another. */
  moveItem(id: string, fromFolderId: string, toFolderId: string): Promise<void>
  /**
   * Optional: ids of notes whose text may contain `query`, from the backend's
   * own index. The app checks each candidate's text itself; without this it
   * reads every note.
   */
  findText?(query: string): Promise<string[]>
  /**
   * Store a file under the root folder at `path` (folder names, then the file
   * name), creating missing folders.
   */
  writeAttachment(rootId: string, path: string[], file: Blob): Promise<void>
  /** Store a file under the root folder at `path`, replacing the file already there. */
  putFile(rootId: string, path: string[], file: Blob): Promise<void>
  /** Read a file written by writeAttachment (or placed at that path). */
  readAttachment(rootId: string, path: string[]): Promise<Blob>
  /** Every file under the root's `dir` folder and its subfolders; empty if there is none. */
  listAttachments(rootId: string, dir: string): Promise<AttachmentFile[]>
}

export const isMarkdownName = (name: string) => /\.(md|markdown)$/i.test(name)

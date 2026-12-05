// The app talks to storage only through this interface. Google Drive and a
// folder on this computer implement it; a Firebase-backed metadata layer can wrap it later.

export type DriveItem = {
  id: string
  name: string
  isFolder: boolean
  createdTime?: string
  modifiedTime?: string
}

/** A note or folder in .trash; `parentId` is the folder it was deleted from. */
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

/** A past version of a note's content, from the store's own history. */
export type Revision = { id: string; modifiedTime?: string; size?: number }

export type SaveResult = { version: string; modifiedTime?: string }

export type CreatedNote = { item: DriveItem; version: string }

export class ConflictError extends Error {
  remoteModifiedTime?: string
  /** The stored note's version, when the check that found the conflict read it. */
  remoteVersion?: string
  constructor(remoteModifiedTime?: string, remoteVersion?: string) {
    super('This note changed on another device.')
    this.name = 'ConflictError'
    this.remoteModifiedTime = remoteModifiedTime
    this.remoteVersion = remoteVersion
  }
}

/** An error from a folder on this computer: never caused by being offline. */
export class LocalFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LocalFileError'
  }
}

export interface NoteStore {
  /** Folders and markdown files directly inside a folder. */
  listChildren(folderId: string): Promise<DriveItem[]>
  /**
   * Optional: what listChildren gives for every folder under the root (the
   * root included), keyed by folder id, in as few requests as the backend
   * allows. Without it the app lists folders one at a time.
   */
  listTree?(rootId: string): Promise<Record<string, DriveItem[]>>
  readNote(file: DriveItem): Promise<LoadedNote>
  /**
   * Optional: the note as stored, or null when it's deleted or directly in the
   * workspace's .trash, found by its id alone (no folder listing).
   */
  readLiveNote?(rootId: string, id: string): Promise<LoadedNote | null>
  /** Optional: only the note's text (one request), for reads that don't save. */
  readNoteText?(id: string): Promise<string>
  /** Optional: only the note's details, to see whether a copy already held is current. */
  readNoteMeta?(id: string): Promise<Omit<LoadedNote, 'markdown'>>
  /** Optional: whether the note still exists (not deleted, not directly in .trash), by its id alone. */
  isLive?(rootId: string, id: string): Promise<boolean>
  /**
   * Optional: the note's text and its details (version, name, time) as
   * separate requests, so the text can be shown before the details arrive.
   */
  readNoteParts?(file: DriveItem): { markdown: Promise<string>; meta: Promise<Omit<LoadedNote, 'markdown'>> }
  /**
   * Overwrite a note. Throws ConflictError if the remote version is no longer
   * `baseVersion`, unless `force` is set.
   */
  saveNote(id: string, markdown: string, baseVersion: string, force?: boolean): Promise<SaveResult>
  /** Create a note; returns it with its content revision, ready for saves. */
  createNote(folderId: string, name: string, markdown: string): Promise<CreatedNote>
  createFolder(parentId: string, name: string): Promise<DriveItem>
  /**
   * Move a note or folder from `parentId` into the workspace's .trash folder,
   * remembering where it came from and when.
   */
  trashItem(rootId: string, id: string, parentId: string): Promise<void>
  /** Notes and folders in the workspace's .trash folder, newest first. */
  listTrash(rootId: string): Promise<TrashedItem[]>
  /**
   * Bring an item back from .trash into the folder it was deleted from, or the
   * workspace's top level when that folder is gone. Resolves to the folder used.
   */
  restoreItem(rootId: string, item: TrashedItem): Promise<string>
  /**
   * Delete for good what went into .trash before `before` (an ISO time): to
   * Drive's own trash, or gone in the demo and a local folder. Resolves to how many went.
   */
  purgeTrash(rootId: string, before: string): Promise<number>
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
  /** Optional: a note's past versions, oldest first. Without it the app shows no history. */
  listRevisions?(id: string): Promise<Revision[]>
  /** The markdown of one of the note's past versions, by its id from listRevisions. */
  readRevision?(id: string, revisionId: string): Promise<string>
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
  /** Give the file at `path` a new name in the same folder; refuses to replace another file. */
  renameAttachment(rootId: string, path: string[], name: string): Promise<void>
  /** Remove the file at `path`: to the service's own trash where it has one, else for good. */
  deleteAttachment(rootId: string, path: string[]): Promise<void>
  /** Optional: the files directly in one folder of the app's own, by its path (no walk of the rest). */
  listFolderFiles?(rootId: string, path: string[]): Promise<AttachmentFile[]>
}

/** The folder, at the workspace's top level, that deleted notes and folders go to. */
export const TRASH_FOLDER = '.trash'

export const isMarkdownName = (name: string) => /\.(md|markdown)$/i.test(name)

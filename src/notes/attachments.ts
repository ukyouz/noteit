import { ATTACHMENTS_DIR, attachmentHref, isImageName, isViewableInTab, newAttachmentPath, parseAttachmentHref } from './attachmentPaths'
import { useSettings } from '../settings'
import { trackUpload, useApp } from '../state'
import { t } from '../i18n'

// Object URLs for attachments, by root folder and path. An upload seeds its
// entry from the local file, so it shows at once while it uploads.
const urls = new Map<string, Promise<string>>()
const cacheKey = (rootId: string, path: string[]) => `${rootId}:${path.join('/')}`

function rootId() {
  const id = useApp.getState().folder?.id
  if (!id) throw new Error(t('No notes folder is open.'))
  return id
}

/** Start uploading `file`; returns its link at once and a promise for the upload. */
export function uploadAttachment(file: File): { href: string; done: Promise<void> } {
  const root = rootId()
  const path = newAttachmentPath(file, useSettings.getState().attachmentsByMonth)
  const key = cacheKey(root, path)
  urls.set(key, Promise.resolve(URL.createObjectURL(file)))
  const done = useApp
    .getState()
    .store.writeAttachment(root, path, file)
    .catch((e: unknown) => {
      urls.delete(key)
      useApp.setState({ error: t("Couldn't upload “{name}”: {message}", { name: file.name, message: e instanceof Error ? e.message : String(e) }) })
      throw e
    })
  trackUpload(done)
  return { href: attachmentHref(path), done }
}

export type Attachment = {
  href: string
  name: string
  /** Subfolders inside attachments/, like "2026/12"; empty at the top. */
  folder: string
  isImage: boolean
  modifiedTime?: string
  size?: number
}

/** Everything uploaded so far, newest first. */
export async function listAttachments(): Promise<Attachment[]> {
  const files = await useApp.getState().store.listAttachments(rootId(), ATTACHMENTS_DIR)
  return files
    .map(({ path, modifiedTime, size }) => {
      const name = path[path.length - 1]
      return { href: attachmentHref(path), name, folder: path.slice(1, -1).join('/'), isImage: isImageName(name), modifiedTime, size }
    })
    .sort((a, b) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '') || b.href.localeCompare(a.href))
}

/** A URL the browser can show for an attachment link, loaded from storage once. */
export function attachmentUrl(href: string): Promise<string> {
  const path = parseAttachmentHref(href)
  if (!path) return Promise.resolve(href)
  const root = rootId()
  const key = cacheKey(root, path)
  let url = urls.get(key)
  if (!url) {
    url = useApp
      .getState()
      .store.readAttachment(root, path)
      .then((blob) => URL.createObjectURL(blob))
    url.catch(() => urls.delete(key)) // Let a later view try again.
    urls.set(key, url)
  }
  return url
}

/** Open an attached file in a new tab, or download it if a tab can't show it. */
export function openAttachment(href: string) {
  const path = parseAttachmentHref(href)
  if (!path) return
  const name = path[path.length - 1]
  // Open the tab now, while the click still counts, so it isn't blocked as a popup.
  const tab = isViewableInTab(name) ? window.open('', '_blank') : null
  attachmentUrl(href).then(
    (url) => {
      if (tab) {
        tab.location.href = url
        return
      }
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
    },
    (e: unknown) => {
      tab?.close()
      useApp.setState({ error: t("Couldn't open “{name}”: {message}", { name, message: e instanceof Error ? e.message : String(e) }) })
    },
  )
}

const fail = (what: string, name: string, e: unknown) =>
  useApp.setState({ error: t(what, { name, message: e instanceof Error ? e.message : String(e) }) })

/** Rename an attachment in its folder. Links to it in notes aren't changed. Resolves to whether it worked. */
export async function renameAttachment(href: string, name: string): Promise<boolean> {
  const path = parseAttachmentHref(href)
  if (!path) return false
  const root = rootId()
  try {
    await useApp.getState().store.renameAttachment(root, path, name)
    urls.delete(cacheKey(root, path))
    return true
  } catch (e) {
    fail("Couldn't rename “{name}”: {message}", path[path.length - 1], e)
    return false
  }
}

/** Delete attachments, one at a time. Links to them in notes aren't changed. Resolves to how many went. */
export async function deleteAttachments(hrefs: string[]): Promise<number> {
  const root = rootId()
  let deleted = 0
  for (const href of hrefs) {
    const path = parseAttachmentHref(href)
    if (!path) continue
    try {
      await useApp.getState().store.deleteAttachment(root, path)
      urls.delete(cacheKey(root, path))
      deleted++
    } catch (e) {
      fail("Couldn't delete “{name}”: {message}", path[path.length - 1], e)
    }
  }
  return deleted
}

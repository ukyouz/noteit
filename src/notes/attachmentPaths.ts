// Uploaded images and files live in one folder at the top of the notes folder.
// Notes link to them with root-relative paths like /attachments/2026/12/photo-3f9a1c.png,
// so a note can move between folders without breaking its links.

export const ATTACHMENTS_DIR = 'attachments'

/** Where a new upload goes: attachments/[YYYY/MM/]name-xxxxxx.ext. */
export function newAttachmentPath(file: File, byMonth: boolean, now = new Date()): string[] {
  const dot = file.name.lastIndexOf('.')
  const rawBase = dot > 0 ? file.name.slice(0, dot) : file.name
  const rawExt = dot > 0 ? file.name.slice(dot + 1) : (file.type.split('/')[1] ?? '')
  // Letters (any script), digits, "-" and "_" only, so the link needs no escaping in markdown.
  const base =
    rawBase
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'file'
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
  // Every note shares the folder; a short random suffix keeps names apart.
  const name = `${base}-${crypto.randomUUID().slice(0, 6)}.${ext}`
  const month = byMonth ? [String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0')] : []
  return [ATTACHMENTS_DIR, ...month, name]
}

export const attachmentHref = (path: string[]) => `/${path.join('/')}`

/**
 * The path a link or image source points to, if it is an attachment.
 * Accepts "/attachments/…" and Obsidian-style "attachments/…".
 */
export function parseAttachmentHref(href: string | null | undefined): string[] | null {
  if (!href) return null
  let decoded = href
  try {
    decoded = decodeURI(href)
  } catch {
    // Keep it as written.
  }
  const parts = decoded.replace(/^\//, '').split('/')
  if (parts[0] !== ATTACHMENTS_DIR || parts.length < 2) return null
  if (parts.some((p) => !p || p === '.' || p === '..')) return null
  return parts
}

/** Extensions a browser tab can show; anything else is downloaded instead. */
export const isViewableInTab = (name: string) =>
  /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|pdf|txt|md|json|csv|mp4|webm|mov|mp3|wav|ogg|m4a)$/i.test(name)

export const isImageName = (name: string) => /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i.test(name)

const FILE_TYPES: Array<[type: string, extensions: RegExp]> = [
  ['image', /^(png|jpe?g|gif|webp|svg|avif|bmp|ico|heic|tiff?)$/],
  ['video', /^(mp4|webm|mov|mkv|avi|m4v)$/],
  ['audio', /^(mp3|wav|ogg|m4a|flac|aac)$/],
  ['archive', /^(zip|rar|7z|tar|gz|tgz|bz2|xz)$/],
  ['sheet', /^(xlsx?|csv|tsv|ods|numbers)$/],
  ['code', /^(json|xml|ya?ml|toml|js|ts|py|sh|c|cpp|h|java|go|rs|rb)$/],
  ['text', /^(pdf|txt|md|docx?|rtf|odt|pages|pptx?|key|odp|epub)$/],
]

/**
 * Which icon a link gets in front: the kind of file for an attachment, or a
 * web address whose path ends in a known file extension; "link" for other web
 * addresses. Null for anything else.
 */
export function linkIconType(href: string | null | undefined): string | null {
  if (!href) return null
  const attachment = parseAttachmentHref(href)
  let name = attachment?.at(-1)
  let web = false
  if (!name) {
    try {
      const url = new URL(href)
      web = url.protocol === 'http:' || url.protocol === 'https:'
      // Not mailto: and the like, whose "a@b.c" isn't a file name.
      if (!web) return null
      name = url.pathname.split('/').at(-1)
    } catch {
      return null
    }
  }
  const dot = name?.lastIndexOf('.') ?? -1
  const ext = dot > 0 ? name!.slice(dot + 1).toLowerCase() : ''
  const known = FILE_TYPES.find(([, re]) => re.test(ext))?.[0]
  return known ?? (web ? 'link' : 'file')
}

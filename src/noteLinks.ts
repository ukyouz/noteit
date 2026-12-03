import { parseAttachmentHref } from './attachmentPaths'

/*
 * Links between notes are ordinary relative Markdown links, so other Markdown
 * tools can follow them, with the target note's storage id in the link title,
 * so noteit can still find the note after it is renamed or moved:
 *
 *   [Meeting notes](../work/meeting.md "id:1AbC…")
 *
 * Links to whole notes only. This file is pure: paths in, paths out.
 */

const NOTE_EXT = /\.(md|markdown)$/i
const ID_TITLE = /^id:(\S+)$/

/** The note id a link's title carries, if any. */
export const noteIdFromTitle = (title: string | null | undefined): string | null => title?.match(ID_TITLE)?.[1] ?? null

export const idTitle = (id: string) => `id:${id}`

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/**
 * The path a link points to, as segments relative to the linking note's
 * folder ("..", folder names, then the file name), if it is a link to a note:
 * no scheme, not an attachment, and a .md or .markdown file.
 */
export function parseNoteHref(href: string | null | undefined): string[] | null {
  if (!href) return null
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('/') || href.startsWith('#')) return null
  if (parseAttachmentHref(href)) return null
  const path = href.replace(/[?#].*$/, '')
  if (!NOTE_EXT.test(path)) return null
  const segs = path
    .split('/')
    .filter((s) => s !== '' && s !== '.')
    .map(decode)
  return segs.length ? segs : null
}

/** A link's segments applied to the folder it's written in; null if it climbs above the notes folder. */
export function resolveRelative(fromDir: string[], segs: string[]): string[] | null {
  const out = [...fromDir]
  for (const s of segs) {
    if (s === '..') {
      if (!out.length) return null
      out.pop()
    } else out.push(s)
  }
  return out
}

// Spaces, brackets and parentheses would end or confuse a Markdown link; "%" would read as an escape.
const encodeSeg = (s: string) =>
  s.replace(/[%\s()<>[\]]/g, (c) => (c === '(' || c === ')' ? `%${c.charCodeAt(0).toString(16).toUpperCase()}` : encodeURIComponent(c)))

/** The relative link from notes in folder `fromDir` to the note at `toPath` (folders, then its file name). */
export function relativeHref(fromDir: string[], toPath: string[]): string {
  let i = 0
  while (i < fromDir.length && i < toPath.length - 1 && fromDir[i] === toPath[i]) i++
  const parts = [...Array<string>(fromDir.length - i).fill('..'), ...toPath.slice(i)]
  return parts.map((p) => (p === '..' ? p : encodeSeg(p))).join('/')
}

/** A new address and title for a link, or null to leave it as it is. */
export type LinkMap = (href: string, title: string | null) => { href: string; title: string | null } | null

// An inline link's end: "](destination" and an optional "title", then ")".
const LINK_END = /\]\((<[^>\n]*>|[^\s()<>]+)(?:(\s+)(?:"([^"\n]*)"|'([^'\n]*)'))?\)/g

function rewriteText(text: string, map: LinkMap): string {
  return text.replace(LINK_END, (whole, dest: string, space: string | undefined, dq?: string, sq?: string) => {
    const href = dest.startsWith('<') ? dest.slice(1, -1) : dest
    const title = dq ?? sq ?? null
    const next = map(href, title)
    if (!next) return whole
    return `](${next.href}${next.title ? `${space ?? ' '}"${next.title.replace(/"/g, '\\"')}"` : ''})`
  })
}

/**
 * The markdown with each inline link passed through `map`, leaving code
 * (fenced blocks and `inline code`) and the rest of the text exactly as written.
 */
export function rewriteLinks(markdown: string, map: LinkMap): string {
  let fence: string | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/)?.[1]
      if (fence) {
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
        return line
      }
      if (marker) {
        fence = marker
        return line
      }
      // Odd pieces are inline code.
      return line
        .split(/(`+[^`]*`+)/)
        .map((piece, i) => (i % 2 ? piece : rewriteText(piece, map)))
        .join('')
    })
    .join('\n')
}

/** The note ids that links in the markdown carry. */
export function linkedNoteIds(markdown: string): string[] {
  const ids: string[] = []
  rewriteLinks(markdown, (href, title) => {
    const id = parseNoteHref(href) && noteIdFromTitle(title)
    if (id) ids.push(id)
    return null
  })
  return ids
}

const MARK = '\u0001'
const MAX_LINE = 160

/** A line of markdown as plain text: links as their text, block markers and emphasis dropped. */
function plainLine(line: string): string {
  const text = line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
    .replace(/(\*\*|__|~~|==|`)/g, '')
    .replace(/\\([\\`*_[\]{}()#+\-.!|~=<>])/g, '$1')
    .trim()
  return text.length > MAX_LINE ? `${text.slice(0, MAX_LINE - 1).trimEnd()}…` : text
}

/** The lines (as plain text) holding a link to note `id`, outside code. */
export function linesLinkingTo(markdown: string, id: string): string[] {
  const marked = rewriteLinks(markdown, (href, title) =>
    parseNoteHref(href) && noteIdFromTitle(title) === id ? { href: href + MARK, title } : null,
  )
  return marked
    .split('\n')
    .filter((line) => line.includes(MARK))
    .map((line) => plainLine(line.replaceAll(MARK, '')))
}

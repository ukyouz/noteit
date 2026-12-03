// A note's tags and other attributes live in YAML frontmatter at the top of its
// .md file, the way Obsidian and other Markdown tools keep them:
//
//   ---
//   tags: [book]
//   author: Ursula K. Le Guin
//   ---
//
// The editor only sees the text after it; the block is put back on save. Only
// the small part of YAML used here is read (plain, quoted and list values, and
// one level of nested keys); lines the app doesn't change are kept as written.

const FRONT = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)(?:[ \t]*\r?\n)*/

/** The frontmatter block as written (with its delimiters and the blank lines after it), and the rest. */
export function splitFrontmatter(markdown: string): { front: string; body: string } {
  const m = FRONT.exec(markdown)
  if (!m) return { front: '', body: markdown }
  return { front: m[0], body: markdown.slice(m[0].length) }
}

export type Value = string | string[] | Record<string, string | string[]>

/** Keys the app manages on tag notes and notes; never shown or used as fields. */
export const RESERVED_KEYS = ['tags', 'tag', 'fields', 'notes', 'title']

const inner = (front: string) => FRONT.exec(front)?.[1] ?? ''

/** A top-level key with its lines (the key's line and the indented ones under it), or other lines. */
type Block = { key: string | null; lines: string[] }

function blocks(front: string): Block[] {
  const out: Block[] = []
  const text = inner(front)
  if (!text) return out
  for (const line of text.split(/\r?\n/)) {
    const key = /^([^\s#:-][^:]*?)\s*:(?:\s|$)/.exec(line)?.[1] ?? null
    const last = out[out.length - 1]
    if (key === null && last && last.key !== null && /^\s+\S|^\s*$/.test(line)) last.lines.push(line)
    else out.push({ key, lines: [line] })
  }
  return out
}

function unquote(s: string): string {
  const t = s.trim()
  if (/^"(?:[^"\\]|\\.)*"$/.test(t)) {
    try {
      return JSON.parse(t) as string
    } catch {
      return t.slice(1, -1)
    }
  }
  if (/^'.*'$/.test(t)) return t.slice(1, -1).replace(/''/g, "'")
  return t.replace(/\s+#.*$/, '')
}

/** Items of a flow list's inside ("a, 'b, c', d"), quotes respected. */
function splitFlow(s: string): string[] {
  const items: string[] = []
  let cur = ''
  let quote: string | null = null
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quote) {
      cur += c
      if (c === '\\' && quote === '"') cur += s[++i] ?? ''
      else if (c === quote) quote = null
    } else if (c === '"' || c === "'") {
      quote = c
      cur += c
    } else if (c === ',') {
      items.push(cur)
      cur = ''
    } else cur += c
  }
  items.push(cur)
  return items.map(unquote).filter(Boolean)
}

function scalarOrList(raw: string): string | string[] {
  const t = raw.trim().replace(/\s+#[^\]]*$/, '')
  return /^\[.*\]$/.test(t) ? splitFlow(t.slice(1, -1)) : unquote(t)
}

function parseBlock(b: Block): Value {
  const head = b.lines[0].slice(b.lines[0].indexOf(':') + 1).trim()
  const rest = b.lines.slice(1).filter((l) => l.trim() && !l.trim().startsWith('#'))
  if (head || !rest.length) return scalarOrList(head)
  if (rest.every((l) => /^\s*-/.test(l))) return rest.map((l) => unquote(l.replace(/^\s*-\s*/, ''))).filter(Boolean)
  const map: Record<string, string | string[]> = {}
  for (const l of rest) {
    const kv = /^\s+([^:#]+?)\s*:\s*(.*)$/.exec(l)
    if (kv) map[unquote(kv[1])] = scalarOrList(kv[2])
  }
  return map
}

/** Every top-level key and its value. */
export function readEntries(front: string): Map<string, Value> {
  const out = new Map<string, Value>()
  for (const b of blocks(front)) if (b.key !== null) out.set(b.key, parseBlock(b))
  return out
}

const asList = (v: Value | undefined): string[] =>
  Array.isArray(v) ? v : typeof v === 'string' ? splitFlow(v) : []

/** The note's tags: `tags: [a, b]`, `tags: a, b`, or a `- a` list; a leading # is dropped. */
export function readTags(front: string): string[] {
  const e = readEntries(front)
  const list = asList(e.get('tags') ?? e.get('tag'))
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const t = raw.replace(/^#/, '').trim()
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase())
      out.push(t)
    }
  }
  return out
}

/** A tag note's list of the notes with its tag (their ids). */
export const readNoteIds = (front: string) => asList(readEntries(front).get('notes'))

export type FieldKind = 'text' | 'number' | 'date' | string[]
export type Fields = [name: string, kind: FieldKind][]

/** A tag note's fields: `name: text`, `name: number`, `name: date`, or `name: [a, b]` (a choice). */
export function readFields(front: string): Fields {
  const v = readEntries(front).get('fields')
  if (!v || typeof v !== 'object' || Array.isArray(v)) return []
  return Object.entries(v).map(([name, kind]) => [
    name,
    Array.isArray(kind) ? kind : kind.toLowerCase() === 'date' ? 'date' : kind.toLowerCase() === 'number' ? 'number' : 'text',
  ])
}

/** Attributes other than the managed keys, as text, for showing. */
export function readAttributes(front: string): [string, string][] {
  const out: [string, string][] = []
  for (const [k, v] of readEntries(front)) {
    if (RESERVED_KEYS.includes(k)) continue
    const text = typeof v === 'string' ? v : Array.isArray(v) ? v.join(', ') : ''
    if (text) out.push([k, text])
  }
  return out
}

/** A plain YAML scalar when that reads back the same, else a quoted one. */
function scalar(s: string, inList = false): string {
  // Numbers stay numbers, so other tools (Obsidian) read them as such.
  if (/^-?\d+(\.\d+)?$/.test(s)) return s
  const plain =
    s !== '' &&
    !/^[\s\-?:,[\]{}#&*!|>'"%@`]|\s$|: | #|^(true|false|null|yes|no|~)$/i.test(s) &&
    !(inList && /[,[\]{}]/.test(s)) &&
    !s.includes('\n')
  return plain ? s : JSON.stringify(s)
}

const flow = (items: string[]) => `[${items.map((i) => scalar(i, true)).join(', ')}]`

function render(key: string, v: Value): string[] {
  if (typeof v === 'string') return [`${key}: ${scalar(v)}`]
  if (Array.isArray(v)) return [`${key}: ${flow(v)}`]
  const entries = Object.entries(v)
  if (!entries.length) return [`${key}: {}`]
  return [`${key}:`, ...entries.map(([k, x]) => `  ${scalar(k)}: ${Array.isArray(x) ? flow(x) : scalar(x)}`)]
}

const isEmpty = (v: Value | null) => v === null || v === '' || (Array.isArray(v) && v.length === 0)

/**
 * The block with some top-level keys set (or removed, for null or empty),
 * other lines kept as written. Empty when nothing is left.
 */
export function setEntries(front: string, updates: Record<string, Value | null>): string {
  const bs = blocks(front)
  const done = new Set<string>()
  const out: string[] = []
  for (const b of bs) {
    if (b.key !== null && b.key in updates) {
      if (done.has(b.key)) continue
      done.add(b.key)
      const v = updates[b.key]
      if (!isEmpty(v)) out.push(...render(b.key, v as Value))
      continue
    }
    out.push(...b.lines)
  }
  for (const [k, v] of Object.entries(updates)) if (!done.has(k) && !isEmpty(v)) out.push(...render(k, v as Value))
  if (!out.some((l) => l.trim())) return ''
  // Keep the line break and blank lines that followed the block.
  const after = front ? (/---[ \t]*((?:\r?\n)?(?:[ \t]*\r?\n)*)$/.exec(front)?.[1] ?? '\n') : '\n'
  return `---\n${out.join('\n')}\n---${after || '\n'}`
}

/** The block with a top-level key renamed in place (no change when it isn't there). */
export function renameEntry(front: string, from: string, to: string): string {
  const e = readEntries(front)
  if (!e.has(from) || from === to) return front
  const bs = blocks(front)
  const lines = bs.flatMap((b) =>
    b.key === from ? [b.lines[0].replace(/^[^:]*:/, `${scalar(to)}:`), ...b.lines.slice(1)] : b.lines,
  )
  const after = /---[ \t]*((?:\r?\n)?(?:[ \t]*\r?\n)*)$/.exec(front)?.[1] ?? '\n'
  return `---\n${lines.join('\n')}\n---${after || '\n'}`
}

/** Change the frontmatter of a whole note's text. */
export function withFront(markdown: string, change: (front: string) => string): string {
  const { front, body } = splitFrontmatter(markdown)
  const next = change(front)
  return next === front ? markdown : next + body
}

/** Tag names Obsidian accepts: letters, numbers, _ - and /, not only digits. */
export function tagNameProblem(tag: string): string | null {
  if (!tag) return 'A tag can’t be empty.'
  if (!/^[\p{L}\p{N}_\-/]+$/u.test(tag)) return 'Tags can only have letters, numbers, “_”, “-” and “/” (no spaces).'
  if (/^[\p{N}/]+$/u.test(tag)) return 'A tag needs at least one letter.'
  if (/^\/|\/$|\/\//.test(tag)) return 'A tag can’t start or end with “/”.'
  return null
}

export const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

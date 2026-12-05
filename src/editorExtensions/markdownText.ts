/**
 * The toolbar's actions for the markdown text box (plaintext and side by side):
 * each writes the markdown the formatted editor would save. Changes go through
 * insertText, so the browser's own undo keeps working and React sees an input.
 */

import { useSplitFocus } from '../components/noteMenu'
import { useSettings } from '../settings'

/** The markdown text box, if it's showing. */
export const markdownBox = () => document.querySelector<HTMLTextAreaElement>('textarea[data-raw-markdown]')

/** Replace start..end with text, then select from selStart to selEnd (offsets into the new text). */
function replace(ta: HTMLTextAreaElement, start: number, end: number, text: string, selStart: number, selEnd: number) {
  ta.focus()
  ta.setSelectionRange(start, end)
  // An empty insertText does nothing; delete removes the range instead.
  if (text) document.execCommand('insertText', false, text)
  else if (start !== end) document.execCommand('delete')
  ta.setSelectionRange(start + selStart, start + selEnd)
}

/** Wrap the selection in before/after, or unwrap it when it's already wrapped. */
export function wrap(ta: HTMLTextAreaElement, before: string, after = before, placeholder = '') {
  const { selectionStart: s, selectionEnd: e, value } = ta
  const sel = value.slice(s, e)
  // Markers just outside the selection.
  if (value.slice(s - before.length, s) === before && value.slice(e, e + after.length) === after) {
    return replace(ta, s - before.length, e + after.length, sel, 0, sel.length)
  }
  // Markers inside the selection.
  if (sel.length >= before.length + after.length && sel.startsWith(before) && sel.endsWith(after)) {
    const inner = sel.slice(before.length, sel.length - after.length)
    return replace(ta, s, e, inner, 0, inner.length)
  }
  const inner = sel || placeholder
  replace(ta, s, e, before + inner + after, before.length, before.length + inner.length)
}

/** The whole lines the selection touches. */
function lines(ta: HTMLTextAreaElement) {
  const { selectionStart: s, value } = ta
  // A selection ending at a line's start doesn't take in that line.
  const e = ta.selectionEnd > s && value[ta.selectionEnd - 1] === '\n' ? ta.selectionEnd - 1 : ta.selectionEnd
  const start = value.lastIndexOf('\n', s - 1) + 1
  const nl = value.indexOf('\n', e)
  const end = nl === -1 ? value.length : nl
  return { start, end, text: value.slice(start, end).split('\n') }
}

/** Rewrite each selected line, keeping the lines selected. */
function mapLines(ta: HTMLTextAreaElement, fn: (line: string, i: number) => string) {
  const { start, end, text } = lines(ta)
  const next = text.map(fn).join('\n')
  replace(ta, start, end, next, 0, next.length)
}

const HEADING = /^#{1,6}\s+/
const LIST = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/

/** Set the selected lines' heading level, or make them normal text ('p'). */
export function setHeading(ta: HTMLTextAreaElement, level: 'p' | number) {
  mapLines(ta, (l) => (level === 'p' ? '' : '#'.repeat(level) + ' ') + l.replace(HEADING, ''))
}

export type ListKind = 'none' | 'bulletList' | 'orderedList' | 'taskList'
const MARKER: Record<Exclude<ListKind, 'none'>, (i: number) => string> = {
  bulletList: () => '- ',
  // Every item numbered 1.: markdown counts them, and lines can move without renumbering.
  orderedList: () => '1. ',
  taskList: () => '- [ ] ',
}

/** Make the selected lines a list of a kind (keeping their indent), or plain lines. */
export function setList(ta: HTMLTextAreaElement, kind: ListKind) {
  mapLines(ta, (l, i) => {
    const m = LIST.exec(l)
    const indent = m ? m[1] : (/^\s*/.exec(l)?.[0] ?? '')
    const rest = l.slice(m ? m[0].length : indent.length)
    return kind === 'none' ? indent + rest : indent + MARKER[kind](i) + rest
  })
}

/** The kind of list the cursor's line is in. */
export function listKind(ta: HTMLTextAreaElement): ListKind {
  const m = LIST.exec(lines(ta).text[0])
  if (!m) return 'none'
  const marker = m[0].trim()
  return /\[[ xX]\]$/.test(marker) ? 'taskList' : /^\d/.test(marker) ? 'orderedList' : 'bulletList'
}

/** The heading level of the cursor's line, or 'p'. */
export function headingLevel(ta: HTMLTextAreaElement) {
  const m = /^(#{1,6})\s/.exec(lines(ta).text[0])
  return m ? String(m[1].length) : 'p'
}

/** Quote the selected lines, or unquote them when all are quoted. */
export function toggleQuote(ta: HTMLTextAreaElement) {
  const all = lines(ta).text.every((l) => l.startsWith('>'))
  mapLines(ta, (l) => (all ? l.replace(/^> ?/, '') : '> ' + l))
}

/** Indent (two spaces, a nested list level) or outdent the selected lines. */
export function indent(ta: HTMLTextAreaElement, out: boolean) {
  mapLines(ta, (l) => (out ? l.replace(/^ {1,2}|^\t/, '') : '  ' + l))
}

/** Put a block on lines of its own around the selection, with blank lines around it. */
function block(ta: HTMLTextAreaElement, before: string, after: string, placeholder: string) {
  const { start, end, text } = lines(ta)
  const body = text.join('\n')
  const inner = body.trim() ? body : placeholder
  const pre = start > 0 && ta.value[start - 2] !== '\n' ? '\n' : ''
  const next = `${pre}${before}\n${inner}\n${after}`
  const at = pre.length + before.length + 1
  replace(ta, start, end, next, at, at + inner.length)
}

export const codeBlock = (ta: HTMLTextAreaElement) => block(ta, '```', '```', 'code')
export const details = (ta: HTMLTextAreaElement) => block(ta, '<details>\n<summary>Details</summary>\n', '\n</details>', 'Text')

/** A link around the selection, with its address selected to type over. */
export function link(ta: HTMLTextAreaElement) {
  const { selectionStart: s, selectionEnd: e, value } = ta
  const label = value.slice(s, e) || 'link'
  const text = `[${label}](url)`
  replace(ta, s, e, text, label.length + 3, label.length + 6)
}

/** A 3×3 table (header row included) after the cursor's line. */
export function table(ta: HTMLTextAreaElement) {
  const { end } = lines(ta)
  const row = '|  |  |  |'
  const text = `\n\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n${row}\n${row}\n`
  replace(ta, end, end, text, 4, 12)
}

/** The text box the toolbar applies to: plaintext mode, or side by side while the preview isn't focused. */
export function textTarget(): HTMLTextAreaElement | null {
  const ta = markdownBox()
  if (!ta) return null
  return useSettings.getState().sideBySide && useSplitFocus.getState().preview ? null : ta
}

/** Put text after the selection (keeping what's selected), with the cursor after it. */
export function insertAtCursor(ta: HTMLTextAreaElement, text: string) {
  const e = ta.selectionEnd
  const pad = e > 0 && !/\s/.test(ta.value[e - 1]) ? ' ' : ''
  replace(ta, e, e, pad + text, pad.length + text.length, pad.length + text.length)
}

/** Markdown for attachments: images as ![name](href), other files as [name](href). */
export function attachmentsMarkdown(items: Array<{ href: string; name: string; isImage: boolean }>) {
  const url = (href: string) => (/[\s()<>]/.test(href) ? `<${href}>` : href)
  return items.map(({ href, name, isImage }) => `${isImage ? '!' : ''}[${name.replace(/[[\]]/g, '\\$&')}](${url(href)})`).join(' ')
}

import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/* Find and replace in the rich editor: matches are found within each text
   block (so a match can span bold/italic text but not two paragraphs) and
   shown as decorations. FindBar draws the controls. */

export type SearchOptions = { query: string; caseSensitive: boolean; regex: boolean; wholeWord: boolean }
export type Match = { from: number; to: number }
type SearchState = SearchOptions & { matches: Match[]; current: number; error: boolean; deco: DecorationSet }

export const searchKey = new PluginKey<SearchState>('searchReplace')

const empty: SearchOptions = { query: '', caseSensitive: false, regex: false, wholeWord: false }

function buildRegex(o: SearchOptions): RegExp | null {
  if (!o.query) return null
  let source = o.regex ? o.query : o.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (o.wholeWord) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`
  return new RegExp(source, `gu${o.caseSensitive ? '' : 'i'}`)
}

function findMatches(doc: PMNode, re: RegExp): Match[] {
  const out: Match[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    // The block's text, with each non-text inline node (an image, a hard break) as one placeholder char.
    let text = ''
    const starts: number[] = [] // doc position of each char
    node.forEach((child, offset) => {
      const at = pos + 1 + offset
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) starts.push(at + i)
        text += child.text
      } else {
        starts.push(at)
        text += '￼'
      }
    })
    starts.push(pos + 1 + node.content.size)
    re.lastIndex = 0
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[0].length === 0) {
        re.lastIndex++ // Skip empty matches (e.g. "a*").
        continue
      }
      out.push({ from: starts[m.index], to: starts[m.index + m[0].length] })
    }
    return false
  })
  return out
}

function decorate(doc: PMNode, matches: Match[], current: number) {
  return DecorationSet.create(
    doc,
    matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? 'search-match search-match-current' : 'search-match' })),
  )
}

/** The match at or after `pos`, wrapping to the first. */
function indexFrom(matches: Match[], pos: number) {
  const i = matches.findIndex((m) => m.from >= pos)
  return i < 0 ? 0 : i
}

function compute(o: SearchOptions, doc: PMNode, near: number): SearchState {
  let re: RegExp | null = null
  let error = false
  try {
    re = buildRegex(o)
  } catch {
    error = true
  }
  const matches = re ? findMatches(doc, re) : []
  const current = matches.length ? indexFrom(matches, near) : -1
  return { ...o, matches, current, error, deco: decorate(doc, matches, current) }
}

type Meta = { options: SearchOptions } | { current: number }

export const SearchReplace = Extension.create({
  name: 'searchReplace',
  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: (_, state) => compute(empty, state.doc, 0),
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(searchKey) as Meta | undefined
            if (meta && 'options' in meta) return compute(meta.options, state.doc, state.selection.from)
            if (meta && 'current' in meta) return { ...value, current: meta.current, deco: decorate(state.doc, value.matches, meta.current) }
            if (!tr.docChanged || !value.query) return value
            // Keep the current match near where it was.
            const was = value.matches[value.current]
            return compute(value, state.doc, was ? tr.mapping.map(was.from) : state.selection.from)
          },
        },
        props: { decorations: (state) => searchKey.getState(state)?.deco },
      }),
    ]
  },
})

export const searchState = (state: EditorState) => searchKey.getState(state)!

export function setSearch(view: EditorView, options: SearchOptions) {
  view.dispatch(view.state.tr.setMeta(searchKey, { options } satisfies Meta))
}

function scrollTo(view: EditorView, tr: Transaction, m: Match) {
  // Selecting the match shows it, and leaves the cursor there when the bar closes.
  tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView()
  view.dispatch(tr)
  // scrollIntoView only brings it to the edge; centre it instead.
  const dom = view.domAtPos(m.from).node
  const el = dom instanceof Element ? dom : dom.parentElement
  el?.scrollIntoView({ block: 'center', inline: 'nearest' })
}

/** Move to the next (1) or previous (-1) match. */
export function step(view: EditorView, dir: 1 | -1) {
  const s = searchState(view.state)
  if (!s.matches.length) return
  const n = s.matches.length
  const current = (s.current + dir + n) % n
  scrollTo(view, view.state.tr.setMeta(searchKey, { current } satisfies Meta), s.matches[current])
}

/** Show the current match without moving to another. */
export function reveal(view: EditorView) {
  const s = searchState(view.state)
  const m = s.matches[s.current]
  if (m) scrollTo(view, view.state.tr, m)
}

/** The replacement text for a match: with regex on, $1, $& and the like are expanded. */
function replacementFor(state: SearchState, doc: PMNode, m: Match, replace: string) {
  if (!state.regex) return replace
  const re = buildRegex({ ...state, wholeWord: false })!
  const text = doc.textBetween(m.from, m.to, undefined, '￼')
  return text.replace(new RegExp(`^(?:${re.source})$`, re.flags.replace('g', '')), replace)
}

/** Replace the current match, then move to the next. */
export function replaceCurrent(view: EditorView, replace: string) {
  const s = searchState(view.state)
  const m = s.matches[s.current]
  if (!m) return
  const tr = view.state.tr
  const text = replacementFor(s, view.state.doc, m, replace)
  if (text) tr.insertText(text, m.from, m.to)
  else tr.delete(m.from, m.to)
  view.dispatch(tr)
  // The doc change recomputed matches from the old one's place: the next match.
  reveal(view)
}

/** Replace every match as one undo step; returns how many were replaced. */
export function replaceAll(view: EditorView, replace: string) {
  const s = searchState(view.state)
  if (!s.matches.length) return 0
  const tr = view.state.tr
  // From the end, so earlier positions stay valid.
  for (const m of [...s.matches].reverse()) {
    const text = replacementFor(s, view.state.doc, m, replace)
    if (text) tr.insertText(text, m.from, m.to)
    else tr.delete(m.from, m.to)
  }
  view.dispatch(tr)
  return s.matches.length
}

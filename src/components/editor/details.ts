import { t } from '../../i18n'
import { Details, DetailsContent, DetailsSummary as BaseSummary } from '@tiptap/extension-details'
import { TextSelection } from '@tiptap/pm/state'

/**
 * Collapsible sections. Markdown has no syntax for them, but GitHub's
 * <details><summary> HTML is valid markdown, so they're saved as that:
 *
 *   <details open>
 *   <summary>Title</summary>
 *
 *   Body, any markdown.
 *
 *   </details>
 */
type Helpers = {
  parseChildren: (t: unknown[]) => unknown[]
  parseInline: (t: unknown[]) => unknown[]
  renderChildren: (n: unknown, sep?: string) => string
}
type Lexer = { blockTokens: (s: string) => unknown[]; inlineTokens: (s: string) => unknown[] }

// <details>, optional <summary>, body up to the matching </details>.
const pattern = /^<details(\s[^>]*)?>[ \t]*\n?(?:[ \t]*<summary>([\s\S]*?)<\/summary>[ \t]*\n?)?([\s\S]*?)\n?<\/details>[ \t]*(?:\n|$)/i

export const DetailsMd = Details.extend({
  markdownTokenizer: {
    name: 'details',
    level: 'block' as const,
    start: (src: string) => src.search(/<details[\s>]/i),
    tokenize(src: string, _tokens: unknown, lexer: Lexer) {
      const match = pattern.exec(src)
      if (!match) return undefined
      const [raw, attrs = '', summary = '', body] = match
      return {
        type: 'details',
        raw,
        open: /\sopen(\s|=|$)/i.test(` ${attrs}`),
        summary: lexer.inlineTokens(summary.trim()),
        tokens: lexer.blockTokens(body.trim() ? body.trim() + '\n' : ''),
      }
    },
  },
  parseMarkdown(token: { open?: boolean; summary?: unknown[]; tokens?: unknown[] }, h: Helpers) {
    const body = h.parseChildren(token.tokens || [])
    return {
      type: 'details',
      attrs: { open: !!token.open },
      content: [
        { type: 'detailsSummary', content: h.parseInline(token.summary || []) },
        { type: 'detailsContent', content: body.length ? body : [{ type: 'paragraph' }] },
      ],
    }
  },
  renderMarkdown(node: { attrs?: { open?: boolean }; content?: unknown[] }, h: Helpers) {
    const [summary, body] = (node.content || []) as unknown[]
    const title = summary ? h.renderChildren(summary) : ''
    const inner = body ? h.renderChildren((body as { content?: unknown[] }).content || [], '\n\n') : ''
    return `<details${node.attrs?.open ? ' open' : ''}>\n<summary>${title}</summary>\n\n${inner}\n\n</details>`
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  },
} as any).configure({
  persist: true,
  openWithoutDelay: true,
  // a filled triangle icon; CSS turns it when open.
  renderToggleButton: ({ element, isOpen }) => {
    if (!element.firstChild) {
      element.innerHTML =
        '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5.5 4v16l13-8z"/></svg>'
    }
    element.setAttribute('aria-label', isOpen ? t('Collapse section') : t('Expand section'))
  },
})

/** Enter in the title opens the section and moves into its body. */
export const DetailsSummary = BaseSummary.extend({
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { state, view } = editor
        const { $from, empty } = state.selection
        if (!empty || $from.parent.type.name !== 'detailsSummary') return false
        const summaryEnd = $from.after()
        const detailsPos = $from.before($from.depth - 1)
        const details = state.doc.nodeAt(detailsPos)
        if (!details) return false
        // Two steps: a selection set in the same transaction as the opening is reset.
        if (!details.attrs.open) view.dispatch(state.tr.setNodeMarkup(detailsPos, undefined, { ...details.attrs, open: true }))
        // Start of the body's first block: past the content node's opening.
        const next = view.state
        view.dispatch(next.tr.setSelection(TextSelection.near(next.doc.resolve(summaryEnd + 2))).scrollIntoView())
        return true
      },
    }
  },
})

export { DetailsContent }

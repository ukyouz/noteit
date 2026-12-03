import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'

/**
 * Markdown has no syntax for these, but inline <sub>/<sup> HTML is valid
 * markdown (GitHub renders it), so they're saved as those tags.
 */
function htmlTagMarkdown(name: string, tag: string) {
  const open = `<${tag}>`
  const pattern = new RegExp(`^<${tag}>([\\s\\S]+?)</${tag}>`, 'i')
  return {
    parseMarkdown(token: { tokens?: unknown[] }, helpers: { applyMark: (n: string, c: unknown) => unknown; parseInline: (t: unknown[]) => unknown }) {
      return helpers.applyMark(name, helpers.parseInline(token.tokens || []))
    },
    renderMarkdown(node: unknown, helpers: { renderChildren: (n: unknown) => string }) {
      return `<${tag}>${helpers.renderChildren(node)}</${tag}>`
    },
    markdownTokenizer: {
      name,
      level: 'inline' as const,
      start: (src: string) => src.toLowerCase().indexOf(open),
      tokenize(src: string, _tokens: unknown, lexer: { inlineTokens: (s: string) => unknown[] }) {
        const match = pattern.exec(src)
        if (!match) return undefined
        return { type: name, raw: match[0], text: match[1], tokens: lexer.inlineTokens(match[1]) }
      },
    },
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SubscriptMd = Subscript.extend(htmlTagMarkdown('subscript', 'sub') as any)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SuperscriptMd = Superscript.extend(htmlTagMarkdown('superscript', 'sup') as any)

import { Extension, InputRule } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

/**
 * Notion's block shortcuts, typed at the start of an empty line:
 *   "> " turns the line into a foldable section, its text the title (the
 *   editor's own rule would make a quote),
 *   '" ' makes a quote.
 * Higher priority than the built-in rules, so "> " reaches this one first.
 */
export const BlockShortcuts = Extension.create({
  name: 'blockShortcuts',
  priority: 1000,
  addInputRules() {
    return [
      // The line becomes the section's title (its text kept), with an empty body, open.
      new InputRule({
        find: /^\s*>\s$/,
        handler: ({ state, range }) => {
          const { schema, tr } = state
          const $from = state.doc.resolve(range.from)
          const line = $from.parent
          if (line.type !== schema.nodes.paragraph) return null
          const title = line.content.cut(range.to - $from.start())
          const details = schema.nodes.details.create({ open: true }, [
            schema.nodes.detailsSummary.create(null, title),
            schema.nodes.detailsContent.create(null, schema.nodes.paragraph.create()),
          ])
          const start = $from.before()
          tr.replaceWith(start, $from.after(), details)
          // The cursor stays at the start of the title, where it was typed.
          tr.setSelection(TextSelection.create(tr.doc, start + 2))
        },
      }),
      new InputRule({
        find: /^\s*["“”]\s$/,
        handler: ({ range, chain }) => {
          chain().deleteRange(range).wrapIn('blockquote').run()
        },
      }),
    ]
  },
})

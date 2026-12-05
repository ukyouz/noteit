import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

/** A pasted web or mail address, alone: http(s)://… or mailto:…, no spaces. */
const ADDRESS = /^(https?:\/\/|mailto:)\S+$/i

/**
 * Pasting an address over selected text links that text instead of
 * replacing it, in table cells (cell selections included) too.
 */
export const PasteLinkOnSelection = Extension.create({
  name: 'pasteLinkOnSelection',
  // Ahead of Link's own paste handling and of file attachments.
  priority: 1200,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('pasteLinkOnSelection'),
        props: {
          handlePaste: (view, event) => {
            const { state } = view
            if (!view.editable || state.selection.empty) return false
            const text = event.clipboardData?.getData('text/plain').trim() ?? ''
            if (!ADDRESS.test(text)) return false
            const link = state.schema.marks.link
            if (!link) return false
            const tr = state.tr
            // A cell selection has a range per cell.
            for (const { $from, $to } of state.selection.ranges) {
              tr.removeMark($from.pos, $to.pos, link)
              tr.addMark($from.pos, $to.pos, link.create({ href: text }))
            }
            if (!tr.docChanged) return false
            view.dispatch(tr.scrollIntoView())
            return true
          },
        },
      }),
    ]
  },
})

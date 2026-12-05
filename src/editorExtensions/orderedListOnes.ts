import { ListItem } from '@tiptap/extension-list'

/**
 * List items saved with every ordered item numbered the same (1. 1. 1., or the
 * list's own start): markdown counts them, and items can move without renumbering.
 */
export const ListItemSameNumber = ListItem.extend({
  renderMarkdown(node, h, ctx) {
    return this.parent!(node, h, ctx && { ...ctx, index: 0 })
  },
})

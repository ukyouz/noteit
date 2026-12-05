import { Extension } from '@tiptap/core'

/**
 * Tab and Shift+Tab where nothing else uses them. Lists indent and outdent
 * items, code blocks add or remove 4 spaces, and tables move between cells;
 * those run first. Anywhere else the keys do nothing, rather than moving focus
 * out of the note mid-sentence. (Spaces wouldn't help there: markdown collapses
 * them, or turns a line that starts with 4 into code.)
 */
export const TabKeys = Extension.create({
  name: 'tabKeys',
  priority: 1,
  addKeyboardShortcuts() {
    return {
      Tab: () => this.editor.isEditable,
      'Shift-Tab': () => this.editor.isEditable,
    }
  },
})

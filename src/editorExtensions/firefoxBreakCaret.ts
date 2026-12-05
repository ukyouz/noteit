import { Extension, type Editor, type KeyboardShortcutCommand } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'

const isFirefox = typeof navigator !== 'undefined' && /Firefox\//.test(navigator.userAgent)

/*
 * Firefox ties a cursor at the start of a line that follows a line break
 * (<br>) to the line the break ends. So after Shift-Enter the cursor can be
 * drawn at the end of the old line, and Up from there skips the line above,
 * though typed text does land on the new line. ProseMirror itself knows
 * where the cursor is, so these work from its positions instead.
 */

/** Just after inserting a break: put the DOM cursor before the <br> and let Firefox step over it, which ties it to the new line. */
function caretOntoNewLine() {
  requestAnimationFrame(() => {
    const sel = document.getSelection()
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return
    const { focusNode: node, focusOffset: offset } = sel
    if (!node || offset === 0 || node.childNodes[offset - 1]?.nodeName !== 'BR') return
    sel.collapse(node, offset - 1)
    sel.modify('move', 'forward', 'character')
  })
}

/** Up (Shift-Up to extend) from the start of a line after a break: to the same spot on the line just above. */
function upFromLineAfterBreak(editor: Editor, extend: boolean) {
  const { view, state } = editor
  const sel = state.selection
  if (!(sel instanceof TextSelection) || (!extend && !sel.empty)) return false
  if (sel.$head.nodeBefore?.type.name !== 'hardBreak') return false
  const at = view.coordsAtPos(sel.head)
  const hit = view.posAtCoords({ left: at.left, top: at.top - (at.bottom - at.top) / 2 })
  if (!hit || hit.pos >= sel.head) return false
  const next = extend ? TextSelection.create(state.doc, sel.anchor, hit.pos) : TextSelection.create(state.doc, hit.pos)
  view.dispatch(state.tr.setSelection(next).scrollIntoView())
  return true
}

export const FirefoxBreakCaret = Extension.create({
  name: 'firefoxBreakCaret',
  // Ahead of HardBreak's own Shift-Enter / Mod-Enter, so this runs instead of it.
  priority: 1000,
  addKeyboardShortcuts(): Record<string, KeyboardShortcutCommand> {
    if (!isFirefox) return {}
    const hardBreak = () => {
      if (!this.editor.commands.setHardBreak()) return false
      caretOntoNewLine()
      return true
    }
    return {
      'Shift-Enter': hardBreak,
      'Mod-Enter': hardBreak,
      ArrowUp: ({ editor }) => upFromLineAfterBreak(editor, false),
      'Shift-ArrowUp': ({ editor }) => upFromLineAfterBreak(editor, true),
    }
  },
})

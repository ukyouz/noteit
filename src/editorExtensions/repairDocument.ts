import type { Editor } from '@tiptap/core'

const isValid = (editor: Editor) => {
  try {
    editor.state.doc.check()
    return true
  } catch {
    return false
  }
}

/**
 * Markdown is turned into a document without checking it against the schema,
 * and some markdown gives a structure the schema doesn't allow: an image on
 * a line of its own lands straight in the document (or a quote) instead of
 * in a paragraph. Every edit near such a node throws, so typed or pasted
 * text vanishes. Load the content again through paths that fit it to the
 * schema: as JSON (which keeps every attribute), then, if that isn't enough,
 * as HTML (which always fits). Neither changes the markdown it saves as.
 */
export function repairDocument(editor: Editor) {
  if (isValid(editor)) return
  // A plugin that adds a paragraph after the last node (like the trailing node) throws
  // on a document that still ends in a misplaced node, which the JSON pass can leave
  // (a lone image as the last line, say). Then the HTML pass is the one that fits it.
  try {
    editor.commands.setContent(editor.getJSON(), { emitUpdate: false })
  } catch {
    // Fall through to HTML.
  }
  if (isValid(editor)) return
  editor.commands.setContent(editor.getHTML(), { emitUpdate: false })
  if (!isValid(editor)) console.warn('The note has content the editor could not fit to its schema; edits may fail.')
}

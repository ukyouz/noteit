import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { common, createLowlight } from 'lowlight'
import { CodeBlockView } from './CodeBlockView'

// The ~35 common highlight.js languages. Blocks without a language, or with
// one it doesn't know, stay plain rather than being guessed at.
const lowlight = createLowlight(common)
lowlight.registerAlias({ typescript: ['tsx'] })
lowlight.highlightAuto = (value) => lowlight.highlight('plaintext', value)

/** Code blocks with syntax highlighting and a language picker. */
export const CodeBlockWithLanguage = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
}).configure({ lowlight, defaultLanguage: 'plaintext', enableTabIndentation: true, tabSize: 4 })

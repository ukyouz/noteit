import { Node, type Editor } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { CloudUpload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { insertFiles } from '../../editorExtensions/imageExtension'
import { useT } from '../../i18n'

/* A dropzone block, put in by the toolbar's "Add" button: click to pick files
   or drop them on it, and it turns into the images. Never saved to markdown. */

function ImageUploadView({ editor, getPos, deleteNode }: ReactNodeViewProps) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const use = (files: File[]) => {
    const pos = getPos()
    if (!files.length || pos === undefined) return
    deleteNode()
    insertFiles(editor, files, pos)
  }

  return (
    <NodeViewWrapper className="my-2" contentEditable={false} data-drag-handle>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          use([...e.dataTransfer.files])
        }}
        className={`relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${over ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/40' : 'border-neutral-300 bg-neutral-50 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800'}`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-neutral-500 shadow-sm dark:bg-neutral-800 dark:text-neutral-300">
          <CloudUpload size={22} />
        </span>
        <span className="text-sm text-neutral-700 dark:text-neutral-200">
          <span className="font-medium text-blue-600 underline dark:text-blue-400">{t('Click to upload')}</span> {t('or drag and drop')}
        </span>
        <span className="text-xs text-neutral-500">{t('Images or any file')}</span>
        <button
          type="button"
          title={t('Remove')}
          aria-label={t('Remove')}
          onClick={(e) => {
            e.stopPropagation()
            deleteNode()
          }}
          className="absolute top-2 right-2 rounded-md p-1 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-neutral-700"
        >
          <X size={14} />
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => use([...(e.target.files ?? [])])}
        />
      </div>
    </NodeViewWrapper>
  )
}

export const ImageUpload = Node.create({
  name: 'imageUpload',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-type="image-upload"]' }],
  renderHTML: () => ['div', { 'data-type': 'image-upload' }],
  renderMarkdown: () => '',
  addNodeView() {
    return ReactNodeViewRenderer(ImageUploadView)
  },
})

/** Put a dropzone where the cursor is. */
export const insertImageUpload = (editor: Editor) =>
  editor.chain().focus().insertContent({ type: 'imageUpload' }).run()

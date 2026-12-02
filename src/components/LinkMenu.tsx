import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { ExternalLink, Unlink } from 'lucide-react'
import { useState } from 'react'
import { parseAttachmentHref } from '../attachmentPaths'
import { openAttachment } from '../attachments'

/* In edit mode a click on a link only puts the cursor in it; this popup shows
   its address to change in place, with buttons to open or remove it. */

/** The DOM element of the link around the cursor, to place the popup under it. */
function linkAt(editor: Editor): HTMLElement | null {
  const { node } = editor.view.domAtPos(editor.state.selection.from)
  const el = node instanceof HTMLElement ? node : node.parentElement
  return el?.closest('a') ?? null
}

function openLink(href: string) {
  if (parseAttachmentHref(href)) openAttachment(href)
  else window.open(href, '_blank', 'noopener,noreferrer')
}

const button =
  'shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800'

export function LinkMenu({ editor }: { editor: Editor }) {
  const href = useEditorState({
    editor,
    selector: ({ editor }) => (editor.isActive('link') ? ((editor.getAttributes('link').href as string) ?? '') : null),
  })
  // The URL being typed, and the link it is for: moving to another link (or
  // out of one) drops an unfinished edit.
  const [edit, setEdit] = useState<{ of: string; text: string } | null>(null)
  const draft = edit && edit.of === href ? edit.text : null
  const setDraft = (text: string | null) => setEdit(text === null || href === null ? null : { of: href, text })

  const apply = () => {
    const value = draft?.trim()
    setDraft(null)
    if (value) editor.chain().focus().extendMarkRange('link').setLink({ href: value }).run()
    else editor.commands.focus()
  }

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="linkMenu"
      // Only with the cursor in a link: a selection gets the formatting menu.
      shouldShow={({ editor, state }) => editor.isEditable && state.selection.empty && editor.isActive('link')}
      getReferencedVirtualElement={() => {
        const a = linkAt(editor)
        return a ? { getBoundingClientRect: () => a.getBoundingClientRect() } : null
      }}
      options={{ placement: 'bottom-start', offset: 6, flip: true }}
      className="flex max-w-sm items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {/* The address, editable in place: Enter applies it, Escape puts it back. */}
      <form
        className="min-w-0 flex-1"
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
      >
        <input
          aria-label="Link URL"
          title={href ?? undefined}
          value={draft ?? href ?? ''}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            setDraft(null)
            editor.commands.focus()
          }}
          className="w-64 rounded-md bg-neutral-100 px-2 py-1 text-neutral-800 outline-none focus:ring-1 focus:ring-neutral-300 dark:bg-neutral-800 dark:text-neutral-100 dark:focus:ring-neutral-600"
        />
      </form>
      <button type="button" title="Open link" aria-label="Open link" onMouseDown={(e) => e.preventDefault()} onClick={() => href && openLink(href)} className={button}>
        <ExternalLink size={16} />
      </button>
      <button
        type="button"
        title="Remove link"
        aria-label="Remove link"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().extendMarkRange('link').unsetLink().run()}
        className={button}
      >
        <Unlink size={16} />
      </button>
    </BubbleMenu>
  )
}

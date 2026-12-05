import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { ExternalLink, Unlink } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseAttachmentHref } from '../../notes/attachmentPaths'
import { openAttachment } from '../../notes/attachments'
import { openNoteLink } from '../../notes/noteLinking'
import { closeLinkRequest, useLinkRequest } from '../../editorExtensions/linkRequest'
import { useT } from '../../i18n'

/* In edit mode a click on a link only puts the cursor in it; this popup shows
   its address to change in place, with buttons to open or remove it. The Link
   button opens the same popup to add a link to the selected text, or to put
   an address in at the cursor. (Links to other notes come from typing "[[";
   see noteSuggest. Open follows them here too.) */

/** The DOM element of the link around the cursor, to place the popup under it. */
function linkAt(editor: Editor): HTMLElement | null {
  const { node } = editor.view.domAtPos(editor.state.selection.from)
  const el = node instanceof HTMLElement ? node : node.parentElement
  return el?.closest('a') ?? null
}

function openLink(href: string, title: string | null) {
  if (parseAttachmentHref(href)) openAttachment(href)
  else if (!openNoteLink(href, title)) window.open(href, '_blank', 'noopener,noreferrer')
}

const button =
  'shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800'

export function LinkMenu({ editor }: { editor: Editor }) {
  const t = useT()
  const cursorHref = useEditorState({
    editor,
    selector: ({ editor }) => (editor.isActive('link') ? ((editor.getAttributes('link').href as string) ?? '') : null),
  })
  const cursorTitle = useEditorState({
    editor,
    selector: ({ editor }) => (editor.isActive('link') ? ((editor.getAttributes('link').title as string | null) ?? null) : null),
  })
  const request = useLinkRequest((s) => (s.request?.editor === editor ? s.request : null))
  const href = request ? request.href : cursorHref
  const title = request ? request.title : cursorTitle
  // The URL being typed, and the link it is for: moving to another link (or
  // out of one) drops an unfinished edit.
  const [edit, setEdit] = useState<{ of: string | null; text: string } | null>(null)
  const draft = edit && edit.of === href ? edit.text : null
  const setDraft = (text: string | null) => setEdit(text === null || href === null ? null : { of: href, text })
  const input = useRef<HTMLInputElement>(null)

  // Opened from the Link button: type the address straight away.
  useEffect(() => {
    if (!request) return
    input.current?.focus()
    input.current?.select()
  }, [request])

  // Back in the note (a click in it, say) without applying: drop the request.
  useEffect(() => {
    const onFocus = () => {
      if (useLinkRequest.getState().request?.editor === editor) closeLinkRequest()
    }
    editor.on('focus', onFocus)
    return () => {
      editor.off('focus', onFocus)
    }
  }, [editor])

  const close = () => {
    setDraft(null)
    const wasRequest = !!useLinkRequest.getState().request
    closeLinkRequest()
    if (wasRequest) editor.view.dispatch(editor.state.tr.setMeta('linkMenu', 'hide'))
  }

  const apply = () => {
    const value = (draft ?? href ?? '').trim()
    // A changed address may point somewhere else: a note link's id no longer applies.
    const linkTitle = value === href ? title : null
    const req = useLinkRequest.getState().request
    close()
    if (!value) {
      editor.commands.focus()
      return
    }
    const attrs = { href: value, title: linkTitle }
    if (!req) {
      editor.chain().focus().extendMarkRange('link').setLink(attrs).run()
    } else if (req.from === req.to) {
      // Nothing selected: the address goes in as its own link text.
      editor
        .chain()
        .focus()
        .insertContentAt(req.from, { type: 'text', text: value, marks: [{ type: 'link', attrs }] })
        .run()
    } else {
      editor.chain().focus().setTextSelection({ from: req.from, to: req.to }).setLink(attrs).run()
    }
  }

  const remove = () => {
    const req = useLinkRequest.getState().request
    close()
    const chain = editor.chain().focus()
    if (req) chain.setTextSelection({ from: req.from, to: req.to })
    chain.extendMarkRange('link').unsetLink().run()
  }

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="linkMenu"
      // With the cursor in a link (a selection gets the formatting menu), or
      // when opened from the Link button.
      shouldShow={({ editor, state }) =>
        editor.isEditable &&
        (useLinkRequest.getState().request?.editor === editor || (state.selection.empty && editor.isActive('link')))
      }
      getReferencedVirtualElement={() => {
        const req = useLinkRequest.getState().request
        if (req?.editor === editor) {
          // Under the text being linked.
          const view = editor.view
          const start = view.coordsAtPos(req.from)
          const end = view.coordsAtPos(req.to, -1)
          // Text across lines: from its start to the end of its last line.
          const right = end.top === start.top ? end.right : start.right
          const rect = new DOMRect(start.left, start.top, Math.max(right - start.left, 1), end.bottom - start.top)
          return { getBoundingClientRect: () => rect }
        }
        const a = linkAt(editor)
        return a ? { getBoundingClientRect: () => a.getBoundingClientRect() } : null
      }}
      options={{ placement: 'bottom-start', offset: 6, flip: true }}
      className="flex max-w-sm items-center gap-1 rounded-popup border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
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
          ref={input}
          aria-label={t('Link URL')}
          placeholder={t('Paste or type a link')}
          title={href || undefined}
          value={draft ?? href ?? ''}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            // Keep Esc from also cancelling edit mode.
            e.stopPropagation()
            close()
            editor.commands.focus()
          }}
          className="w-64 rounded-md bg-neutral-100 px-2 py-1 text-neutral-800 outline-none placeholder:text-neutral-400 focus:ring-1 focus:ring-neutral-300 dark:bg-neutral-800 dark:text-neutral-100 dark:focus:ring-neutral-600"
        />
      </form>
      <button
        type="button"
        title={t('Open link')}
        aria-label={t('Open link')}
        disabled={!href}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => href && openLink(href, title)}
        className={button}
      >
        <ExternalLink size={16} />
      </button>
      <button
        type="button"
        title={t('Remove link')}
        aria-label={t('Remove link')}
        disabled={!href}
        onMouseDown={(e) => e.preventDefault()}
        onClick={remove}
        className={button}
      >
        <Unlink size={16} />
      </button>
    </BubbleMenu>
  )
}

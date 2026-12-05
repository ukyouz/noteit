import { getMarkRange, type Editor } from '@tiptap/core'
import { create } from 'zustand'

/**
 * The link popup asked for from the Link button: the text to link (from–to;
 * empty to insert the address itself as the link text) and the address it
 * starts with. Null while the popup only follows the cursor into links.
 */
export type LinkRequest = { editor: Editor; from: number; to: number; href: string; title: string | null }

export const useLinkRequest = create<{ request: LinkRequest | null }>(() => ({ request: null }))

export const closeLinkRequest = () => useLinkRequest.setState({ request: null })

/** Open the link popup for the selection, or for the whole link the cursor is in. */
export function openLinkMenu(editor: Editor) {
  const { state } = editor
  const { from, to, empty, $from } = state.selection
  const linkType = state.schema.marks.link
  const href = editor.isActive('link') ? ((editor.getAttributes('link').href as string | undefined) ?? '') : ''
  const title = editor.isActive('link') ? ((editor.getAttributes('link').title as string | null | undefined) ?? null) : null
  const range = empty && href ? getMarkRange($from, linkType) : null
  useLinkRequest.setState({ request: { editor, from: range?.from ?? from, to: range?.to ?? to, href, title } })
  // The popup shows on its own for a cursor in a link; this shows it anywhere
  // else, in place of the selection and table menus it would cover.
  editor.view.dispatch(state.tr.setMeta('linkMenu', 'show').setMeta('selectionMenu', 'hide').setMeta('tableMenu', 'hide'))
  // "show" places the popup before it is visible, which does nothing; place it under the text now.
  editor.view.dispatch(editor.state.tr.setMeta('linkMenu', 'updatePosition'))
}

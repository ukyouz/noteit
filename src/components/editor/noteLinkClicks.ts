import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { parseNoteHref } from '../../notes/noteLinks'
import { openNoteLink } from '../../notes/noteLinking'

/** The link a click landed on, if it links to a note. */
const noteLinkAt = (target: EventTarget | null) => {
  const a = target instanceof Element ? target.closest('a') : null
  const href = a?.getAttribute('href')
  if (!a || !href || !parseNoteHref(href)) return null
  // IconLink puts the id from the link's title here.
  return { href, title: a.dataset.noteId ? `id:${a.dataset.noteId}` : null }
}

/**
 * In view mode, a click on a link to another note opens that note here
 * (Cmd/Ctrl-click: in a new tab) instead of the browser following the
 * relative path. In edit mode the click places the cursor, and LinkMenu
 * offers to open it.
 */
export const NoteLinkClicks = Extension.create({
  name: 'noteLinkClicks',
  // Ahead of Link, whose click handler would follow the path as a web address.
  priority: 1100,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('noteLinkClicks'),
        props: {
          handleClick: (view, _pos, event) => !view.editable && noteLinkAt(event.target) !== null,
          handleDOMEvents: {
            click: (view, event) => {
              const link = event.button === 0 && !view.editable ? noteLinkAt(event.target) : null
              if (!link) return false
              event.preventDefault()
              openNoteLink(link.href, link.title, event.metaKey || event.ctrlKey)
              return true
            },
          },
        },
      }),
    ]
  },
})

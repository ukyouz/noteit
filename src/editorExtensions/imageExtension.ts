import { Extension, type Editor } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { create } from 'zustand'
import { parseAttachmentHref } from '../notes/attachmentPaths'
import { t } from '../i18n'
import { attachmentsMarkdown, insertAtCursor, textTarget } from './markdownText'
import { attachmentUrl, openAttachment, uploadAttachment } from '../notes/attachments'

/**
 * Images whose source is an attachment path are loaded from storage (Drive
 * files aren't public), while the document keeps the path for the markdown.
 */
export const AttachmentImage = Image.extend({
  // Not draggable by itself: a press on an image (or a broken one's box) then
  // starts a text selection instead of a drag. Blocks move by their handle.
  draggable: false,
  addNodeView() {
    return ({ node: initial }) => {
      // The image, and in its place when it can't load, its alt text and source
      // as real text (a broken <img> only paints them, so they can't be selected).
      const dom = document.createElement('span')
      dom.className = 'image-node'
      const img = document.createElement('img')
      img.draggable = false
      const missing = document.createElement('span')
      missing.className = 'image-missing'
      missing.hidden = true
      dom.append(img, missing)
      let src: string | null = null
      let alt = ''
      const fail = (message: string) => {
        img.hidden = true
        missing.hidden = false
        missing.textContent = message
      }
      // A plain web address that doesn't load (an attachment is handled below).
      img.addEventListener('error', () => {
        if (src && !parseAttachmentHref(src)) fail(alt ? `${alt} (${src})` : src)
      })
      const show = (node: typeof initial) => {
        alt = node.attrs.alt ?? ''
        img.alt = alt
        if (node.attrs.title) img.title = node.attrs.title
        else img.removeAttribute('title')
        if (node.attrs.src === src) return
        src = node.attrs.src
        img.hidden = false
        missing.hidden = true
        if (!src || !parseAttachmentHref(src)) {
          if (src) img.src = src
          else fail(alt || t('Image'))
          return
        }
        const wanted = src
        img.removeAttribute('src')
        attachmentUrl(wanted).then(
          (url) => src === wanted && (img.src = url),
          () => {
            if (src === wanted) fail(`Couldn't load ${wanted}`)
          },
        )
      }
      show(initial)
      return {
        dom,
        update: (node) => {
          if (node.type !== initial.type) return false
          show(node)
          return true
        },
      }
    }
  },
}).configure({ inline: true })

const linkHref = (target: EventTarget | null) => {
  const a = target instanceof Element ? target.closest('a') : null
  const href = a?.getAttribute('href')
  return href && parseAttachmentHref(href) ? href : null
}

/** Paste or drop files to attach them, and open attachment links from storage in view mode. */
export const Attachments = Extension.create({
  name: 'attachments',
  // Ahead of Link, whose click handler would open the path as a web address.
  priority: 1100,
  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('attachments'),
        props: {
          handlePaste: (view, event) => {
            const files = [...(event.clipboardData?.files ?? [])]
            if (!view.editable || !files.length) return false
            insertFiles(editor, files)
            return true
          },
          handleDrop: (view, event, _slice, moved) => {
            const files = [...(event.dataTransfer?.files ?? [])]
            if (moved || !view.editable || !files.length) return false
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
            insertFiles(editor, files, at?.pos)
            return true
          },
          // In edit mode the click goes on to place the cursor, and LinkMenu offers to open it.
          handleClick: (view, _pos, event) => !view.editable && linkHref(event.target) !== null,
          handleDOMEvents: {
            click: (view, event) => {
              const href = event.button === 0 && !view.editable ? linkHref(event.target) : null
              if (!href) return false
              event.preventDefault()
              openAttachment(href)
              return true
            },
          },
        },
      }),
    ]
  },
})

type Insertable = { href: string; name: string; isImage: boolean }

/** Upload files and put them in the note. */
export function insertFiles(editor: Editor, files: File[], pos?: number) {
  const items = files.map((file) => {
    const { href, done } = uploadAttachment(file)
    done.catch(() => removeReferences(editor, href))
    return { href, name: file.name, isImage: file.type.startsWith('image/') }
  })
  insertAttachments(editor, items, pos)
}

/** Put attachments in the note: images inline, other files as links. */
export function insertAttachments(editor: Editor, items: Insertable[], pos?: number) {
  if (!items.length) return
  // Plaintext (or side by side with the text focused): their markdown goes in the text.
  const ta = pos === undefined ? textTarget() : null
  if (ta) return insertAtCursor(ta, attachmentsMarkdown(items))
  const nodes = items.flatMap(({ href, name, isImage }, i) => {
    const node = isImage
      ? { type: 'image', attrs: { src: href, alt: name } }
      : { type: 'text', text: name, marks: [{ type: 'link', attrs: { href } }] }
    return i ? [{ type: 'text', text: ' ' }, node] : [node]
  })
  // Images get a line of their own; file links go in where the cursor is.
  const content = items.some((f) => f.isImage)
    ? [{ type: 'paragraph', content: nodes }]
    : [...nodes, { type: 'text', text: ' ' }]
  const chain = editor.chain().focus()
  ;(pos === undefined ? chain.insertContent(content) : chain.insertContentAt(pos, content)).run()
}

/** Take out images and links to an upload that failed. */
function removeReferences(editor: Editor, href: string) {
  if (editor.isDestroyed) return
  const ranges: Array<[number, number]> = []
  editor.state.doc.descendants((node, pos) => {
    const linked = node.isText && node.marks.some((m) => m.type.name === 'link' && m.attrs.href === href)
    if ((node.type.name === 'image' && node.attrs.src === href) || linked) ranges.push([pos, pos + node.nodeSize])
  })
  if (!ranges.length) return
  const tr = editor.state.tr
  for (const [from, to] of ranges.reverse()) tr.delete(from, to)
  editor.view.dispatch(tr)
}

/** Ask for files with the browser's file picker. */
export function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.onchange = () => resolve([...(input.files ?? [])])
    input.oncancel = () => resolve([])
    input.click()
  })
}

export const attachFromPicker = (editor: Editor) =>
  void pickFiles().then((files) => files.length && insertFiles(editor, files))

/** Ask for an image's web address and put the image in the note. */
export function insertImageFromUrl(editor: Editor) {
  const href = window.prompt(t('Image URL'), 'https://')?.trim()
  if (href && href !== 'https://') insertImageUrl(editor, href)
}

/** Put an image from a web address in the note. */
export function insertImageUrl(editor: Editor, href: string) {
  // Alt text: the file name from the address, without its extension.
  let name = ''
  try {
    name = decodeURIComponent(new URL(href, location.href).pathname.split('/').at(-1) ?? '')
  } catch {
    // Leave it empty.
  }
  insertAttachments(editor, [{ href, name: name.replace(/\.[^.]+$/, ''), isImage: true }])
}

/**
 * The attachments dialog: open for an editor to insert into, or with none
 * (from the sidebar) to look through and upload files.
 */
export const useAttachmentBrowser = create<{ open: boolean; editor: Editor | null }>(() => ({ open: false, editor: null }))

/** The open note's editor, for buttons outside it (the note bar). */
export const activeEditor: { current: Editor | null } = { current: null }

export const openAttachmentBrowser = (editor: Editor) => useAttachmentBrowser.setState({ open: true, editor })

export const browseAttachments = () => useAttachmentBrowser.setState((s) => ({ open: !s.open, editor: null }))

import { Extension } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import { create } from 'zustand'
import { noteLinkTo } from '../../notes/noteLinking'
import { allNotes, TEMP_PREFIX, useApp, type NoteEntry } from '../../state'
import { displayName, matchNames, recentNotes } from './noteMatch'

/*
 * Typing "[[" in edit mode opens a list of notes at the cursor; the rest of
 * what is typed narrows it. Picking one puts in a link to that note, with the
 * note's name as its text. NoteSuggestMenu draws the list.
 */

const MAX_ITEMS = 8

/** Notes to offer for what's typed after "[[": not the open note, nor one still being created. */
export function noteSuggestions(query: string): NoteEntry[] {
  const s = useApp.getState()
  const notes = allNotes(s).filter((n) => n.item.id !== s.selectedId && !n.item.id.startsWith(TEMP_PREFIX))
  const q = query.trim()
  return (q ? matchNames(notes, q) : recentNotes(notes)).slice(0, MAX_ITEMS)
}

/** What the open "[[" list shows; the suggestion plugin writes it, NoteSuggestMenu reads it. */
type NoteSuggestState = {
  query: string
  index: number
  rect: DOMRect | null
  pick: ((entry: NoteEntry) => void) | null
}
const closed: NoteSuggestState = { query: '', index: 0, rect: null, pick: null }
export const useNoteSuggest = create<NoteSuggestState>(() => closed)
export const closeNoteSuggest = () => useNoteSuggest.setState(closed)

export const NoteSuggest = Extension.create({
  name: 'noteSuggest',
  addProseMirrorPlugins() {
    return [
      Suggestion<NoteEntry, NoteEntry>({
        editor: this.editor,
        pluginKey: new PluginKey('noteSuggest'),
        char: '[[',
        // Note names have spaces; "[[" works right after other text too.
        allowSpaces: true,
        allowedPrefixes: null,
        allow: ({ editor }) => editor.isEditable && !editor.isActive('codeBlock') && !editor.isActive('code'),
        // The list is worked out from the query by NoteSuggestMenu, so it follows folders as they load.
        items: () => [],
        command: ({ editor, range, props }) => {
          const link = noteLinkTo(useApp.getState().selectedId, props.item.id)
          if (!link) return
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([
              { type: 'text', text: displayName(props.item.name), marks: [{ type: 'link', attrs: link }] },
              // A plain space after, so what's typed next isn't part of the link.
              { type: 'text', text: ' ' },
            ])
            .run()
        },
        render: () => {
          const show = (p: { query: string; clientRect?: (() => DOMRect | null) | null; command: (e: NoteEntry) => void }) => {
            const query = p.query
            useNoteSuggest.setState((s) => ({
              query,
              index: s.query === query ? s.index : 0,
              rect: p.clientRect?.() ?? null,
              pick: (entry) => p.command(entry),
            }))
          }
          return {
            onStart: (p) => {
              // Searching by name needs every folder's notes, not only the expanded ones.
              void useApp.getState().loadAllFolders()
              show(p)
            },
            onUpdate: show,
            onExit: closeNoteSuggest,
            onKeyDown: ({ event }) => {
              const { query, index, pick } = useNoteSuggest.getState()
              if (event.key === 'Escape') {
                closeNoteSuggest()
                return true
              }
              const items = noteSuggestions(query)
              if (!items.length) return false
              if (event.key === 'ArrowDown') {
                useNoteSuggest.setState({ index: (index + 1) % items.length })
                return true
              }
              if (event.key === 'ArrowUp') {
                useNoteSuggest.setState({ index: (index + items.length - 1) % items.length })
                return true
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                pick?.(items[Math.min(index, items.length - 1)])
                return true
              }
              return false
            },
          }
        },
      }),
    ]
  },
})

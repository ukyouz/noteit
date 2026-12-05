import type { Editor } from '@tiptap/core'
import { CellSelection } from '@tiptap/pm/tables'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { canRun } from '../../editorExtensions/editorTools'
import { useT } from '../../i18n'
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Grid2x2X,
  TableColumnsSplit,
  TableRowsSplit,
  type LucideIcon,
} from 'lucide-react'

/* Row and column controls, floating above the table the cursor is in. Shown
   in both editor styles. No merging or header toggles: markdown tables can't
   hold merged cells and always have exactly one header row. */

type Action = { label: string; icon: LucideIcon; run: (e: Editor) => boolean; can: (e: Editor) => boolean }

const groups: Action[][] = [
  [
    { label: 'Add row above', icon: BetweenHorizontalStart, run: (e) => e.chain().focus().addRowBefore().run(), can: (e) => !inHeaderRow(e) && e.can().addRowBefore() },
    { label: 'Add row below', icon: BetweenHorizontalEnd, run: (e) => e.chain().focus().addRowAfter().run(), can: (e) => e.can().addRowAfter() },
    { label: 'Delete row', icon: TableRowsSplit, run: (e) => e.chain().focus().deleteRow().run(), can: (e) => !inHeaderRow(e) && e.can().deleteRow() },
  ],
  [
    { label: 'Add column left', icon: BetweenVerticalStart, run: (e) => e.chain().focus().addColumnBefore().run(), can: (e) => e.can().addColumnBefore() },
    { label: 'Add column right', icon: BetweenVerticalEnd, run: (e) => e.chain().focus().addColumnAfter().run(), can: (e) => e.can().addColumnAfter() },
    { label: 'Delete column', icon: TableColumnsSplit, run: (e) => e.chain().focus().deleteColumn().run(), can: (e) => e.can().deleteColumn() },
  ],
  [{ label: 'Delete table', icon: Grid2x2X, run: (e) => e.chain().focus().deleteTable().run(), can: (e) => e.can().deleteTable() }],
]

/** The header row stays first: no row above it, and it can't be deleted. */
const inHeaderRow = (e: Editor) => e.isActive('tableHeader')

/** The table element around the cursor, to place the menu above it. */
function tableAt(editor: Editor): HTMLElement | null {
  const { node } = editor.view.domAtPos(editor.state.selection.from)
  const el = node instanceof HTMLElement ? node : node.parentElement
  return el?.closest('table') ?? null
}

export function TableMenu({ editor }: { editor: Editor }) {
  const t = useT()
  const enabled = useEditorState({
    editor,
    selector: ({ editor }) => groups.flat().map((a) => editor.isActive('table') && canRun(() => a.can(editor))),
  })
  const flat = groups.flat()

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableMenu"
      // Not while text is selected, so it doesn't crowd the selection menu.
      shouldShow={({ editor, state }) =>
        editor.isEditable && editor.isActive('table') && (state.selection.empty || state.selection instanceof CellSelection)
      }
      getReferencedVirtualElement={() => {
        const table = tableAt(editor)
        return table ? { getBoundingClientRect: () => table.getBoundingClientRect() } : null
      }}
      options={{ placement: 'top-start', offset: 6, flip: true }}
      className="flex items-center gap-1 rounded-popup border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      {groups.map((group, g) => (
        <div key={g} className="flex items-center gap-0.5 border-r border-neutral-200 pr-1 last:border-r-0 last:pr-0 dark:border-neutral-700">
          {group.map((action) => {
            const Icon = action.icon
            const on = enabled[flat.indexOf(action)]
            return (
              <button
                key={action.label}
                type="button"
                title={t(action.label)}
                aria-label={t(action.label)}
                disabled={!on}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => action.run(editor)}
                className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-neutral-800"
              >
                <Icon size={16} />
              </button>
            )
          })}
        </div>
      ))}
    </BubbleMenu>
  )
}

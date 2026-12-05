import { ListTree } from 'lucide-react'
import { useT } from '../i18n'
import { useSettings } from '../settings'
import { useWide } from '../utils/useWide'
import { iconButton } from './barStyles'

/** Shows or hides the table of contents; sits in the note area's top-left corner. */
export function TocToggle({ className = '' }: { className?: string }) {
  const t = useT()
  const wide = useWide()
  const tocOpen = useSettings((s) => (wide ? s.tocOpen : s.tocFloating))
  const setTocOpen = useSettings((s) => (wide ? s.setTocOpen : s.setTocFloating))
  const label = tocOpen ? t('Hide contents') : t('Show contents')
  return (
    <button
      type="button"
      data-panel-toggle="toc"
      onClick={() => setTocOpen(!tocOpen)}
      aria-pressed={tocOpen}
      title={label}
      aria-label={label}
      className={`${iconButton} ${className} ${tocOpen ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'}`}
    >
      <ListTree size={18} />
    </button>
  )
}

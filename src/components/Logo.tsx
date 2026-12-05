import { NotebookPen } from 'lucide-react'

/**
 * The app's logo, the same everywhere it appears (navbar, start screens): the
 * icon right against a tightly set, normal-weight "noteit", the icon a touch
 * taller than the text. Its colour comes from `className`.
 */
export function Logo({ size, className = '' }: { size: number; className?: string }) {
  return (
    <span className={`flex items-center leading-none font-normal tracking-tight ${className}`} style={{ fontSize: size }}>
      <NotebookPen size={Math.round((size * 18) / 17)} aria-hidden />
      <span>noteit</span>
    </span>
  )
}

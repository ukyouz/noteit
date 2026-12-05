/* Shared looks for the two bars along the top: the site navbar and a note's name bar. */

/**
 * Padding at each end of a bar (12px). With the end buttons pulled into it, their
 * icons sit 16px from the edge, in line with the note's text (12px below 400px wide).
 */
export const barPadding = 'px-3'

/** A bar's icon button: a 32px square target with its icon centred. */
export const iconButton = 'flex size-8 shrink-0 items-center justify-center rounded-md'

/**
 * The first or last button of a bar, pulled 4px into the bar's padding, so its
 * icon sits as far from the left edge as the last one's from the right. Below
 * 400px it stops 4px from the edge, so its icon lines up with the note text (12px).
 */
export const atBarStart = '-ml-1 max-[400px]:-ml-2'
export const atBarEnd = '-mr-1 max-[400px]:-mr-2'

/**
 * A labelled button that becomes an icon button (32px square, label kept for
 * screen readers): on mobile (below md, where the sidebar becomes a drawer), or
 * on medium screens too (below lg).
 */
export const iconOnlyOnMobile = { button: 'max-md:size-8 max-md:justify-center max-md:p-0', label: 'max-md:sr-only' }
export const iconOnlyBelowLarge = { button: 'max-lg:size-8 max-lg:justify-center max-lg:p-0', label: 'max-lg:sr-only' }

/** A close (×) button, the same everywhere: a 32px target with a 16px icon. */
export const closeButton = `${iconButton} text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800`

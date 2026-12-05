/* Shared looks for the two bars along the top: the site navbar and a note's name bar. */

/** Padding at each end of a bar (16px). */
export const barPadding = 'px-4'

/** A bar's icon button: a 32px square target with its icon centred. */
export const iconButton = 'flex size-8 shrink-0 items-center justify-center rounded-md'

/**
 * The first or last button of a bar, pulled 4px into the bar's padding, so its
 * icon sits as far from the left edge as the last one's from the right.
 */
export const atBarStart = '-ml-1'
export const atBarEnd = '-mr-1'

/**
 * A labelled button that becomes an icon button (32px square, label kept for
 * screen readers): on mobile (below md, where the sidebar becomes a drawer), or
 * on medium screens too (below lg).
 */
export const iconOnlyOnMobile = { button: 'max-md:size-8 max-md:justify-center max-md:p-0', label: 'max-md:sr-only' }
export const iconOnlyBelowLarge = { button: 'max-lg:size-8 max-lg:justify-center max-lg:p-0', label: 'max-lg:sr-only' }

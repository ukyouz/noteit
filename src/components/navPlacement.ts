import { createContext, useContext } from 'react'

/** True when the site navbar sits at the bottom, so its menus open upward. */
export const NavAtBottom = createContext(false)
export const useNavAtBottom = () => useContext(NavAtBottom)

/**
 * Where a navbar menu opens: below the bar, or above it when the bar is at the bottom.
 * Its edge lands just past the navbar's border line: half the room a 32px button
 * leaves in the bar (less that 1px border), plus 1px, away from the button.
 */
export const menuSide = (atBottom: boolean) =>
  atBottom ? 'bottom-full mb-[calc((var(--nav-h)-1px-2rem)/2+1px)]' : 'mt-[calc((var(--nav-h)-1px-2rem)/2+1px)]'

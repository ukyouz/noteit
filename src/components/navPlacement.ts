import { createContext, useContext } from 'react'

/** True when the site navbar sits at the bottom, so its menus open upward. */
export const NavAtBottom = createContext(false)
export const useNavAtBottom = () => useContext(NavAtBottom)

/**
 * Where a navbar menu opens: below the bar, or above it when the bar is at the bottom.
 * Given the button it opens from (a 32px icon button or the 28px avatar), its edge
 * lands just past the navbar's border line: half the room the button leaves in the
 * bar (less that 1px border), plus 1px, away from the button.
 */
export const menuSide = (atBottom: boolean, from?: 'icon' | 'avatar') =>
  from === 'icon'
    ? atBottom
      ? 'bottom-full mb-[calc((var(--nav-h)-1px-2rem)/2+1px)]'
      : 'mt-[calc((var(--nav-h)-1px-2rem)/2+1px)]'
    : from === 'avatar'
      ? atBottom
        ? 'bottom-full mb-[calc((var(--nav-h)-1px-1.75rem)/2+1px)]'
        : 'mt-[calc((var(--nav-h)-1px-1.75rem)/2+1px)]'
      : atBottom
        ? 'bottom-full mb-2'
        : 'mt-2'

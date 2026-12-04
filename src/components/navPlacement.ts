import { createContext, useContext } from 'react'

/** True when the site navbar sits at the bottom, so its menus open upward. */
export const NavAtBottom = createContext(false)
export const useNavAtBottom = () => useContext(NavAtBottom)

/** Where a navbar menu opens: below the bar, or above it when the bar is at the bottom. */
export const menuSide = (atBottom: boolean) => (atBottom ? 'bottom-full mb-2' : 'mt-2')

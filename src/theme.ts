import { create } from 'zustand'

export type Theme = 'system' | 'light' | 'dark'

// Keep in sync with the inline script in index.html, which applies the theme
// before React loads so the page doesn't flash the wrong colors.
const THEME_KEY = 'noteit.theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')

function readTheme(): Theme {
  const v = localStorage.getItem(THEME_KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

function apply(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && media.matches)
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
}

export const useTheme = create<{ theme: Theme; setTheme: (t: Theme) => void }>((set) => ({
  theme: readTheme(),
  setTheme(theme) {
    if (theme === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, theme)
    apply(theme)
    set({ theme })
  },
}))

apply(useTheme.getState().theme)
// Follow the OS setting live while on "System".
media.addEventListener('change', () => apply(useTheme.getState().theme))

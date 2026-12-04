import { create } from 'zustand'
import ja from './ja'
import zhTW from './zh-TW'

/**
 * UI languages. Strings are written in English in the code and looked up by
 * that English text in the other languages' tables, falling back to English
 * for any not translated yet. `{name}` in a string is filled from `vars`.
 */
export type Lang = 'en' | 'zh-TW' | 'ja'
export type LangChoice = Lang | 'system'

export const languages: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'ja', label: '日本語' },
]

const tables: Record<Lang, Record<string, string>> = { en: {}, 'zh-TW': zhTW, ja }

const LANG_KEY = 'noteit.lang'

/** The browser's preferred language among ours, English if none. */
function systemLang(): Lang {
  for (const tag of navigator.languages ?? [navigator.language]) {
    const l = tag.toLowerCase()
    if (l.startsWith('ja')) return 'ja'
    // Any Chinese reads Traditional for now, the only Chinese we have.
    if (l.startsWith('zh')) return 'zh-TW'
    if (l.startsWith('en')) return 'en'
  }
  return 'en'
}

function readChoice(): LangChoice {
  const v = localStorage.getItem(LANG_KEY)
  return v === 'en' || v === 'zh-TW' || v === 'ja' ? v : 'system'
}

const resolve = (choice: LangChoice): Lang => (choice === 'system' ? systemLang() : choice)

type LangState = { choice: LangChoice; lang: Lang; setChoice: (c: LangChoice) => void }

export const useLang = create<LangState>((set) => ({
  choice: readChoice(),
  lang: resolve(readChoice()),
  setChoice(choice) {
    if (choice === 'system') localStorage.removeItem(LANG_KEY)
    else localStorage.setItem(LANG_KEY, choice)
    const lang = resolve(choice)
    document.documentElement.lang = lang
    set({ choice, lang })
  },
}))

document.documentElement.lang = useLang.getState().lang

export type Vars = Record<string, string | number>

function translate(lang: Lang, text: string, vars?: Vars) {
  const s = tables[lang][text] ?? text
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

/** Translate outside React (store actions, messages); reads the language at call time. */
export function t(text: string, vars?: Vars) {
  return translate(useLang.getState().lang, text, vars)
}

/** Translate in a component; it re-renders when the language changes. */
export function useT() {
  const lang = useLang((s) => s.lang)
  return (text: string, vars?: Vars) => translate(lang, text, vars)
}

/** The current language, for toLocaleString and Intl. */
export const locale = () => useLang.getState().lang

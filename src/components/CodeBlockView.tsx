import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { t as tr, useT } from '../i18n'

/* Code blocks with a language picker in the corner. The language is the
   markdown fence's info string (```ts), so it saves with the note. */

const LANGUAGES: Array<[value: string, label: string]> = [
  ['', 'Plain text'],
  ['bash', 'Bash'],
  ['c', 'C'],
  ['cpp', 'C++'],
  ['csharp', 'C#'],
  ['css', 'CSS'],
  ['diff', 'Diff'],
  ['graphql', 'GraphQL'],
  ['go', 'Go'],
  ['java', 'Java'],
  ['javascript', 'JavaScript'],
  ['json', 'JSON'],
  ['kotlin', 'Kotlin'],
  ['lua', 'Lua'],
  ['makefile', 'Makefile'],
  ['markdown', 'Markdown'],
  ['php', 'PHP'],
  ['python', 'Python'],
  ['r', 'R'],
  ['ruby', 'Ruby'],
  ['rust', 'Rust'],
  ['scss', 'SCSS'],
  ['sql', 'SQL'],
  ['swift', 'Swift'],
  ['tsx', 'TSX'],
  ['typescript', 'TypeScript'],
  ['xml', 'HTML / XML'],
  ['yaml', 'YAML'],
]

// Short names people write in fences, shown under their full label.
const ALIASES: Record<string, string> = {
  sh: 'bash', shell: 'bash', zsh: 'bash', 'c++': 'cpp', cs: 'csharp', golang: 'go',
  js: 'javascript', jsx: 'javascript', md: 'markdown', py: 'python', rb: 'ruby', rs: 'rust',
  ts: 'typescript', yml: 'yaml', html: 'xml', svg: 'xml', make: 'makefile',
}

const OTHER = '\u0000other'

const labelFor = (language: string) => {
  const known = LANGUAGES.find(([v]) => v === (ALIASES[language] ?? language))
  return known ? tr(known[1]) : language
}

export function CodeBlockView({ node, updateAttributes }: ReactNodeViewProps) {
  const t = useT()
  const language: string = node.attrs.language ?? ''
  // Keep the fence as written (```ts stays ts) unless a different language is picked.
  const canonical = ALIASES[language] ?? language
  const listed = LANGUAGES.some(([v]) => v === canonical)

  const choose = (value: string) => {
    if (value === OTHER) {
      const typed = window.prompt(t('Language name (as written after ``` in markdown)'), language)?.trim()
      if (typed !== undefined) updateAttributes({ language: typed.replace(/\s+/g, '-') || null })
      return
    }
    if (value !== canonical) updateAttributes({ language: value || null })
  }

  return (
    <NodeViewWrapper className="code-block relative">
      <div contentEditable={false} className="code-language">
        <span className="code-language-label">{language ? labelFor(language) : ''}</span>
        <select
          aria-label={t('Code language')}
          value={listed ? canonical : language}
          onChange={(e) => choose(e.target.value)}
          className="code-language-select"
        >
          {LANGUAGES.map(([value, label]) => (
            <option key={value} value={value}>{t(label)}</option>
          ))}
          {!listed && <option value={language}>{language}</option>}
          <option value={OTHER}>{t('Other…')}</option>
        </select>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" className={language ? `language-${language}` : undefined} />
      </pre>
    </NodeViewWrapper>
  )
}


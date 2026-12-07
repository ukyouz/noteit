/** The app's icon, the same drawing as public/favicon.svg, in the current text colour. */
function LogoIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 11.75V22" />
      <path strokeWidth={1} d="M2 6h4M2 8h4M2 10h4M2 12h4M2 14h4M2 16h4M2 18h4" />
      <path d="M20 11.75V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h5.65" />
      <circle cx="18" cy="5" r="3" />
    </svg>
  )
}

/**
 * The app's logo, the same everywhere it appears (navbar, start screens): the
 * icon right against a tightly set, normal-weight "noteit", the icon a touch
 * taller than the text. Its colour comes from `className`.
 */
export function Logo({ size, className = '' }: { size: number; className?: string }) {
  return (
    <span className={`flex items-center leading-none font-normal tracking-tight ${className}`} style={{ fontSize: size }}>
      <LogoIcon size={Math.round((size * 18) / 17)} />
      <span>noteit</span>
    </span>
  )
}

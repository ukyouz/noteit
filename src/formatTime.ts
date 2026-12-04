/** A date and time, short; a dash when unknown. */
export const formatTime = (time?: string) =>
  time ? new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—'

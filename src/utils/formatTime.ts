import { locale } from '../i18n'
/** A date and time, short; a dash when unknown. */
export const formatTime = (time?: string) =>
  time ? new Date(time).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'

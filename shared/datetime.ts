import { formatInTimeZone } from 'date-fns-tz'

const TZ = 'Europe/Istanbul'

export function formatDateTime(date: Date | string | number): string {
  const d = typeof date === 'object' ? date : new Date(date)
  return formatInTimeZone(d, TZ, 'dd.MM.yyyy HH:mm')
}

export function formatDate(date: Date | string | number): string {
  const d = typeof date === 'object' ? date : new Date(date)
  return formatInTimeZone(d, TZ, 'dd.MM.yyyy')
}

export function formatTime(date: Date | string | number): string {
  const d = typeof date === 'object' ? date : new Date(date)
  return formatInTimeZone(d, TZ, 'HH:mm')
}

export function nowUtc(): Date {
  return new Date()
}

export { TZ }

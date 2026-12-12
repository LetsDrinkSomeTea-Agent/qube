// Feste Zeitzone und Locale: Server (UTC) und Browser müssen identisch rendern,
// sonst gibt es Hydration-Fehler (React #418).

const LOCALE = 'de-DE';
const TIME_ZONE = 'Europe/Berlin';

const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'medium',
});
const dateFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, dateStyle: 'medium' });
const numberFormat = new Intl.NumberFormat(LOCALE);

// Docker meldet "0001-01-01T00:00:00Z" für nie gestartete Container.
const isUnset = (date: Date) => Number.isNaN(date.getTime()) || date.getUTCFullYear() < 1970;

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return isUnset(date) ? '-' : dateTimeFormat.format(date);
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return isUnset(date) ? '-' : dateFormat.format(date);
}

export const formatNumber = (value: number) => numberFormat.format(value);

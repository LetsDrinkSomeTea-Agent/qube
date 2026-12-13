// Feste Zeitzone und Locale: Server (UTC) und Browser müssen identisch rendern,
// sonst gibt es Hydration-Fehler (React #418).

const LOCALE = 'en-GB';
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

const BYTES_PER_MB = 1024 * 1024;

/** Megabyte-Wert mit Tausendertrenner, z. B. "2,048 MB". */
export const formatMb = (megabytes: number) => `${formatNumber(Math.round(megabytes))} MB`;

/** "512 / 2,048 MB"; ohne Limit nur der genutzte Wert. */
export function formatMbUsage(usedMb: number, limitMb: number | null): string {
  if (limitMb === null) return formatMb(usedMb);
  return `${formatNumber(Math.round(usedMb))} / ${formatMb(limitMb)}`;
}

/** Download-Fortschritt in Bytes als "123 / 336 MB". */
export function formatByteProgress(currentBytes: number, totalBytes: number): string {
  const current = formatNumber(Math.round(currentBytes / BYTES_PER_MB));
  return `${current} / ${formatMb(totalBytes / BYTES_PER_MB)}`;
}

/** CPU-Auslastung wie `docker stats`: 100 = ein voller Kern. */
export const formatPercent = (value: number) =>
  `${numberFormat.format(Math.round(value * 10) / 10)} %`;

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
const BYTES_PER_UNIT = 1024;

/** Dateigröße lesbar: "512 B", "1.1 MB"; ab KB mit einer Nachkommastelle. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= BYTES_PER_UNIT && unit < BYTE_UNITS.length - 1) {
    value /= BYTES_PER_UNIT;
    unit++;
  }
  const text =
    unit === 0 ? String(Math.round(value)) : numberFormat.format(Math.round(value * 10) / 10);
  return `${text} ${BYTE_UNITS[unit]}`;
}

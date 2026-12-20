import type { TimeFormat } from '@/types';

export type DateTimeInput = string | number | Date | null | undefined;

export interface FormatDateTimeOptions extends Omit<Intl.DateTimeFormatOptions, 'timeZone' | 'hour12'> {
  timezone: string;
  timeFormat?: TimeFormat;
}

/** Default fields, matching `toLocaleString()` in en-US. */
export const DATE_TIME_FIELDS: Intl.DateTimeFormatOptions = {
  month: 'numeric',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
};

/** Default fields, matching `toLocaleTimeString()` in en-US. */
export const TIME_FIELDS: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
};

/**
 * Formats a date in the instance's configured timezone, always in en-US, so
 * the server and the browser produce the same text. Returns `fallback` for a
 * missing or invalid date.
 */
export function formatDateTime(
  value: DateTimeInput,
  { timezone, timeFormat = '12h', ...fields }: FormatDateTimeOptions,
  fallback = ''
): string {
  if (value === null || value === undefined || value === '') return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  const resolvedFields = Object.keys(fields).length > 0 ? fields : DATE_TIME_FIELDS;
  const options: Intl.DateTimeFormatOptions = { ...resolvedFields };
  if (options.hour !== undefined) {
    options.hour12 = timeFormat !== '24h';
  }

  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: timezone }).format(date);
  } catch {
    // Invalid timezone: UTC is the same on server and browser.
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(date);
  }
}

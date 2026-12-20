'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { TimeFormat } from '@/types';
import { formatDateTime, type DateTimeInput, type FormatDateTimeOptions } from '@/utils/formatDateTime';

interface DateTimeContextValue {
  timezone: string;
  timeFormat: TimeFormat;
  setTimeFormat: (next: TimeFormat) => void;
}

const DateTimeContext = createContext<DateTimeContextValue>({
  timezone: 'UTC',
  timeFormat: '12h',
  setTimeFormat: () => {},
});

export function DateTimeProvider({
  timezone,
  initialTimeFormat = '12h',
  children,
}: {
  timezone: string;
  initialTimeFormat?: TimeFormat;
  children: ReactNode;
}) {
  const [timeFormat, setTimeFormat] = useState<TimeFormat>(initialTimeFormat);
  const value = useMemo(() => ({ timezone, timeFormat, setTimeFormat }), [timezone, timeFormat]);
  return <DateTimeContext.Provider value={value}>{children}</DateTimeContext.Provider>;
}

type FieldOptions = Partial<Omit<FormatDateTimeOptions, 'timezone'>>;

export type DateTimeFormatter = ReturnType<typeof useFormatDateTime>;

/** Returns a formatter that uses the configured timezone and 12/24-hour setting. */
export function useFormatDateTime() {
  const { timezone, timeFormat } = useContext(DateTimeContext);
  return useCallback(
    (value: DateTimeInput, options: FieldOptions = {}, fallback = '') =>
      formatDateTime(value, { timeFormat, ...options, timezone }, fallback),
    [timezone, timeFormat]
  );
}

/** Keeps the shared 12/24-hour setting in step with the page's settings. */
export function useSyncTimeFormat(timeFormat: TimeFormat | undefined) {
  const { setTimeFormat } = useContext(DateTimeContext);
  useEffect(() => {
    if (timeFormat) setTimeFormat(timeFormat);
  }, [timeFormat, setTimeFormat]);
}

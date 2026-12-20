import type { ScrapeStatus } from '@/types';

/**
 * SQL condition for scrape_logs rows that count toward usage limits and API key totals.
 * Refused requests never count. Cancelled searches count only if they loaded a page.
 */
export function countedSearchSql(alias?: string): string {
  const col = (name: string) => (alias ? `${alias}.${name}` : name);
  return `(${col('status')} NOT IN ('RateLimited', 'Paused') AND NOT (${col('status')} = 'Cancelled' AND COALESCE(${col('pageLoads')}, 0) = 0))`;
}

export function isCountedSearch(entry: {
  status: ScrapeStatus;
  pageLoads: number | null;
}): boolean {
  if (entry.status === 'RateLimited' || entry.status === 'Paused') return false;
  if (entry.status === 'Cancelled') return (entry.pageLoads ?? 0) > 0;
  return true;
}
